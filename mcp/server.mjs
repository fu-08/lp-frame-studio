#!/usr/bin/env node
// lp-frame-studio MCP server (stdio / 改行区切りJSON-RPC 2.0)。依存パッケージなし。
// 起動: node mcp/server.mjs
import { createInterface } from 'node:readline';
import { readFileSync, existsSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import {
  ROOT, data, listIndustries, findIndustry, getFormulas, getStructure,
  newFrame, validateFrame, searchExamples, imageBrief,
} from '../lib/core.mjs';
import { fetchSalon, frameFromSalon } from '../lib/hpb.mjs';
import { salonData, siteFromSalon, validateSite } from '../lib/site.mjs';
import { importSalon, buildSite, readPhotos } from '../lib/pipeline.mjs';

const SERVER = { name: 'lp-frame-studio', version: '1.1.0' };
const str = { type: 'string' };
const absDir = (dir) => {
  if (!dir || !isAbsolute(dir)) throw new Error('dir は絶対パスで指定してください（例: C:/work/my-salon や /home/me/my-salon）');
  return dir;
};
// 美容室サイトの集計（data/salon-sites.json）から、聞かれた部分だけ返す
const SALON_PARTS = {
  words: ['words', 'menu'],
  copy: ['copy_patterns', 'from_listing'],
  structure: ['nav', 'top_page', 'reserve', 'links'],
  design: ['design', 'tech'],
  themes: ['themes'],
};
const salonGuide = (part) => {
  const d = salonData();
  const keys = part ? SALON_PARTS[part] : ['source', ...SALON_PARTS.words, ...SALON_PARTS.copy, ...SALON_PARTS.structure, ...SALON_PARTS.design, ...SALON_PARTS.themes];
  if (!keys) throw new Error(`part は ${Object.keys(SALON_PARTS).join(' / ')} のどれかです`);
  return Object.fromEntries([['source', d.source], ...keys.map((k) => [k, d[k]])]);
};

const TOOLS = [
  {
    name: 'lp_list_industries',
    description: 'LP分析データがある業種・ジャンルの一覧（id、名称、サブジャンル、サンプル数、信頼度）を返す。最初に呼ぶ。',
    inputSchema: { type: 'object', properties: {} },
    run: () => ({ source: data().industries.source, goals: data().industries.goals.map((g) => ({ id: g.id, name: g.name })), industries: listIndustries() }),
  },
  {
    name: 'lp_get_playbook',
    description: '業種別プレイブック一式（読者心理、頻出語、FVコピーの型、見出し例、構成、CTA、ビジュアル傾向、表現上の注意）を返す。industry は id・日本語名・サブジャンル名（例: 整体, 税理士, 脱毛サロン）のどれでもよい。',
    inputSchema: { type: 'object', properties: { industry: str }, required: ['industry'] },
    run: ({ industry }) => need(findIndustry(industry), industry),
  },
  {
    name: 'lp_get_copy_formulas',
    description: 'キャッチコピーのフォーマット（型）を返す。industry を渡すとその業種でよく使われる型を先頭に並べる。section で fv / problem / reasons / cta などに絞れる。',
    inputSchema: { type: 'object', properties: { industry: str, section: str } },
    run: (a) => ({ rules: data().formulas.rules, formulas: getFormulas(a), parts: data().formulas.parts }),
  },
  {
    name: 'lp_get_structure',
    description: '業種とゴール（CVの種類）に合わせたセクション構成を順番つきで返す。goal 省略時は業種の標準ゴール。',
    inputSchema: { type: 'object', properties: { industry: str, goal: { type: 'string', description: 'consult / trial / line / document / purchase / entry / optin' } }, required: ['industry'] },
    run: ({ industry, goal }) => need(getStructure(industry, goal), industry),
  },
  {
    name: 'lp_get_section',
    description: 'セクション種別ごとの定義（目的、見出しテンプレート、コピー欄、画像スロット）を返す。id 省略で全件。',
    inputSchema: { type: 'object', properties: { id: str } },
    run: ({ id }) => (id ? need(data().sections.sections.find((s) => s.id === id), id) : data().sections.sections),
  },
  {
    name: 'lp_new_frame',
    description: 'frame.json の雛形を生成する。コピー欄は書き方ヒント付きの空欄、画像スロットは業種トーンを織り込んだプロンプト下書き入り。これを埋めてから Codex に画像生成を渡す。',
    inputSchema: { type: 'object', properties: { industry: str, goal: str, project: str }, required: ['industry'] },
    run: (a) => newFrame(a),
  },
  {
    name: 'lp_get_image_brief',
    description: '業種のビジュアル傾向（被写体・配色・トーン）と、セクションごとの画像スロット仕様（役割・比率・サイズ・プロンプトの土台・避けるもの）を返す。Codex の画像生成に渡す前の確認用。',
    inputSchema: { type: 'object', properties: { industry: str, section: str }, required: ['industry'] },
    run: ({ industry, section }) => need(imageBrief(industry, section), industry),
  },
  {
    name: 'lp_search_examples',
    description: '同梱した架空のLP企画例をキーワードまたは業種で検索する。',
    inputSchema: { type: 'object', properties: { query: str, industry: str } },
    run: ({ query, industry }) => searchExamples(query, industry),
  },
  {
    name: 'lp_validate_frame',
    description: 'frame.json の抜け漏れを検査する（FVコピーの長さ、CTAの数、社会的証明の有無、画像プロンプト、断定表現など）。frame はオブジェクトかJSON文字列。',
    inputSchema: { type: 'object', properties: { frame: {} }, required: ['frame'] },
    run: ({ frame }) => validateFrame(typeof frame === 'string' ? JSON.parse(frame) : frame),
  },
  {
    name: 'lp_import_hotpepper',
    description: 'ホットペッパービューティーのサロンURLから、店の事実（店名・住所・アクセス・営業時間・クーポンと価格・スタイリスト・スタイル名・口コミの件数と平均点）と、掲載写真（店内・特集・スタイル・スタッフ）を取り込む。dir（絶対パス）を渡すと、そこに source.json・assets/photos/・photos.json・photos.html（写真の一覧）・frame.json（LPの下書き）・site.json（自社サイトの下書き）を作り、要約を返す。dir が無ければ写真は保存せず、source・frame・site を返すだけ。口コミの本文・ブログ・電話番号は取り込まない。紹介文は言い換えの材料で、そのまま使わない。店の本人か、店から任された人の依頼で使う。',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: '例: https://beauty.hotpepper.jp/slnH000000000/' }, dir: { type: 'string', description: '保存先フォルダの絶対パス。省略すると保存しない' }, goal: str, theme: { type: 'string', description: 'サイトのテーマ: natural / mode / soft' }, styles: { type: 'number', description: '保存するスタイル写真の枚数（既定 24）' }, force: { type: 'boolean', description: '書きかけの frame.json / site.json を作り直す' } }, required: ['url'] },
    run: async ({ url, dir, goal, theme, styles, force }) => {
      if (!dir) { const source = await fetchSalon(url); return { source, frame: frameFromSalon(source, { goal }), site: siteFromSalon(source, null, { theme }), note: '写真は保存していません。dir を渡すと、写真と下書きをフォルダに作ります' }; }
      const r = await importSalon(url, absDir(dir), { goal, theme, styles: Number(styles) || 24, force: !!force });
      const s = r.source;
      return {
        dir,
        salon: { name: s.name, address: s.address, access: s.access_short, hours: s.hours, holiday: s.holiday, rating: s.rating, reserve_url: s.reserve_url },
        counts: { coupons: s.coupons.length, menu: s.menu.length, stylists: s.stylists.length, styles: s.styles.length, style_total: s.style_total, features: s.features.length },
        photos: { saved: r.photos?.photos.length || 0, by_kind: r.by, sheet: join(dir, 'photos.html') },
        written: r.written, kept: r.kept,
        not_imported: s.not_imported,
        rights_check: r.photos?.rights_check || [],
        next: 'photos.html を見て写真を選ぶ → source.json を読んで frame.json / site.json を書く → lp_validate_frame / lp_validate_site → lp.mjs build / lp_build_site',
      };
    },
  },
  {
    name: 'lp_get_salon_site_guide',
    description: '美容室の自社サイト53件（制作事例ギャラリー掲載分）の集計を返す。part で絞れる: words（頻出語・メニューの語）/ copy（コピーの型と、予約サイトの掲載文を自社サイトの言葉に直す規則）/ structure（ナビ・トップページの順番・予約先）/ design（色・書体・レイアウトの型）/ themes（site.json の3テーマ）。省略すると全項目。傾向であり、成果の証明ではない。',
    inputSchema: { type: 'object', properties: { part: { type: 'string', description: 'words / copy / structure / design / themes' } } },
    run: ({ part }) => salonGuide(part),
  },
  {
    name: 'lp_validate_site',
    description: 'site.json（美容室の自社サイト）を検査する。予約先・ヒーロー写真の有無、写真ファイルの存在、店内・スタイル・スタッフに生成画像を使っていないか、予約サイトの記号（【】★◎♪）や最上級・確かめられない売り文句の残り、説明文の長さなど。site はオブジェクトかJSON文字列。dir（絶対パス）を渡すと、そのフォルダの site.json と写真の有無を見る。',
    inputSchema: { type: 'object', properties: { site: {}, dir: str } },
    run: ({ site, dir }) => {
      if (dir) {
        absDir(dir);
        const s = site ? (typeof site === 'string' ? JSON.parse(site) : site) : JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8'));
        return validateSite(s, { exists: (f) => existsSync(join(dir, f)), photos: readPhotos(dir)?.photos || [] });
      }
      if (!site) throw new Error('site か dir のどちらかを渡してください');
      return validateSite(typeof site === 'string' ? JSON.parse(site) : site);
    },
  },
  {
    name: 'lp_build_site',
    description: 'dir（絶対パス）の site.json から、自社サイトを <dir>/site/ に書き出す（index.html・menu.html・style.html・staff.html・salon.html と assets/）。使う写真だけをコピーし、使わなくなった写真は site/ から消す。エラーがあれば書き出さずに理由を返す。',
    inputSchema: { type: 'object', properties: { dir: str, motion: { type: 'boolean', description: 'false にすると、スクロールで出す動きを付けない' } }, required: ['dir'] },
    run: ({ dir, motion }) => buildSite(absDir(dir), { motion: motion !== false }),
  },
];

