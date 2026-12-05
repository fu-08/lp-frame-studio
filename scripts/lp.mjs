#!/usr/bin/env node
// lp-frame-studio CLI
//   node lp.mjs industries
//   node lp.mjs init     --industry <業種> [--goal <id>] [--project <名前>] --out <dir>
//   node lp.mjs import   <ホットペッパービューティーのサロンURL> [--out <dir>] [--theme natural|mode|soft] [--styles 24] [--no-photos] [--force]
//                                         店の事実と写真を取り込み、source.json / photos.json / frame.json（LP）/ site.json（サイト）を作る
//   node lp.mjs validate <dir> [--site]   frame.json（--site なら site.json）の抜け漏れチェック
//   node lp.mjs build    <dir>            frame.json → index.html（LP。画像が無い枠はワイヤー表示）
//   node lp.mjs site     <dir> [--no-motion]  site.json → site/ にトップ・メニュー・スタイル・スタッフ・店舗の5ページ
//   node lp.mjs images   <dir> [--site] [--run] [--only <slot,slot>] [--force]
//                                         Codex向け指示書 codex-image-brief.md を作る。--run で codex exec を実行
//   node lp.mjs status   <dir>            画像スロットの生成状況
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { listIndustries, newFrame, validateFrame } from '../lib/core.mjs';
import { renderLP } from '../lib/render.mjs';
import { salonId } from '../lib/hpb.mjs';
import { validateSite, getTheme } from '../lib/site.mjs';
import { importSalon, buildSite, readPhotos } from '../lib/pipeline.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const flags = {}; const pos = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) {
    const k = rest[i].slice(2);
    if (rest[i + 1] && !rest[i + 1].startsWith('--')) flags[k] = rest[++i]; else flags[k] = true;
  } else pos.push(rest[i]);
}
const die = (m) => { console.error(m); process.exit(1); };
const dirArg = () => resolve(pos[0] || flags.out || die('LPのフォルダを指定してください'));
const readJson = (dir, name) => {
  const p = join(dir, name);
  if (!existsSync(p)) die(`${name} がありません: ${p}`);
  return JSON.parse(readFileSync(p, 'utf8'));
};
const readFrame = (dir) => readJson(dir, 'frame.json');
const SIZE = { '16:9': '1536x864', '3:2': '1536x1024', '4:3': '1408x1056', '1:1': '1024x1024', '3:4': '1056x1408', '4:5': '1024x1280', '2:3': '1024x1536', '9:16': '864x1536' };

