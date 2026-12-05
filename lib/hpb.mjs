// ホットペッパービューティーのサロンページ → source.json（事実の材料）＋ 写真 → frame.json / site.json の下書き。
// 前提：使うのは、その店の本人か、店から任された人。自分の店の掲載内容を、自社のLP・サイトに移すための道具。
// 取り込むもの：店名・住所・営業時間・メニューと価格・スタイリストの肩書きと歴・口コミの件数と平均点、
//               店内／特集／こだわり／雰囲気／スタイル（施術例）／スタイリストの写真（元の大きさ。出どころは photos.json に残す）。
// 取り込まないもの：口コミの本文（投稿者の著作物）、ブログ、電話番号。紹介文は言い換えの材料としてだけ持つ。
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { newFrame } from './core.mjs';

const BASE = 'https://beauty.hotpepper.jp';
const UA = 'Mozilla/5.0 (lp-frame-studio)';
const ent = (s) => String(s ?? '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => (n === '65279' ? '' : String.fromCodePoint(+n)));
const text = (html) => ent(String(html ?? '').replace(/<br\s*\/?>/g, '').replace(/<[^>]+>/g, ' ')).replace(/[\s　]+/g, ' ').trim();
const pick = (html, re) => { const m = html.match(re); return m ? text(m[1]) : ''; };
const all = (html, re) => [...html.matchAll(re)].map((m) => text(m[1])).filter(Boolean);
const uniqBy = (arr, key) => { const seen = new Set(); return arr.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };

/** URL か slnH… の文字列からサロンIDを取り出す */
export function salonId(input) {
  const m = String(input || '').match(/sln(H\d{6,})/);
  if (!m) throw new Error('ホットペッパービューティーのサロンURLではありません（例: https://beauty.hotpepper.jp/slnH000000000/）');
  return m[1];
}

async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ja' }, redirect: 'follow' });
  if (!r.ok) throw new Error(`取得できませんでした（${r.status}）: ${url}`);
  return r.text();
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** サロンのトップ・クーポン・スタイリスト・スタイル・こだわりの5ページだけを、間隔を空けて1回ずつ読む */
export async function fetchSalon(input) {
  const id = salonId(input);
  const root = `${BASE}/sln${id}/`;
  const top = await get(root);
  const pages = { id, top };
  for (const name of ['coupon', 'stylist', 'style', 'kodawari']) {
    await wait(1200);
    pages[name] = await get(`${root}${name}/`).catch(() => '');
  }
  return parseSalon(pages);
}

function coupons(html) {
  return html.split(/<td class="couponLabelCT\d+[^"]*"[^>]*>/).slice(1).map((chunk) => {
    const end = chunk.search(/<\/table>/);
    const c = end > 0 ? chunk.slice(0, end) : chunk;
    const cond = {};
    for (const m of c.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) cond[text(m[1]).replace(/[：:]$/, '')] = text(m[2]);
    return {
      target: text(c.slice(0, c.indexOf('</td>'))).replace(/\s/g, ''),
      name: pick(c, /class="couponMenuName[^"]*"[^>]*>([\s\S]*?)<\/p>/),
      price: pick(c, /class="couponMenuPrice[^"]*"[^>]*>([\s\S]*?)<\/p>/),
      menus: all(c, /class="couponMenuIcon[^"]*"[^>]*>([\s\S]*?)<\/li>/g),
      limits: all((c.match(/class="limitedCouponIcon"[^>]*>([\s\S]*?)<\/ul>/) || [])[1] || '', /<li[^>]*>([\s\S]*?)<\/li>/g),
      description: pick(c, /class="couponDescription[^"]*"[^>]*>([\s\S]*?)<\/p>/),
      day: cond['来店日条件'] || '', stylist: cond['対象スタイリスト'] || '', other: cond['その他条件'] || '',
    };
  }).filter((c) => c.name && c.price);
}