function need(v, q) {
  if (v) return v;
  throw new Error(`見つかりません: ${q}。lp_list_industries で一覧を確認してください。`);
}

const RESOURCES = [
  ['lp://guide/overview', 'LP Frame Studio の使い方', 'README.md'],
  ['lp://guide/editorial', 'URL取り込みと編集の進め方', 'SKILL.md'],
];

async function handle(msg) {
  const { id, method, params } = msg;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return ok({
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {}, resources: {} },
        serverInfo: SERVER,
        instructions: '日本語LPの業種別コピー・構成データと、美容室の自社サイトの作成。LPは lp_list_industries → lp_get_playbook → lp_new_frame →（コピー記入）→ lp_validate_frame の順。美容室は lp_import_hotpepper（url と保存先 dir）で店の事実と写真を取り込み、lp_get_salon_site_guide を読んで site.json を書き、lp_validate_site → lp_build_site でサイトを書き出す。店内・スタイル・スタッフの写真は実写だけを使う。',
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } };
      try {
        const out = await tool.run(params.arguments || {});
        return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: String(e.message || e) }], isError: true });
      }
    }
    case 'resources/list':
      return ok({ resources: RESOURCES.map(([uri, name]) => ({ uri, name, mimeType: 'text/markdown' })) });
    case 'resources/read': {
      const r = RESOURCES.find(([uri]) => uri === params?.uri);
      if (!r) return { jsonrpc: '2.0', id, error: { code: -32002, message: `Resource not found: ${params?.uri}` } };
      return ok({ contents: [{ uri: r[0], mimeType: 'text/markdown', text: readFileSync(join(ROOT, r[2]), 'utf8') }] });
    }
    case 'resources/templates/list':
      return ok({ resourceTemplates: [] });
    case 'prompts/list':
      return ok({ prompts: [] });
    default:
      if (id === undefined) return null; // notification
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
    return;
  }
  const res = await handle(msg);
  if (res) process.stdout.write(JSON.stringify(res) + '\n');
});