/** 画像スロットを実ファイル単位に展開する。count>1 は name-1.png, name-2.png …。実写を使う枠は files[]（1枚の枠は file）で差し替える */
export function expandSlots(frame) {
  const out = [];
  for (const s of frame.sections) for (const im of s.images || []) {
    const n = im.count || 1;
    for (let i = 1; i <= n; i++) {
      const file = (im.files || [])[i - 1] || (n > 1 ? im.file.replace(/(\.\w+)$/, `-${i}$1`) : im.file);
      const own = (im.prompts || [])[i - 1];
      out.push({ ...im, ...(own ? { prompt: own, own: true } : {}), section: s.id, sectionName: s.name, file, index: i, slot: n > 1 ? `${im.slot}-${i}` : im.slot, pos: (im.positions || [])[i - 1] || im.pos || '', real: isPhoto(file) });
    }
  }
  return out;
}
/** 取り込んだ実写（assets/photos/）かどうか。実写の枠は画像生成の対象にしない（--force でも上書きしない） */
function isPhoto(file) { return /^assets\/photos\//.test(String(file || '').replace(/\\/g, '/')); }
/** site.json の images（生成で補うイメージ写真）を、指示書の形にそろえる */
const siteSlots = (site) => (site.images || []).map((im) => ({ avoid: '文字・ロゴ・人物の顔・特定の店と分かる内装', ...im, size: im.size || SIZE[im.aspect] || '1536x1024', section: 'site', sectionName: 'サイトのイメージ写真', index: 1, count: 1 }));

function brief(m, dir, slots, { site = false } = {}) {
  const p = m.palette || {};
  const lines = [
    `# 画像生成の依頼`,
    '',
    `画像生成ツールを使って、下の一覧の画像を1枚ずつ生成し、指定のパスに保存してください。`,
    site
      ? 'これは美容室の公式サイトに使うイメージ写真です。店内・スタイル・スタッフの写真は実写を使うので、ここで作るのは店を特定しない静物や質感の写真だけです。画像以外のファイルは変更しないでください。'
      : 'これは日本語ランディングページ用の写真素材です。レイアウトとコピーはすでに確定しているので、画像以外のファイルは変更しないでください。',
    '',
    '## 全画像に共通の条件',
    `- 業種: ${m.industry_name} ／ ターゲット: ${m.target}`,
    `- トーン: ${m.tone}`,
    `- 配色の基準: メイン ${p.main} ／ アクセント ${p.accent} ／ 背景 ${p.base}。画像の色味はこの配色になじませる`,
    '- 画像の中に文字・数字・ロゴ・透かしを一切入れない（コピーはHTMLで重ねます）',
    '- 人物は日本人。全画像で光の向き、彩度、年齢層、背景の色味をそろえ、同じ撮影で撮ったように見せる',
    '- 写実的な広告写真の品質。手指や顔の破綻、不自然な肌の加工がないこと',
    '- 実在の人物・ブランド・建物・キャラクターに似せない',
    '- ストックフォト風の握手やガッツポーズ、過剰なレタッチは避ける',
    '- 形式はPNG。指定サイズで生成できない場合は、同じ縦横比でいちばん近いサイズにする',
    '',
    '## 保存のしかた',
    `- 作業フォルダ: いま開いているフォルダ（下の保存先は、ここからの相対パス）`,
    '- 各画像を「保存先」の相対パスにそのままの名前で保存する（フォルダが無ければ作る）',
    '- 生成ツールが別の場所（~/.codex/generated_images など）に出力した場合は、そこから保存先へコピーする',
    '- 全部終わったら assets/img/manifest.json に [{ "slot": "...", "file": "...", "ok": true, "note": "" }] を書く。生成できなかったものは ok:false と理由を書く',
    '',
    `## 画像一覧（${slots.length}枚）`,
  ];
  slots.forEach((s, i) => {
    lines.push('', `### ${i + 1}. ${s.slot}（${s.sectionName}）`,
      `- 保存先: ${s.file}`,
      `- サイズ: ${s.size}（比率 ${s.aspect}）`,
      `- 内容: ${s.prompt}${s.count > 1 && !s.own ? `（同じ枠の${s.count}枚中${s.index}枚目。他の枚と被写体・構図を変える）` : ''}`,
      `- 避けるもの: ${s.avoid}`);
  });
  lines.push('', '## 終わったら', '保存したファイルの一覧と、生成できなかった枠があればその理由を短く報告してください。');
  return lines.join('\n');
}
/** site.json の meta を、指示書が使う形に直す */
const siteBriefMeta = (site) => {
  const th = getTheme(site.meta.theme);
  const p = { ...th.palette, ...(site.meta.palette || {}) };
  return { project: site.meta.project, image_model: site.meta.image_model, industry_name: '美容室・ヘアサロン', target: site.meta.target || 'この店のサイトを見に来た人', tone: site.meta.tone || th.name, palette: { main: p.text, accent: p.accent, base: p.base } };
};

function runImageAgent(args, briefText) {
  const options = { input: briefText, stdio: ['pipe', 'inherit', 'inherit'], encoding: 'utf8' };
  if (process.platform !== 'win32') return spawnSync('codex', args, options);
  for (const dir of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    const binary = join(dir, 'codex.exe');
    if (existsSync(binary)) return spawnSync(binary, args, options);
    if (!existsSync(join(dir, 'codex.cmd'))) continue;
    // npm uses a different shim location for project-local and global installs.
    const entries = [join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'),
      join(dir, '..', '@openai', 'codex', 'bin', 'codex.js')];
    const entry = entries.find((file) => existsSync(file));
    if (entry) return spawnSync(process.execPath, [entry, ...args], options);
  }
  throw new Error('Codex CLI が見つかりません。PATH を確認するか、出力された codex-image-brief.md を画像生成ツールで開いてください。');
}

switch (cmd) {
  case 'industries': {
    for (const i of listIndustries()) console.log(`${i.id.padEnd(22)} ${i.name}（分析${i.analyzed}件・${i.confidence}）  ${i.subgenres.join(' / ')}`);
    break;
  }
  case 'init': {
    if (!flags.industry) die('--industry を指定してください（例: --industry 整体）');
    const dir = resolve(flags.out || '.');
    mkdirSync(join(dir, 'assets', 'img'), { recursive: true });
    const p = join(dir, 'frame.json');
    if (existsSync(p) && !flags.force) die(`すでに frame.json があります: ${p}（上書きは --force）`);
    const frame = newFrame({ industry: flags.industry, goal: flags.goal === true ? undefined : flags.goal, project: flags.project === true ? undefined : flags.project });
    writeFileSync(p, JSON.stringify(frame, null, 2));
    console.log(`作成: ${p}\n業種: ${frame.meta.industry_name} ／ ゴール: ${frame.meta.goal_name} ／ セクション ${frame.sections.length} ／ 画像スロット ${expandSlots(frame).length}`);
    break;
  }
  case 'import': {
    // ホットペッパービューティーのサロンURL → 事実（source.json）・写真（assets/photos, photos.json）・下書き（frame.json, site.json）
    const url = pos[0] || flags.url || die('サロンのURLを指定してください（例: https://beauty.hotpepper.jp/slnH000000000/）');
    const dir = resolve(flags.out || `./${salonId(url)}`);
    let r;
    try {
      r = await importSalon(url, dir, { goal: flags.goal === true ? undefined : flags.goal, theme: typeof flags.theme === 'string' ? flags.theme : 'natural', styles: Number(flags.styles) || 24, photos: !flags['no-photos'], force: !!flags.force, log: (m) => console.log(m) });
    } catch (e) { die(e.message); }
    console.log('取り込んでいないもの: ' + r.source.not_imported.join('、'));
    if (r.photos) console.log('公開の前に: ' + r.photos.rights_check.join(' ／ '));
    console.log('次: photos.html で写真を選ぶ → frame.json / site.json の【】と空欄を書く → validate → build（LP）/ site（サイト）');
    break;
  }
  case 'validate': {
    const dir = dirArg();
    const photos = readPhotos(dir);
    const r = flags.site
      ? validateSite(readJson(dir, 'site.json'), { exists: (f) => existsSync(join(dir, f)), photos: photos?.photos || [] })
      : validateFrame(readFrame(dir));
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.ok ? 0 : 2);
  }
  case 'build': {
    const dir = dirArg();
    const frame = readFrame(dir);
    const slots = expandSlots(frame);
    const have = new Set(slots.filter((s) => existsSync(join(dir, s.file))).map((s) => s.file));
    const baked = flags.fv === 'baked';
    if (baked && !existsSync(join(dir, 'assets/img/fv-text-sp.png'))) die('assets/img/fv-text-sp.png がありません');
    const outName = typeof flags.name === 'string' ? flags.name : baked ? 'index-b.html' : 'index.html';
    writeFileSync(join(dir, outName), renderLP(frame, { have, expandSlots, fvBaked: baked }));
    console.log(`作成: ${join(dir, outName)}（画像 ${slots.filter((x) => have.has(x.file)).length}/${slots.length} 枠${slots.some((x) => !have.has(x.file)) ? "。無い枠はワイヤー表示" : ""}）`);
    break;
  }
  case 'site': {
    const dir = dirArg();
    let r;
    try { r = buildSite(dir, { motion: !flags['no-motion'] }); } catch (e) { die(e.message); }
    console.log(`作成: ${r.out}（${r.pages.join(' ／ ')}）`);
    console.log(`写真 ${r.copied}枚を site/assets へコピー${r.removed.length ? `。使わなくなった ${r.removed.length}枚を site/ から削除` : ''}${r.missing.length ? `。まだ無い画像 ${r.missing.length}枚: ${r.missing.join(', ')}` : ''}`);
    for (const w of r.warnings) console.log(`見直し: ${w}`);
    break;
  }
  case 'status': {
    const dir = dirArg();
    const slots = expandSlots(readFrame(dir));
    for (const s of slots) console.log(`${existsSync(join(dir, s.file)) ? (s.real ? '実写' : '済') : '未'}  ${s.file}  ${s.real ? '' : s.size}`);
    console.log(`\n${slots.filter((s) => existsSync(join(dir, s.file))).length}/${slots.length} 枚（うち実写 ${slots.filter((s) => s.real && existsSync(join(dir, s.file))).length}枚）`);
    break;
  }
  case 'images': {
    const dir = dirArg();
    let slots, meta;
    if (flags.site) {
      const site = readJson(dir, 'site.json');
      slots = siteSlots(site); meta = siteBriefMeta(site);
    } else {
      const frame = readFrame(dir);
      const v = validateFrame(frame);
      if (!v.ok) die(`frame.json にエラーがあります。先に直してください:\n- ${v.errors.join('\n- ')}`);
      slots = expandSlots(frame); meta = frame.meta;
    }
    if (typeof flags.only === 'string') { const only = flags.only.split(','); slots = slots.filter((s) => only.some((o) => s.slot === o || s.slot.startsWith(o))); }
    slots = slots.filter((s) => !isPhoto(s.file)); // 実写の枠は作らない（実写を生成画像で上書きしない）
    if (!flags.force) slots = slots.filter((s) => !existsSync(join(dir, s.file)));
    if (!slots.length) { console.log('生成が必要な画像はありません（作り直すなら --force）'); break; }
    const todo = slots.filter((s) => /【[^】]*】/.test(s.prompt));
    if (todo.length) console.warn(`注意: プロンプトに未記入の【】が残っています: ${todo.map((s) => s.slot).join(', ')}`);
    const text = brief(meta, dir, slots, { site: !!flags.site });
    const briefPath = join(dir, 'codex-image-brief.md');
    writeFileSync(briefPath, text);
    console.log(`指示書を作成: ${briefPath}（${slots.length}枚）`);
    if (!flags.run) {
      console.log('指示書を画像生成ツールで開くか、同じコマンドに --run を付けると Codex CLI が実行します。');
      break;
    }
    mkdirSync(join(dir, 'assets', 'img'), { recursive: true });
    const args = ['exec', '-C', dir, '--skip-git-repo-check', '-s', 'workspace-write', '-o', join(dir, 'codex-image-report.md'), '-'];
    console.log(`codex ${args.join(' ')}`);
    let r;
    try { r = runImageAgent(args, text); } catch (err) { die(err.message); }
    if (r.error) die('Codex CLI を起動できませんでした。PATH を確認するか、出力された指示書を画像生成ツールで開いてください。');
    if (r.status !== 0) die('Codex CLI の画像生成が完了しませんでした。指示書と実行結果を確認してください。');
    const done = slots.filter((s) => existsSync(join(dir, s.file))).length;
    console.log(`\n生成結果: ${done}/${slots.length} 枚が保存されました。続けて ${flags.site ? 'site' : 'build'} を実行してください。`);
    process.exit(done === slots.length ? 0 : 3);
  }
  default:
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 13).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}
