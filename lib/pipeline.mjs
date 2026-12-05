// URLの取り込みと、サイトの書き出し。CLI（scripts/lp.mjs）とMCP（mcp/server.mjs）の両方から使う
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fetchSalon, frameFromSalon, downloadPhotos } from './hpb.mjs';
import { siteFromSalon, validateSite, renderSite } from './site.mjs';

export const readPhotos = (dir) => (existsSync(join(dir, 'photos.json')) ? JSON.parse(readFileSync(join(dir, 'photos.json'), 'utf8')) : null);

/**
 * ホットペッパービューティーのサロンURL → 事実（source.json）・写真（assets/photos, photos.json, photos.html）・下書き（frame.json, site.json）
 * 書きかけの frame.json / site.json は残す（force のときだけ作り直す）
 */
export async function importSalon(url, dir, { goal, theme = 'natural', styles = 24, photos: wantPhotos = true, force = false, log = () => {} } = {}) {
  const src = await fetchSalon(url);
  if (!src.name) throw new Error('店名を読み取れませんでした。ページの作りが変わった可能性があります');
  mkdirSync(join(dir, 'assets', 'img'), { recursive: true });
  writeFileSync(join(dir, 'source.json'), JSON.stringify(src, null, 2));
  log(`読み取り: ${src.name}（${src.address}）\n  クーポン ${src.coupons.length} ／ メニュー ${src.menu.length} ／ スタイリスト ${src.stylists.length} ／ スタイル ${src.styles.length}（全${src.style_total}） ／ 特集 ${src.features.length} ／ 口コミ ${src.rating ? `${src.rating.count}件・平均${src.rating.value}` : 'なし'}`);
  let photos = readPhotos(dir);
  const by = {};
  if (wantPhotos) {
    log(`写真を取得しています（${src.photos.length}枚のうち、スタイルは先頭${styles}枚まで）…`);
    photos = await downloadPhotos(src, dir, { styles, force, log: (m) => log('  ' + m) });
    for (const p of photos.photos) by[p.kind] = (by[p.kind] || 0) + 1;
    log(`  保存 ${photos.photos.length}枚: ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(' ／ ')}\n  一覧: ${join(dir, 'photos.html')}（目で見て選ぶ）`);
  }
  const written = []; const kept = [];
  for (const [name, make] of [
    ['frame.json', () => frameFromSalon(src, { goal, photos })],
    ['site.json', () => siteFromSalon(src, photos, { theme })],
  ]) {
    const p = join(dir, name);
    if (existsSync(p) && !force) { kept.push(name); log(`そのまま: ${p}（書いた内容を残しました。作り直すなら --force）`); continue; }
    writeFileSync(p, JSON.stringify(make(), null, 2));
    written.push(name);
    log(`作成: ${p}`);
  }
  return { source: src, photos, by, written, kept };
}

/** site.json → <dir>/site/ に5ページとCSSを書き出し、使う写真だけをコピーする。使わなくなった写真は site/ から消す */
export function buildSite(dir, { motion = true } = {}) {
  const p = join(dir, 'site.json');
  if (!existsSync(p)) throw new Error(`site.json がありません: ${p}`);
  const site = JSON.parse(readFileSync(p, 'utf8'));
  if (!motion) (site.meta ||= {}).motion = false; // スクロールで出す動きを付けない（画面キャプチャや印刷用）
  const photos = readPhotos(dir);
  const v = validateSite(site, { exists: (f) => existsSync(join(dir, f)) || (site.images || []).some((i) => i.file === f), photos: photos?.photos || [] });
  if (!v.ok) throw new Error(`site.json にエラーがあります。先に直してください:\n- ${v.errors.join('\n- ')}`);
  const sizes = Object.fromEntries((photos?.photos || []).map((x) => [x.file, { w: x.w, h: x.h }]));
  const { files, used } = renderSite(site, { sizes });
  const out = join(dir, 'site');
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(out, name)), { recursive: true });
    writeFileSync(join(out, name), text);
  }
  let copied = 0; const missing = [];
  for (const f of used) {
    if (!existsSync(join(dir, f))) { missing.push(f); continue; }
    mkdirSync(dirname(join(out, f)), { recursive: true });
    copyFileSync(join(dir, f), join(out, f));
    copied++;
  }
  // 公開フォルダに、選ばなかった写真を残さない（権利の都合で外した写真が一緒に公開されるのを防ぐ）
  const keep = new Set(used.map((f) => f.replace(/\\/g, '/')));
  const removed = [];
  for (const sub of ['assets/photos', 'assets/img']) {
    const d = join(out, sub);
    if (!existsSync(d)) continue;
    for (const name of readdirSync(d)) {
      const rel = `${sub}/${name}`;
      if (keep.has(rel) || !statSync(join(d, name)).isFile()) continue;
      rmSync(join(d, name));
      removed.push(rel);
    }
  }
  return { out, pages: Object.keys(files).filter((n) => n.endsWith('.html')), copied, missing, removed, warnings: v.warnings };
}