// 写真。URLの ?… を外すと、店が登録した元の大きさ（長辺1200px前後）が返る
const IMG = /<img\b[^>]*\bsrc="(https:\/\/imgbp\.hotp\.jp\/CSP\/IMG_SRC\/[^"?]+)[^"]*"[^>]*>/g;
const altOf = (tag) => ent((tag.match(/\balt="([^"]*)"/) || [])[1] || '').replace(/\s+/g, ' ').trim();
const imageId = (url) => (url.match(/\/(B\d+)\.\w+$/) || [])[1] || url;
const firstImg = (html) => { const m = [...html.matchAll(IMG)][0]; return m ? { url: m[1], alt: altOf(m[0]) } : null; };
/** スタイル名・クーポン名から、店名の飾り（《》【】★）を落とす */
export const cleanLabel = (s) => String(s || '').replace(/《[^》]*》|【[^】]*】|[★☆♪◎]/g, ' ').replace(/[\s　]+/g, ' ').trim();

export function parseSalon({ id, top, coupon = '', stylist = '', style = '', kodawari = '' }) {
  const ld = [...top.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => { try { return JSON.parse(m[1]); } catch { return null; } })
    .find((j) => j && /Salon/.test(j['@type'] || '')) || {};
  const table = {};
  const tbl = (top.match(/class="slnDataTbl[\s\S]*?<\/table>/) || [''])[0];
  for (const m of tbl.matchAll(/<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) table[text(m[1])] = text(m[2].replace(/<p class="slnDataNote">[\s\S]*?<\/p>/, ''));
  const headList = all((top.match(/口コミ・平均点について[\s\S]*?<ul class="fs10">([\s\S]*?)<\/ul>/) || top.match(/<ul class="fs10">([\s\S]*?)<\/ul>/) || [])[1] || '', /<li[^>]*>([\s\S]*?)<\/li>/g);

  const features = uniqBy([...top.matchAll(/class="cpnTyingTitle[^"]*"[^>]*>([\s\S]*?)<\/p>[\s\S]*?class="cpnTyingDescription[^"]*"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>\s*<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => ({ theme: text(m[1]), headline: text(m[2]), body: text(m[3]) })), (f) => f.theme);
  const kodawariTop = uniqBy([...top.matchAll(/class="[^"]*slnKodawariSecondHeading[^"]*"[^>]*>([\s\S]*?)<\/p>\s*<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => ({ headline: text(m[1]), body: text(m[2]) })), (k) => k.headline);
  const message = pick(top, /からの一言<\/h2>[\s\S]*?<p class="pB5[^"]*"[^>]*>([\s\S]*?)<\/p>/);
  const atmosphere = all(top, /alt="[^"]*の雰囲気（([^"]*?)）"/g);

  // 写真：同じ画像は最初に見つけた1回だけ数える
  const photos = [];
  const seen = new Set();
  const add = (p) => { const k = imageId(p.url); if (!p.url || seen.has(k)) return; seen.add(k); photos.push({ ...p, image_id: k }); };
  for (const m of top.matchAll(IMG)) {
    const a = altOf(m[0]);
    let x;
    if (/のサロンヘッダー$/.test(a)) add({ kind: 'header', url: m[1], caption: '', page: 'top' });
    else if (/のお店ロゴ$/.test(a)) add({ kind: 'logo', url: m[1], caption: '', page: 'top' });
    else if ((x = a.match(/の雰囲気（(.*)）$/))) add({ kind: 'atmosphere', url: m[1], caption: x[1], page: 'top' });
    else if ((x = a.match(/の写真\/(.+)$/))) add({ kind: 'feature', url: m[1], caption: x[1], page: 'top' });
    else if (/の写真$/.test(a)) add({ kind: 'salon', url: m[1], caption: '', page: 'top' });
  }
  const kodawariSteps = [];
  for (const m of kodawari.matchAll(/<li class="[^"]*kodawariStepCassette[^"]*">([\s\S]*?)<\/li>/g)) {
    const title = pick(m[1], /class="kodawariTtl"[^>]*>([\s\S]*?)<\/p>/);
    const body = pick(m[1], /class="[^"]*kodawariTxt[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    if (title) kodawariSteps.push({ title, body });
    const im = firstImg(m[1]);
    if (im) add({ kind: 'kodawari', url: im.url, caption: title, page: 'kodawari' });
  }

  const people = [];
  for (const m of stylist.matchAll(/<td class="vaT">([\s\S]*?)<\/td>/g)) {
    const c = m[1];
    const name = pick(c, /\/stylist\/T\d+\/">(?!<img)([\s\S]*?)<\/a>/);
    if (!name) continue;
    const years = (c.match(/（歴([^）]+)）/) || [])[1] || '';
    const im = firstImg(c);
    people.push({
      name, kana: pick(c, /class="db fs10[^"]*"[^>]*>([\s\S]*?)<\/p>/),
      role: pick(c, /class="fgPink"[^>]*>([\s\S]*?)<\/span>/), years,
      comment: pick(c, /class="mT5 fs10 hMin30"[^>]*>([\s\S]*?)<\/div>/),
      bookable: /指名して予約する/.test(c),
    });
    if (im) add({ kind: 'stylist', url: im.url, caption: name, name, page: 'stylist' });
  }
  const styles = [];
  for (const m of style.matchAll(/<td class="vaT">([\s\S]*?)<\/td>/g)) {
    const c = m[1];
    const sid = (c.match(/\/style\/(L\d+)\.html/) || [])[1];
    const im = firstImg(c);
    if (!sid || !im) continue;
    const name = pick(c, /<p class="mT10 lh18">\s*<a[^>]*>([\s\S]*?)<\/a>/);
    const by = (text(c).match(/担当スタイリスト：\s*(.+)$/) || [])[1] || '';
    styles.push({ id: sid, name, stylist: by, url: `${BASE}/sln${id}/style/${sid}.html` });
    add({ kind: 'style', url: im.url, caption: cleanLabel(name), name, stylist: by, style_id: sid, page: 'style' });
  }
  // スタイル・スタイリストのページが読めなかったときは、トップに出ている数枚で補う
  for (const m of top.matchAll(/<a\b[^>]*href="[^"]*\/(style\/L\d+\.html|stylist\/T\d+\/)"[^>]*>\s*(<img\b[^>]*>)/g)) {
    const im = firstImg(m[2]);
    if (!im) continue;
    const label = im.alt.replace(/^.*?\)\s*/, '');
    if (m[1].startsWith('style')) add({ kind: 'style', url: im.url, caption: cleanLabel(label), name: label, style_id: (m[1].match(/L\d+/) || [])[0], page: 'top' });
    else add({ kind: 'stylist', url: im.url, caption: label, name: label, page: 'top' });
  }

  const menu = [...coupon.matchAll(/class="menuTbl[\s\S]*?<\/table>/g)].map((m) => ({
    name: pick(m[0], /class="[^"]*couponMenuName[^"]*"[^>]*>([\s\S]*?)<\/p>/),
    price: pick(m[0], /class="fs16[^"]*"[^>]*>([\s\S]*?)<\/span>/),
    note: pick(m[0], /class="mT10 fgGray fs11[^"]*"[^>]*>([\s\S]*?)<\/p>/),
  })).filter((x) => x.name);

  const rating = ld.aggregateRating ? { value: ld.aggregateRating.ratingValue, count: ld.aggregateRating.reviewCount } : null;
  const today = new Date().toISOString().slice(0, 10);
  return {
    $schema: 'lp-source/hotpepper-beauty/1',
    fetched_at: today,
    id, url: `${BASE}/sln${id}/`,
    reserve_url: `${BASE}/CSP/bt/reserve/?storeId=${id}`,
    name: pick(top, /class="detailTitle"[^>]*>([\s\S]*?)<\/p>/) || ld.name || '',
    name_listing: ld.name || '', kana: pick(top, /class="detailTitleKana"[^>]*>([\s\S]*?)<\/p>/),
    catch: ent(ld.description || ''),
    lead: pick(top, /class="slnTopImgDescription"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/),
    address: table['住所'] || ent(ld.address || ''), access_short: headList[1] || '', access_guide: table['アクセス・道案内'] || '',
    geo: ld.geo ? { lat: ld.geo.latitude, lng: ld.geo.longitude } : null,
    hours: table['営業時間'] || '', holiday: table['定休日'] || '', payment: table['支払い方法'] || '',
    cut_price: table['カット価格'] || ent(ld.priceRange || ''), seats: table['席数'] || '', staff: table['スタッフ数'] || '', parking: table['駐車場'] || '',
    conditions: (table['こだわり条件'] || '').split(/[／/]/).map((s) => s.trim()).filter(Boolean),
    rating, rating_note: rating ? `ホットペッパービューティーの口コミ平均点（直近1年間の集計）と件数。取得日 ${today}` : '',
    features, kodawari: kodawariTop, kodawari_steps: kodawariSteps, message, atmosphere,
    coupons: uniqBy([...coupons(coupon), ...coupons(top)], (c) => c.name),
    menu, stylists: uniqBy(people, (p) => p.name),
    styles, style_total: Number(pick(style, /class="numberOfResult">([\s\S]*?)<\/span>/)) || styles.length,
    photos,
    not_imported: ['口コミの本文', 'ブログ', '電話番号（掲載サイト経由の番号の可能性があるため）', 'スタイルの2ページ目以降', 'クーポンに付いた写真'],
  };
}

/** 画像の大きさ（JPEG / PNG）を、ファイルの先頭から読む */
export function imageSize(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const mk = buf[i + 1];
    if (mk === 0xff) { i++; continue; }
    if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue; }
    if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

/** 予約を受けている、その店のスタイリストだけを残す（掲載だけの枠・予約待ちの枠は外す） */
export const listedStylists = (src) => src.stylists.filter((p) => p.bookable && p.years && !/予約待ち|掲載のみ/.test(p.name + p.role));

export const RIGHTS_CHECK = [
  'その写真は店が撮ったものか。掲載先のカメラマンが撮った写真は、掲載先に使用の可否を確かめる',
  'モデル・お客様・スタッフ本人に、自社のサイトやLPへの掲載の了承を取ってあるか',
  '退職したスタッフ、他店舗のスタッフの写真が混ざっていないか',
];

/**
 * source.json の写真を <dir>/assets/photos/ に保存し、出どころを photos.json に残す。
 * 1枚ずつ間隔を空けて取り、すでにあるファイルは取り直さない。
 */
export async function downloadPhotos(src, dir, { styles = 24, force = false, delay = 350, log = () => {} } = {}) {
  const outDir = join(dir, 'assets', 'photos');
  mkdirSync(outDir, { recursive: true });
  const names = new Set(listedStylists(src).map((p) => p.name));
  const want = [
    ...src.photos.filter((p) => !['style', 'stylist'].includes(p.kind)),
    ...src.photos.filter((p) => p.kind === 'stylist' && names.has(p.name)),
    ...src.photos.filter((p) => p.kind === 'style').slice(0, styles),
  ];
  const count = {};
  const list = [];
  for (const p of want) {
    count[p.kind] = (count[p.kind] || 0) + 1;
    const id = `${p.kind}-${String(count[p.kind]).padStart(2, '0')}`;
    const file = `assets/photos/${id}${extname(new URL(p.url).pathname) || '.jpg'}`;
    const abs = join(dir, file);
    let buf;
    if (existsSync(abs) && !force) buf = readFileSync(abs);
    else {
      try {
        const r = await fetch(p.url, { headers: { 'User-Agent': UA, Accept: 'image/jpeg,image/png,*/*;q=0.5' } });
        if (!r.ok) throw new Error(String(r.status));
        buf = Buffer.from(await r.arrayBuffer());
        writeFileSync(abs, buf);
      } catch (e) { log(`取得できず: ${id}（${e.message}）`); await wait(delay); continue; }
      await wait(delay);
    }
    const size = imageSize(buf) || { w: 0, h: 0 };
    list.push({
      id, kind: p.kind, file, w: size.w, h: size.h, bytes: buf.length,
      caption: p.caption || '', ...(p.name ? { name: p.name } : {}), ...(p.stylist ? { stylist: p.stylist } : {}), ...(p.style_id ? { style_id: p.style_id } : {}),
      source_url: p.url, source_page: p.page,
    });
  }
  const manifest = {
    $schema: 'lp-photos/1', source: src.url, fetched_at: src.fetched_at,
    note: '店の掲載ページにあった写真の控え。使う前に photos.html で目で見て選ぶ。文字入り・暗い・同じ構図の写真は使わない',
    rights_check: RIGHTS_CHECK,
    kinds: { salon: '店内・外観（トップの写真）', feature: '特集の写真', kodawari: 'こだわりの写真', atmosphere: '雰囲気の写真', style: 'スタイル（施術例）', stylist: 'スタイリスト', header: 'ヘッダー画像（文字入りのことが多い）', logo: 'ロゴ' },
    photos: list,
  };
  writeFileSync(join(dir, 'photos.json'), JSON.stringify(manifest, null, 1));
  writeFileSync(join(dir, 'photos.html'), photoSheet(manifest, src.name));
  return manifest;
}

/** 写真を目で見て選ぶための一覧ページ */
export function photoSheet(manifest, title = '') {
  const e = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const groups = Object.keys(manifest.kinds).map((k) => [k, manifest.photos.filter((p) => p.kind === k)]).filter(([, a]) => a.length);
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>写真の一覧｜${e(title)}</title>
<style>body{font-family:"Noto Sans JP","Yu Gothic",sans-serif;margin:24px;color:#222;background:#fafafa}h1{font-size:18px}h2{font-size:15px;margin:32px 0 10px;border-bottom:1px solid #ccc;padding-bottom:6px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}figure{margin:0;background:#fff;border:1px solid #ddd}img{width:100%;height:auto;display:block}figcaption{font-size:11px;line-height:1.5;padding:6px 8px}b{font-size:13px}ul{font-size:12px}</style></head><body>
<h1>写真の一覧（${e(title)}）</h1><p style="font-size:12px">${e(manifest.note)}。取得日 ${e(manifest.fetched_at)}</p><ul>${manifest.rights_check.map((r) => `<li>${e(r)}</li>`).join('')}</ul>
${groups.map(([k, a]) => `<h2>${e(manifest.kinds[k])}（${a.length}枚）</h2><div class="g">${a.map((p) => `<figure><img src="${e(p.file)}" loading="lazy" alt=""><figcaption><b>${e(p.id)}</b> ${p.w}×${p.h}<br>${e(p.caption)}${p.stylist ? `<br>担当: ${e(p.stylist)}` : ''}</figcaption></figure>`).join('')}</div>`).join('\n')}
</body></html>`;
}

const yen = (s) => String(s || '').replace(/[¥￥]/g, '').trim();
/** クーポン名から飾り（【】★、末尾の金額）を落として、メニュー名だけにする */
export const cleanName = (s) => String(s || '')
  .replace(/【[^】]*】|[★☆♪◎]|《[^》]*》/g, ' ').replace(/[¥￥]?\s?[\d,]{4,}\s*円?/g, ' ')
  .replace(/\d+\s*→\s*$/g, ' ').replace(/[\s　]+/g, ' ').replace(/^[\s+＋]+|[\s+＋]+$/g, '').trim();
/** 店名から読みがな・かっこ書きを外した、短い呼び名 */
export const shortName = (src) => src.name.replace(/[【（(].*$/, '').trim() || src.name;

/** source.json から frame.json の下書きを起こす。事実の欄は埋め、コピーの欄は材料（_source）を添えて空けておく */
export function frameFromSalon(src, { goal = 'trial', photos = null } = {}) {
  const short = shortName(src);
  const frame = newFrame({ industry: 'hair-salon', goal, project: short });
  const m = frame.meta;
  const firstTimer = src.coupons.find((c) => /新規/.test(c.target));
  const shots = photos?.photos || [];
  const of = (...kinds) => shots.filter((p) => kinds.includes(p.kind)).map((p) => `${p.file}（${p.w}×${p.h}${p.caption ? '・' + p.caption.slice(0, 24) : ''}）`);
  const face = Object.fromEntries(shots.filter((p) => p.kind === 'stylist').map((p) => [p.name, p.file]));
  m.source = { type: 'hotpepper-beauty', url: src.url, fetched_at: src.fetched_at };
  if (shots.length) m.photos = { manifest: 'photos.json', sheet: 'photos.html', note: '実写を使う枠は images[].file（複数枚の枠は files[]）を assets/photos/… に書き換える。目で見て選ぶこと' };
  m.offer = firstTimer ? `【確認】新規クーポン: ${cleanName(firstTimer.name)} ${firstTimer.price}（${firstTimer.day || '条件なし'}）` : '【初回の特典があれば書く】';
  m.proof = [
    src.rating ? `ホットペッパービューティー口コミ ${src.rating.count.toLocaleString('ja-JP')}件・平均${src.rating.value}（直近1年、${src.fetched_at}時点）` : null,
    src.access_short || null, src.hours ? `営業時間 ${src.hours.split(/[（(＊※]/)[0].trim()}` : null,
    src.seats || null, src.staff || null, ...src.conditions.slice(0, 6),
  ].filter(Boolean);
  m.keep_words = [...new Set([short, ...short.split(/\s+/)])].filter((w) => w.length >= 2 && w.length <= 16);
  const material = { catch: src.catch, lead: src.lead, message: src.message, features: src.features, kodawari: src.kodawari, atmosphere: src.atmosphere };

  for (const s of frame.sections) {
    const c = s.copy;
    if (c.cta && typeof c.cta === 'object') Object.assign(c.cta, { label: '空席を確認して予約する', micro: '24時間ネット予約OK・当日予約も受付', href: src.reserve_url });
    if (s.type === 'fv') {
      c._source = { ...material, note: '掲載文は言い換えの材料。文をそのまま写さない' };
      if (shots.length) c._photos = of('salon', 'atmosphere', 'style');
      c.eyebrow = `【確認】${(src.access_short.split(/[、,]/)[0] || '').trim()}の美容室`;
      c.badges = [
        src.rating ? `口コミ\n**${src.rating.count.toLocaleString('ja-JP')}**件` : null,
        src.rating ? `平均評価\n**${src.rating.value}**点` : null,
        (src.access_short.match(/(\S+?駅)徒歩(\d+)分/) || []).length ? `${src.access_short.match(/(\S+?駅)徒歩(\d+)分/)[1]}\n徒歩**${src.access_short.match(/(\S+?駅)徒歩(\d+)分/)[2]}**分` : null,
      ].filter(Boolean);
      c._badge_note = src.rating_note;
    }
    if (s.type === 'reasons' || s.type === 'service' || s.type === 'problem') {
      c._source = { features: src.features, kodawari: src.kodawari, kodawari_steps: src.kodawari_steps, conditions: src.conditions };
      if (shots.length && s.type !== 'problem') c._photos = of('feature', 'kodawari', 'style');
    }
    if (s.type === 'offer' && firstTimer) {
      c.main = `${cleanName(firstTimer.name)}\n**${firstTimer.price}**`;
      c.limit = [firstTimer.target === '新規' ? 'はじめての方限定' : '', firstTimer.day && firstTimer.day !== '指定なし' ? firstTimer.day : ''].filter(Boolean).join('・');
      c._source = firstTimer;
    }
    if (s.type === 'price') {
      c.plans = src.coupons.slice(0, 6).map((x) => ({
        name: cleanName(x.name), price: yen(x.price), unit: '円',
        includes: x.menus, note: [x.target === '全員' ? '' : `${x.target}の方`, x.day && x.day !== '指定なし' ? x.day : '', x.other].filter(Boolean).join('／'),
      }));
      c._all_coupons = src.coupons.map((x) => `${x.target}｜${cleanName(x.name)}｜${x.price}｜${x.day}${x.other ? '｜' + x.other : ''}`);
      c._menu = src.menu.map((x) => `${x.name}｜${x.price}`);
      c.note = `※価格は${src.fetched_at}時点。クーポンの内容と条件は変わることがあります。最新は予約ページでご確認ください`;
    }
    if (s.type === 'numbers' && src.rating) {
      c.items = [
        { value: src.rating.count.toLocaleString('ja-JP'), unit: '件', label: '口コミの件数' },
        { value: String(src.rating.value), unit: '点', label: '口コミの平均（5点満点）' },
        { value: (src.staff.match(/スタイリスト(\d+)/) || [])[1] || '【数】', unit: '人', label: 'スタイリスト' },
      ];
      c.note = `※口コミはホットペッパービューティー掲載分。平均は直近1年間の集計（${src.fetched_at}時点）`;
    }
    if (s.type === 'staff') {
      c.items = listedStylists(src).slice(0, 6).map((p) => ({ name: p.name, role: [p.role && !/予約|受付/.test(p.role) ? p.role : 'スタイリスト', `歴${p.years}`].join('／'), body: '', photo: face[p.name] || '', _source: p.comment }));
      c._all = src.stylists.map((p) => `${p.name}｜${p.role}｜歴${p.years}｜${p.comment}`);
    }
    if (s.type === 'access') {
      c.rows = [
        ['店名', src.name], ['所在地', src.address], ['アクセス', src.access_short], ['営業時間', src.hours], ['定休日', src.holiday],
        ['席数', src.seats], ['駐車場', src.parking], ['お支払い', src.payment],
      ].filter(([, v]) => v).map(([label, value]) => ({ label, value }));
      c._guide = src.access_guide;
      if (shots.length) c._photos = of('salon', 'atmosphere');
    }
  }
  return frame;
}
