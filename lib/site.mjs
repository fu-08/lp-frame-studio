// 美容室の公式サイト（トップ＋メニュー＋スタイル＋スタッフ＋店舗の5ページ）。
//   siteFromSalon  source.json と photos.json → site.json の下書き（事実は埋め、コピーは【】で空けておく）
//   validateSite   抜け漏れと、予約サイト由来の言葉づかいのチェック
//   renderSite     site.json → HTML 5枚＋CSS。配色と書体は data/salon-sites.json の themes から
// 作りの根拠は references/salon-site-design.md。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './core.mjs';
import { jpLine } from './jp.mjs';
import { cleanName, cleanLabel, listedStylists, shortName } from './hpb.mjs';

let cache;
export const salonData = () => (cache ||= JSON.parse(readFileSync(join(ROOT, 'data', 'salon-sites.json'), 'utf8')));
export const getTheme = (id) => salonData().themes.find((t) => t.id === id) || salonData().themes[0];

const PAGES = [
  { id: 'concept', file: 'index.html#concept', en: 'Concept', ja: 'コンセプト' },
  { id: 'menu', file: 'menu.html', en: 'Menu', ja: 'メニュー・料金' },
  { id: 'style', file: 'style.html', en: 'Style', ja: 'ヘアスタイル' },
  { id: 'staff', file: 'staff.html', en: 'Staff', ja: 'スタッフ' },
  { id: 'salon', file: 'salon.html', en: 'Salon', ja: '店舗・アクセス' },
];

const GROUPS = [
  { id: 'straight', en: 'Straight', ja: '縮毛矯正', test: (t) => /縮毛矯正|ストレート/.test(t) },
  { id: 'perm', en: 'Perm', ja: 'パーマ', test: (t) => /パーマ/.test(t) },
  { id: 'cut-color', en: 'Cut + Color', ja: 'カット＋カラー', test: (t) => /カット/.test(t) && /カラー/.test(t) },
  { id: 'color', en: 'Color', ja: 'カラー', test: (t) => /カラー/.test(t) },
  { id: 'treatment', en: 'Treatment', ja: 'トリートメント', test: (t) => /トリートメント|髪質改善/.test(t) },
  { id: 'cut', en: 'Cut', ja: 'カット', test: (t) => /カット/.test(t) },
  { id: 'other', en: 'Other', ja: 'そのほか', test: () => true },
];
const GROUP_ORDER = ['cut', 'cut-color', 'color', 'perm', 'straight', 'treatment', 'other'];

/** source.json（と photos.json）から site.json の下書きを起こす */
export function siteFromSalon(src, manifest, { theme = 'natural' } = {}) {
  const short = shortName(src);
  const shots = manifest?.photos || [];
  const K = (...kinds) => shots.filter((p) => kinds.includes(p.kind));
  const st = src.access_short.match(/(\S+?駅)\s*徒歩(\d+)分/);
  const near = st ? `${st[1]} 徒歩${st[2]}分` : '';
  const en = ((short.match(/[A-Za-z][A-Za-z0-9 &'.-]*/) || [])[0] || short).trim();
  const branch = short.replace(en, '').trim();
  const face = Object.fromEntries(K('stylist').map((p) => [p.name, p.file]));
  const item = (c) => ({
    name: cleanName(c.name), price: c.price, includes: c.menus,
    note: [c.day && c.day !== '指定なし' ? c.day : '', c.other].filter(Boolean).join('／'), _source: c.name,
  });
  const first = src.coupons.filter((c) => /新規/.test(c.target));
  const rest = src.coupons.filter((c) => !/新規/.test(c.target));
  const buckets = Object.fromEntries(GROUPS.map((g) => [g.id, []]));
  for (const c of rest) buckets[GROUPS.find((g) => g.test(`${c.menus.join(' ')} ${c.name}`)).id].push(item(c));
  const groups = [
    first.length ? { id: 'first', en: 'First Visit', ja: 'はじめての方', note: '【はじめての方向けの条件を1行で】', items: first.map(item) } : null,
    ...GROUP_ORDER.map((id) => ({ id, en: GROUPS.find((g) => g.id === id).en, ja: GROUPS.find((g) => g.id === id).ja, note: '', items: buckets[id] })).filter((g) => g.items.length),
    src.menu.length ? { id: 'base', en: 'Regular Menu', ja: '通常メニュー', note: '', items: src.menu.map((x) => ({ name: cleanLabel(x.name), price: x.price, includes: [], note: x.note })) } : null,
  ].filter(Boolean);
  const people = listedStylists(src);
  const material = { catch: src.catch, lead: src.lead, message: src.message, features: src.features, kodawari: src.kodawari, kodawari_steps: src.kodawari_steps, atmosphere: src.atmosphere, conditions: src.conditions };

  return {
    $schema: 'salon-site/1',
    meta: {
      project: short, name_en: en, name_sub: branch, industry: 'hair-salon',
      source: { type: 'hotpepper-beauty', url: src.url, fetched_at: src.fetched_at },
      theme, palette: {},
      title: `${short}｜${near ? near + 'の' : ''}美容室`,
      description: '【検索結果に出る説明文。「地名・駅の美容室＋店名（読み）。得意なこと」の形で80〜100字】',
      keep_words: [...new Set([short, en, branch])].filter((w) => w && w.length >= 2 && w.length <= 16),
      reserve: { label: 'Reserve', ja: 'ご予約', web: 'WEB予約', href: src.reserve_url, note: 'ホットペッパービューティーの予約ページへ移動します' },
      tel: '', line: '', instagram: '',
      proof: src.rating ? `口コミ ${src.rating.count.toLocaleString('ja-JP')}件・平均 ${src.rating.value}（ホットペッパービューティー掲載分。平均は直近1年間、${src.fetched_at}時点）` : '',
      address: src.address, access: src.access_short.split(/[、,]/).filter((x) => /駅/.test(x)).join('／'), hours: src.hours.split(/[（(＊※]/)[0].trim(), holiday: src.holiday.split(/[※＊]/)[0].trim(),
      geo: src.geo,
      photos: shots.length ? { manifest: 'photos.json', sheet: 'photos.html', note: '下書きは写真を順番に当てはめただけ。photos.html を目で見て選び直す' } : null,
      _source: material,
    },
    home: {
      hero: {
        layout: 'inset', photos: K('salon').slice(0, 3).map((p) => p.file),
        tagline_en: '【英語の短いタグライン。5〜9語。改行は \\n】', catch: '【日本語のひとこと。12〜24字】', sub: near ? `${near}の美容室` : '【地名】の美容室',
      },
      concept: {
        heading: '【コンセプトの見出し。1〜2行】', body: '【コンセプト。3〜6文。「何に合わせて、何を提案するか」を1つ具体的に】',
        photo: (K('atmosphere')[0] || K('salon')[3] || {}).file || '', photo_sub: (K('kodawari')[0] || K('salon')[4] || {}).file || '',
      },
      features: {
        heading: '【3つのこだわりをまとめる一言】',
        items: src.features.slice(0, 3).map((f, i) => ({ title: `【${f.theme} を自分の言葉で】`, body: '【2〜3文】', photo: (K('feature')[i] || {}).file || '', _source: f })),
      },
      menu: {
        lead: '【メニューの考え方を2文で】', first: first[0] ? { name: cleanName(first[0].name), price: first[0].price, note: first[0].day && first[0].day !== '指定なし' ? first[0].day : '' } : null,
        items: groups.filter((g) => !['first', 'base'].includes(g.id)).slice(0, 5).map((g) => ({ name: g.items[0].name, price: g.items[0].price })),
        note: `※${src.fetched_at}時点の料金です。内容と条件は変わることがあります`,
      },
      style: { lead: '【スタイルの傾向を1〜2文で】', count: 6 },
      staff: { lead: '【スタッフ全体の紹介を1〜2文で】', count: 4 },
      salon: { heading: '【店内のひとこと】', body: '【空間の紹介。席数・雰囲気・過ごし方を2〜3文】', photos: K('salon').slice(3, 6).map((p) => p.file) },
      news: { items: [] },
      reserve: { heading: 'ご予約・空席の確認', body: '【予約の案内を1〜2文。当日予約の可否、受付時間】' },
    },
    menu: {
      lead: '【料金の見方を1〜2文で。クーポンが何度でも使える などの事実】', groups,
      notes: [`${src.fetched_at}時点の料金です。内容と条件は変わることがあります。最新は予約ページでご確認ください`],
      _check: '全部は載せない。種類ごとに代表を2〜5個に絞り、名前から記号と売り文句を外す',
    },
    styles: {
      lead: '【どんなスタイルが多いかを1〜2文で】',
      items: K('style').map((p) => ({ photo: p.file, name: p.caption })),
      note: src.style_total > K('style').length ? `掲載ページには${src.style_total}件のスタイルがあります。ここにはその一部を載せています` : '',
    },
    staff: {
      lead: '【スタッフ全体の紹介を1〜2文で】',
      items: people.map((p) => ({ photo: face[p.name] || '', name: p.name, kana: p.kana, role: p.role && !/予約|受付/.test(p.role) ? p.role : 'スタイリスト', years: p.years, body: '', _source: p.comment })),
      _check: 'この店に実際に立つ人だけを残す（他店舗の人、短期の応援は外す）。本人の了承を取る',
    },
    salon: {
      lead: '【空間の紹介を2〜3文で】',
      photos: K('salon', 'atmosphere').map((p) => ({ photo: p.file, caption: '' })),
      rows: [
        ['店名', src.name], ['所在地', src.address], ['アクセス', src.access_short], ['営業時間', src.hours], ['定休日', src.holiday],
        ['席数', src.seats], ['駐車場', src.parking], ['お支払い', src.payment],
      ].filter(([, v]) => v).map(([label, value]) => ({ label, value })),
      guide: src.access_guide, map: src.geo ? { lat: src.geo.lat, lng: src.geo.lng, embed: true } : null,
    },
    images: [],
    _images_hint: '生成してよいのは、店を特定しないイメージ写真だけ（道具・薬剤の静物、光や布の質感）。{ slot, file: "assets/img/….png", aspect, size, prompt, avoid } を書き、ページ側の photo にその file を指定する。店内・スタイル・スタッフには使わない',
  };
}

const allText = (v, out = []) => {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allText(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!k.startsWith('_')) allText(x, out);
  return out;
};
const photoRefs = (site) => {
  const refs = [];
  const walk = (v, k) => {
    if (typeof v === 'string') { if ((k === 'photo' || k === 'photo_sub' || k === 'photos' || k === 'file') && /^assets\//.test(v)) refs.push(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) if (!kk.startsWith('_')) walk(x, kk);
  };
  for (const part of ['home', 'styles', 'staff', 'salon']) walk(site[part], part);
  return [...new Set(refs)];
};

/** サイトの抜け漏れチェック。exists(file) は、その写真ファイルがあるかを返す関数 */
export function validateSite(site, { exists = () => true, photos = [] } = {}) {
  const errors = [], warnings = [];
  if (!site || !site.home) return { ok: false, errors: ['home がありません'], warnings };
  const m = site.meta || {};
  if (!m.reserve?.href && !m.tel) errors.push('予約の行き先がありません（meta.reserve.href か meta.tel）');
  if (!(site.home.hero?.photos || []).length) errors.push('第一画面の写真がありません（home.hero.photos）');
  const texts = allText({ ...site, images: undefined, meta: { ...m, source: undefined, reserve: undefined } });
  const todo = texts.join('\n').match(/【[^】]*】/g) || [];
  if (todo.length) warnings.push(`未記入の【】が ${todo.length} 箇所あります（例: ${[...new Set(todo)].slice(0, 3).join(' ')}）`);
  const copy = allText([site.home, site.menu?.lead, site.styles?.lead, site.staff, site.salon?.lead]).join('\n').replace(/【[^】]*】/g, '');
  const sym = copy.match(/[★☆♪◎]|!!|！！/g) || [];
  if (sym.length) warnings.push(`記号（★◎♪ など）が ${sym.length} 箇所あります。自社サイトでは外して、文で言い切る`);
  if (/No\.?\s?1|ナンバーワン|日本一|地域一|最安|絶対|必ず|100%/.test(copy)) warnings.push('最上級・断定の表現があります。根拠を書けないものは外す');
  if (/有名店出身|全国でも少数|口コミで話題/.test(copy)) warnings.push('確かめにくい売り文句（有名店出身・全国でも少数 など）があります');
  const tag = String(site.home.hero?.tagline_en || '').replace(/【[^】]*】/g, '');
  if (tag && tag.split(/\s+/).filter(Boolean).length > 10) warnings.push('英語のタグラインが10語を超えています。5〜9語が目安');
  const desc = String(m.description || '').replace(/【[^】]*】/g, '');
  if (desc && (desc.length < 50 || desc.length > 130)) warnings.push(`説明文が${desc.length}字です。80〜100字が目安`);
  const body = String(site.home.concept?.body || '').replace(/【[^】]*】/g, '');
  if (body.length > 320) warnings.push(`コンセプト文が${body.length}字です。3〜6文・300字以内が目安`);
  const menuCount = (site.menu?.groups || []).reduce((n, g) => n + (g.items || []).length, 0);
  if (menuCount > 28) warnings.push(`メニューが${menuCount}件あります。種類ごとに代表だけ残し、残りは予約ページに任せる`);
  for (const g of site.menu?.groups || []) for (const it of g.items || []) if (/[★☆♪◎【】]/.test(it.name || '')) { warnings.push(`メニュー名に記号が残っています: ${it.name}`); break; }
  const refs = photoRefs(site);
  for (const f of refs) if (!exists(f)) errors.push(`写真ファイルがありません: ${f}`);
  const byFile = Object.fromEntries(photos.map((p) => [p.file, p]));
  for (const f of refs) if (byFile[f]?.kind === 'header') warnings.push(`ヘッダー画像を使っています（文字入りのことが多い）: ${f}`);
  const gen = new Set((site.images || []).map((i) => i.file));
  const real = allText([site.styles?.items, site.staff?.items, site.salon?.photos, site.home.hero?.photos]).filter((x) => gen.has(x));
  if (real.length) errors.push(`生成画像を、店内・スタイル・スタッフの写真として使っています: ${real.join(', ')}`);
  if ((site.staff?.items || []).some((p) => !p.photo)) warnings.push('写真のないスタッフがいます（頭文字の表示になります）');
  for (const im of site.images || []) if (!im.prompt || im.prompt.length < 30) errors.push(`画像プロンプトが短すぎます: ${im.slot}`);
  return { ok: errors.length === 0, errors, warnings, photos: refs.length, pages: 5, menu_items: menuCount };
}

// ---------- 描画 ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const has = (v) => (Array.isArray(v) ? v.some(has) : v && typeof v === 'object' ? Object.entries(v).some(([k, x]) => !k.startsWith('_') && has(x)) : !!String(v ?? '').trim());
const list = (a) => (Array.isArray(a) ? a.filter(has) : []);
const WEIGHTS = { 'Cormorant Garamond': '400;500;600', 'EB Garamond': '400;500;600', 'Playfair Display': '400;500;600', Inter: '400;500;600', 'Roboto Condensed': '400;500;700', 'Tenor Sans': '400', 'Zen Old Mincho': '400;500;700', 'Noto Serif JP': '400;500;700', 'Noto Sans JP': '400;500;700', 'Zen Kaku Gothic New': '400;500;700' };
const SERIF = /Garamond|Playfair|Mincho|Serif/;

export function renderSite(site, { sizes = {} } = {}) {
  const m = site.meta || {};
  const th = getTheme(m.theme);
  const p = { ...th.palette, ...(m.palette || {}) };
  const f = { ...th.fonts, ...(m.fonts || {}) };
  const KEEP = [m.project, ...(m.keep_words || [])].filter((w) => w && String(w).length <= 16);
  const todo = (s) => esc(s).replace(/【[^】]*】/g, (x) => `<mark class="todo">${x}</mark>`);
  const J = (s) => String(s ?? '').split('\n').map((l) => jpLine(l, { esc, inl: esc, plain: (x) => x }, KEEP)).join('<br>');
  const E = (s) => todo(s).replace(/\n/g, '<br>');
  const paras = (s) => String(s ?? '').split(/\n\s*\n/).filter((x) => x.trim()).map((x) => `<p>${J(x.trim())}</p>`).join('');
  const used = new Set();
  // pos = 写真のどこを見せるか（left / right / top / "50% 20%" など）。2枚並びの写真の片方だけを見せるときにも使う
  const img = (file, alt, cls = '', eager = false, pos = '') => {
    if (!file) return `<div class="ph0 ${cls}" aria-hidden="true"></div>`;
    used.add(file);
    const s = sizes[file];
    const op = /^[a-z0-9%. ]{1,24}$/i.test(String(pos || '')) ? ` style="object-position:${pos}"` : '';
    return `<img class="${cls}" src="${esc(file)}"${s && s.w ? ` width="${s.w}" height="${s.h}"` : ''} alt="${esc(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async"${op}>`;
  };
  const r = m.reserve || {};
  const name = m.name_en || m.project || '';
  const yen = (s) => esc(String(s || '').replace(/￥/g, '¥'));

  const fontsHref = 'https://fonts.googleapis.com/css2?' + [...new Set([f.en, f.ja_head, f.ja_body])].map((n) => `family=${n.replace(/ /g, '+')}:wght@${WEIGHTS[n] || '400;700'}`).join('&') + '&display=swap';
  const stack = (n) => `"${n}",${SERIF.test(n) ? '"Yu Mincho","Hiragino Mincho ProN",serif' : '"Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif'}`;

  const css = `:root{--base:${p.base};--panel:${p.panel};--text:${p.text};--sub:${p.sub};--line:${p.line};--accent:${p.accent};--btn:${p.button};--btn-t:${p.button_text};--foot:${p.footer};--foot-t:${p.footer_text};--r:${th.radius || 0}px;--en:${stack(f.en)};--jh:${stack(f.ja_head)};--jb:${stack(f.ja_body)};--en-w:${th.en_weight || 500};--en-ls:${th.en_tracking || '.08em'};--h-w:${th.head_weight || 500};--en-tt:${th.en_case === 'upper' ? 'uppercase' : 'none'}}
*{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--base);color:var(--text);font-family:var(--jb);font-size:15px;line-height:2.1;letter-spacing:.04em;word-break:keep-all;overflow-wrap:anywhere;line-break:strict;-webkit-font-smoothing:antialiased}
img{display:block;max-width:100%;height:auto}a{color:inherit}h1,h2,h3,p,ul,ol,dl,dd,dt,figure{margin:0}ul,ol{padding:0;list-style:none}h1,h2,h3{font-weight:var(--h-w)}
.st,.cl{display:inline-block;max-width:100%;vertical-align:top}.cl{text-wrap:balance}.nb{white-space:nowrap}h2,h3,.lead{text-wrap:balance}
mark.todo{background:#FFF3B0;color:#7a5b00;border-radius:3px;padding:0 2px;font-style:normal}
.w{max-width:1160px;margin:0 auto;padding:0 40px}.nw{max-width:920px}
.ph0{background:var(--panel)}
.hd{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:34px;height:78px;padding:0 40px;background:color-mix(in srgb,var(--base) 92%,transparent);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-bottom:1px solid color-mix(in srgb,var(--line) 60%,transparent)}
.logo{font-family:var(--en);font-weight:var(--en-w);font-size:27px;letter-spacing:.16em;text-decoration:none;line-height:1;margin-right:auto;display:flex;align-items:baseline;gap:12px;white-space:nowrap}
.logo small{font-family:var(--jb);font-size:11px;letter-spacing:.14em;color:var(--sub)}
.nv ul{display:flex;gap:30px}.nv a{display:block;text-decoration:none;text-align:center;line-height:1.3}
.nv b{display:block;font-family:var(--en);font-weight:var(--en-w);font-size:15px;letter-spacing:var(--en-ls);text-transform:var(--en-tt)}
.nv small{display:block;font-size:10px;color:var(--sub);letter-spacing:.08em;margin-top:2px}
.nv a:hover b{color:var(--accent)}.nv-x{display:none}
.rsv{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;background:var(--btn);color:var(--btn-t);text-decoration:none;padding:9px 28px 8px;border-radius:var(--r);line-height:1.25;transition:opacity .2s}
.rsv b{font-family:var(--en);font-weight:var(--en-w);font-size:15px;letter-spacing:.16em;text-transform:uppercase}.rsv small{font-size:10px;letter-spacing:.14em;opacity:.8}.rsv:hover{opacity:.82}
.nv-t{position:absolute;opacity:0;pointer-events:none}.burger{display:none}
.hero{position:relative;padding:28px 0 96px}
.hero-g{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);align-items:center;max-width:1360px;margin:0 auto;padding-left:40px}
.hero-ph{position:relative;aspect-ratio:7/6;max-height:78vh;overflow:hidden;border-radius:var(--r) 0 0 var(--r);background:var(--panel);grid-column:2;grid-row:1;width:100%}
.hero-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero-tx{grid-column:1;grid-row:1;position:relative;z-index:2;margin-right:-72px;padding:36px 0}
.hero-en{font-family:var(--en);font-weight:var(--en-w);font-size:clamp(34px,4.5vw,66px);line-height:1.22;letter-spacing:.02em}
.hero-ja{font-family:var(--jh);font-size:clamp(17px,1.6vw,21px);line-height:2;margin-top:30px;letter-spacing:.1em}
.hero-sub{display:flex;align-items:center;gap:14px;font-size:12px;color:var(--sub);letter-spacing:.18em;margin-top:26px}.hero-sub::before{content:"";width:36px;height:1px;background:var(--sub)}
.hero.portrait .hero-g{grid-template-columns:minmax(0,1fr) auto;padding-right:max(40px,6vw);gap:0}.hero.portrait .hero-ph{height:min(80vh,780px);aspect-ratio:4/5;width:auto;max-height:none;border-radius:var(--r)}.hero.portrait::before{content:"";position:absolute;z-index:-1;top:0;right:0;width:36%;bottom:170px;background:var(--panel)}.hero.portrait .hero-ph img{object-position:50% 18%}
.hero.full{padding:0}.hero.full .hero-g{display:block;max-width:none;padding:0;position:relative}.hero.full .hero-ph{aspect-ratio:auto;height:min(82vh,760px);max-height:none;border-radius:0}.hero.full .hero-ph::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.08),rgba(0,0,0,.42))}
.hero.full .hero-tx{position:absolute;left:0;right:0;bottom:64px;margin:0;padding:0 56px;color:#fff}.hero.full .hero-sub{color:#fff}.hero.full .hero-sub::before{background:#fff}
.sec{padding:120px 0}.sec.pn{background:var(--panel)}
.sh{margin-bottom:44px}.sh-en{font-family:var(--en);font-weight:var(--en-w);font-size:clamp(36px,4.4vw,58px);line-height:1.1;letter-spacing:var(--en-ls);text-transform:var(--en-tt)}
.sh-ja{display:flex;align-items:center;gap:14px;font-family:var(--jb);font-size:12px;font-weight:400;color:var(--sub);letter-spacing:.22em;margin-top:12px}.sh-ja::before{content:"";width:30px;height:1px;background:var(--sub)}
.sh.c{text-align:center}.sh.c .sh-ja{justify-content:center}.sh.c .sh-ja::after{content:"";width:30px;height:1px;background:var(--sub)}
.h3{font-family:var(--jh);font-size:clamp(20px,2.2vw,27px);line-height:1.9;letter-spacing:.1em;margin-bottom:26px}
.tx p+p{margin-top:1.4em}.lead{color:var(--text)}
.more{display:inline-flex;align-items:center;gap:16px;margin-top:40px;font-family:var(--en);font-weight:var(--en-w);font-size:15px;letter-spacing:.18em;text-transform:uppercase;text-decoration:none;padding-bottom:6px;border-bottom:1px solid var(--text)}
.more::after{content:"";width:34px;height:1px;background:currentColor;transition:width .25s}.more:hover::after{width:52px}.more small{font-family:var(--jb);font-size:11px;letter-spacing:.1em;color:var(--sub);text-transform:none}
.cg{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:84px;align-items:center}
.c-ph{position:relative;padding:0 0 72px 72px}.c-ph::before{content:"";position:absolute;z-index:0;top:56px;right:-40px;bottom:0;left:180px;background:var(--panel)}
.c-ph1{position:relative;width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:var(--r)}.c-ph2{position:absolute;left:0;bottom:0;width:46%;aspect-ratio:1/1;object-fit:cover;border:10px solid var(--base);border-radius:var(--r)}
.fl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:48px 44px}.fl li:nth-child(2){margin-top:56px}.fl li:nth-child(3){margin-top:112px}
.fl img,.fl .ph0{width:100%;aspect-ratio:var(--fa,4/5);object-fit:cover;border-radius:var(--r)}
.no{display:flex;align-items:center;gap:12px;font-family:var(--en);font-weight:var(--en-w);font-size:15px;letter-spacing:.2em;color:var(--accent);margin:24px 0 10px}.no::after{content:"";width:28px;height:1px;background:var(--accent)}
.fl h3{font-family:var(--jh);font-size:19px;line-height:1.8;letter-spacing:.08em;margin-bottom:10px}.fl p{font-size:14px}
.f-head{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:84px;align-items:end;margin-bottom:64px}.f-head .sh{margin:0}.f-head .h3{margin:0}
.mg{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,7fr);gap:84px;align-items:start}
.first{display:grid;grid-template-columns:1fr auto;gap:6px 24px;align-items:end;background:var(--base);padding:30px 34px;border-radius:var(--r);margin-bottom:22px}
.first-l{grid-column:1/-1;font-family:var(--en);font-weight:var(--en-w);font-size:14px;letter-spacing:.2em;text-transform:uppercase;color:var(--accent)}.first-l small{font-family:var(--jb);font-size:11px;letter-spacing:.12em;margin-left:12px;color:var(--sub);text-transform:none}
.first-n{font-family:var(--jh);font-size:18px;line-height:1.8}.first-p,.pr{font-family:var(--en);font-weight:var(--en-w);font-size:27px;letter-spacing:.04em;line-height:1.3;white-space:nowrap}.first-c{grid-column:1/-1;font-size:12px;color:var(--sub)}
.pl>div{display:flex;align-items:baseline;gap:16px;padding:20px 2px;border-bottom:1px solid var(--line)}.pl dt{max-width:72%}.pl i{flex:1;min-width:20px;border-bottom:1px dotted var(--sub);transform:translateY(-5px)}.pl .pr{font-size:22px}
.note{font-size:12px;color:var(--sub);margin-top:18px;line-height:1.9}
.sg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:36px 28px}.sg.four{grid-template-columns:repeat(4,minmax(0,1fr));gap:40px 24px}
.sg img,.sg .ph0{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:var(--r)}.sg figcaption{font-size:12.5px;line-height:1.7;margin-top:12px;color:var(--sub)}
.s-head{display:flex;justify-content:space-between;align-items:flex-end;gap:40px;margin-bottom:48px}.s-head .sh{margin:0}.s-head .lead{max-width:30em;font-size:14px}
.stf{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:40px 28px}.stf.three{grid-template-columns:repeat(3,minmax(0,1fr));gap:64px 44px}
.stf img,.stf .ph0{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:var(--r)}.stf .ini{display:flex;align-items:center;justify-content:center;font-family:var(--en);font-size:56px;color:var(--accent)}
.s-en{font-family:var(--en);font-weight:var(--en-w);font-size:21px;letter-spacing:.06em;line-height:1.4;margin-top:16px}.s-ro{font-size:12px;color:var(--sub);line-height:1.7;margin-top:2px}.s-bd{font-size:14px;margin-top:12px}
.sl{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:72px;align-items:center}
.mos{display:grid;grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr;gap:14px;aspect-ratio:3/2}.mos img,.mos .ph0{width:100%;height:100%;object-fit:cover;border-radius:var(--r)}.mos>:first-child{grid-row:1/3}.mos.one{display:block}.mos.one img{aspect-ratio:3/2}
.inf{margin-top:28px;border-top:1px solid var(--line)}.inf>div{display:grid;grid-template-columns:7.5em 1fr;gap:12px;padding:15px 2px;border-bottom:1px solid var(--line);font-size:14px;line-height:1.9}.inf dt{color:var(--sub);font-size:12px;letter-spacing:.14em;padding-top:2px}
.nws{border-top:1px solid var(--line)}.nws li{display:grid;grid-template-columns:8em 1fr;gap:16px;padding:20px 2px;border-bottom:1px solid var(--line);font-size:14px}.nws time{font-family:var(--en);letter-spacing:.1em;color:var(--sub)}
.rb{text-align:center;padding:84px 40px;border:1px solid var(--line);background:var(--base);border-radius:var(--r)}.sec.pn .rb{border:0}
.rb-h{font-family:var(--jh);font-size:clamp(19px,2vw,24px);letter-spacing:.1em;line-height:1.9}.rb-t{max-width:34em;margin:14px auto 0;font-size:14px}
.btns{display:flex;justify-content:center;flex-wrap:wrap;gap:16px;margin-top:38px}
.btn{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;min-width:270px;padding:17px 34px 15px;background:var(--btn);color:var(--btn-t);border:1px solid var(--btn);text-decoration:none;border-radius:var(--r);line-height:1.4;transition:opacity .2s}
.btn b{font-family:var(--en);font-weight:var(--en-w);font-size:18px;letter-spacing:.18em;text-transform:uppercase}.btn small{font-size:11px;letter-spacing:.14em;opacity:.85}.btn.ol{background:transparent;color:var(--text)}.btn:hover{opacity:.8}
.rb-n{font-size:11.5px;color:var(--sub);margin-top:18px;line-height:1.9}
.pt{padding:84px 0 60px;border-bottom:1px solid var(--line)}.pt-en{font-family:var(--en);font-weight:var(--en-w);font-size:clamp(46px,6.4vw,92px);line-height:1.05;letter-spacing:var(--en-ls);text-transform:var(--en-tt)}
.pt-ja{display:flex;align-items:center;gap:14px;font-size:13px;font-weight:400;color:var(--sub);letter-spacing:.24em;margin-top:16px}.pt-ja::before{content:"";width:36px;height:1px;background:var(--sub)}.pt-l{max-width:36em;margin-top:34px}
.mgp{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,8fr);gap:64px;padding:64px 0;border-bottom:1px solid var(--line)}.mgp:first-child{padding-top:8px}
.mg-h{position:sticky;top:110px;align-self:start}.mg-en{font-family:var(--en);font-weight:var(--en-w);font-size:30px;letter-spacing:var(--en-ls);line-height:1.2;text-transform:var(--en-tt)}.mg-ja{font-family:var(--jb);font-size:12px;font-weight:400;color:var(--sub);letter-spacing:.2em;margin-top:8px}.mg-n{font-size:12.5px;color:var(--sub);margin-top:16px;line-height:1.9}
.ml li{display:grid;grid-template-columns:1fr auto;gap:8px 28px;align-items:baseline;padding:22px 2px;border-bottom:1px solid var(--line)}.ml li:first-child{border-top:1px solid var(--line)}
.ml h3{font-family:var(--jb);font-size:15.5px;font-weight:500;line-height:1.8}.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.tags span{font-size:11px;line-height:1;padding:6px 10px;border:1px solid var(--line);border-radius:999px;color:var(--sub);letter-spacing:.06em}
.ml-c{font-size:12px;color:var(--sub);margin-top:8px;line-height:1.8}
.gal{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.gal figure:first-child{grid-column:1/3;grid-row:1/3}.gal img{width:100%;height:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--r)}.gal figcaption{font-size:12px;color:var(--sub);margin-top:8px}
.ac{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:64px;align-items:start;margin-top:8px}.map{display:block;width:100%;aspect-ratio:4/3;border:0;background:var(--panel);border-radius:var(--r);filter:grayscale(.35)}.guide{font-size:13.5px;margin-top:22px}
.ft{background:var(--foot);color:var(--foot-t);padding:84px 0 34px;font-size:13px}.ft .logo{color:#fff;font-size:30px;margin:0 0 22px}.ft .logo small{color:var(--foot-t)}
.fg{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:64px}.ft-a{line-height:2.1}.ft nav ul{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px 20px}
.ft nav a{text-decoration:none;display:block;line-height:1.4}.ft nav b{display:block;font-family:var(--en);font-weight:var(--en-w);font-size:17px;letter-spacing:var(--en-ls);color:#fff;text-transform:var(--en-tt)}.ft nav small{font-size:10.5px;letter-spacing:.1em;opacity:.75}
.cp{text-align:center;font-family:var(--en);font-size:12px;letter-spacing:.14em;margin-top:64px;padding-top:26px;border-top:1px solid color-mix(in srgb,var(--foot-t) 24%,transparent);opacity:.8}
.bar{display:none}
.js .rv{opacity:0;transform:translateY(20px);transition:opacity 1s ease,transform 1s ease}.js .rv.in{opacity:1;transform:none}
@media(prefers-reduced-motion:reduce){.js .rv{opacity:1;transform:none;transition:none}.hero-ph img{animation:none!important}}
@media print{.js .rv{opacity:1!important;transform:none!important}}
@media(max-width:900px){
body{font-size:14.5px;line-height:2;padding-bottom:64px}.w{padding:0 22px}
.hd{height:60px;padding:0 16px 0 20px;gap:10px}.logo{font-size:22px;gap:8px}.logo small{font-size:10px}
.rsv{padding:7px 14px 6px;order:2}.rsv b{font-size:12px}.rsv small{display:none}
.burger{display:flex;flex-direction:column;justify-content:center;gap:7px;width:44px;height:44px;padding:0 9px;cursor:pointer;order:3}.burger span{display:block;height:1px;background:var(--text);transition:transform .25s}
.nv-t:checked+.burger span:first-child{transform:translateY(4px) rotate(24deg)}.nv-t:checked+.burger span:last-child{transform:translateY(-4px) rotate(-24deg)}.nv-t:focus-visible+.burger{outline:2px solid var(--accent)}
.nv{position:fixed;inset:60px 0 0;background:var(--base);padding:34px 28px 120px;overflow:auto;opacity:0;visibility:hidden;transform:translateY(-6px)}
.nv-t:checked~.nv{opacity:1;visibility:visible;transform:none;transition:opacity .25s,transform .25s}.nv ul{flex-direction:column;gap:0}.nv a{display:flex;align-items:baseline;gap:16px;text-align:left;padding:19px 2px;border-bottom:1px solid var(--line)}.nv b{font-size:26px}.nv small{font-size:12px;margin:0}.nv-x{display:block}
.hero{padding:0 0 64px}.hero-g{display:block;padding:0}.hero-ph{aspect-ratio:4/5;max-height:none;border-radius:0}.hero-tx{margin:0;padding:34px 24px 0}.hero-en{font-size:clamp(31px,9.2vw,44px)}.hero-ja{font-size:16px;margin-top:20px}.hero-sub{margin-top:20px;font-size:11px}
.hero.portrait .hero-g{display:block;padding:0}.hero.portrait .hero-ph{height:auto;width:100%;aspect-ratio:4/5;border-radius:0}.hero.portrait::before{display:none}
.hero.full .hero-ph{height:76vh}.hero.full .hero-tx{bottom:36px;padding:0 24px}
.sec{padding:78px 0}.sh{margin-bottom:30px}.h3{margin-bottom:18px}
.cg,.mg,.sl,.fg,.ac,.f-head{grid-template-columns:minmax(0,1fr);gap:38px}.f-head{margin-bottom:38px;gap:22px}.c-ph{order:-1;padding:0 0 44px 40px}.c-ph::before{left:110px;right:-22px;top:36px}.c-ph2{border-width:7px}
.fl{grid-template-columns:minmax(0,1fr);gap:46px}.fl li:nth-child(n){margin-top:0}.fl img,.fl .ph0{aspect-ratio:var(--fa,4/3)}
.first{padding:24px 22px}.first-p{font-size:24px}.pl dt{max-width:64%}.pl .pr{font-size:20px}
.sg,.sg.four{grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 14px}.s-head{display:block;margin-bottom:30px}.s-head .lead{margin-top:18px}
.stf,.stf.three{grid-template-columns:repeat(2,minmax(0,1fr));gap:34px 14px}.s-en{font-size:18px;margin-top:12px}
.sl .mos{order:-1}.inf>div{grid-template-columns:6.4em 1fr}.nws li{grid-template-columns:1fr;gap:2px}
.rb{padding:56px 22px}.rb .sh-en{font-size:clamp(22px,7.4vw,34px);letter-spacing:.12em;white-space:nowrap}.btn{min-width:0;width:100%}.more{margin-top:30px}
.pt{padding:52px 0 40px}.pt-l{margin-top:24px}
.mgp{grid-template-columns:minmax(0,1fr);gap:22px;padding:46px 0}.mg-h{position:static}.mg-en{font-size:26px}.ml li{grid-template-columns:minmax(0,1fr);gap:4px;padding:18px 2px}.ml .pr{font-size:22px;justify-self:end}
.gal{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.gal figure:first-child,.gal figure:last-child:nth-child(even){grid-column:1/3;grid-row:auto}
.ft{padding:60px 0 30px}.ft nav ul{grid-template-columns:repeat(2,minmax(0,1fr))}.cp{margin-top:44px}
.bar{position:fixed;left:0;right:0;bottom:0;z-index:25;display:flex;gap:1px;background:var(--base);box-shadow:0 -1px 0 var(--line)}.bar a{flex:1;display:flex;align-items:center;justify-content:center;gap:10px;height:58px;text-decoration:none;background:var(--btn);color:var(--btn-t)}.bar b{font-family:var(--en);font-weight:var(--en-w);font-size:15px;letter-spacing:.18em;text-transform:uppercase}.bar small{font-size:11px;letter-spacing:.12em;opacity:.85}.bar a.ol{background:var(--base);color:var(--text)}
}`;

  const navItems = PAGES.map((x) => `<li><a href="${x.file}"><b>${esc(x.en)}</b><small>${esc(x.ja)}</small></a></li>`).join('');
  const header = (cur) => `<header class="hd">
<a class="logo" href="index.html" aria-label="${esc(m.project || name)} トップへ">${esc(name)}${m.name_sub ? `<small>${esc(m.name_sub)}</small>` : ''}</a>
<input type="checkbox" id="nv" class="nv-t" aria-label="メニューを開く"><label for="nv" class="burger" aria-hidden="true"><span></span><span></span></label>
<nav class="nv" aria-label="サイト内メニュー"><ul>${navItems.replace(`href="${cur}"`, `href="${cur}" aria-current="page"`)}${m.instagram ? `<li class="nv-x"><a href="${esc(m.instagram)}" rel="noopener"><b>Instagram</b><small>インスタグラム</small></a></li>` : ''}</ul></nav>
${r.href ? `<a class="rsv" href="${esc(r.href)}" rel="noopener"><b>${esc(r.label || 'Reserve')}</b><small>${esc(r.ja || 'ご予約')}</small></a>` : ''}
</header>`;
  const btns = () => `<div class="btns">${r.href ? `<a class="btn" href="${esc(r.href)}" rel="noopener"><b>${esc(r.web_en || 'Web Reserve')}</b><small>${esc(r.web || 'WEB予約')}</small></a>` : ''}${m.tel ? `<a class="btn ol" href="tel:${esc(String(m.tel).replace(/[^\d+]/g, ''))}"><b>${esc(m.tel)}</b><small>お電話でのご予約</small></a>` : ''}${m.line ? `<a class="btn ol" href="${esc(m.line)}" rel="noopener"><b>LINE</b><small>LINEで予約・相談</small></a>` : ''}</div>`;
  const reserveBlock = (c = {}) => `<section class="sec pn" id="reserve"><div class="w nw"><div class="rb rv">
<header class="sh c"><p class="sh-en">Reservation</p><h2 class="sh-ja">ご予約</h2></header>
${has(c.heading) ? `<p class="rb-h">${J(c.heading)}</p>` : ''}${has(c.body) ? `<p class="rb-t">${J(c.body)}</p>` : ''}
${btns()}
${[r.note, m.proof].filter(has).map((x) => `<p class="rb-n">${J(x)}</p>`).join('')}
</div></div></section>`;
  const footer = () => `<footer class="ft"><div class="w fg">
<div><p class="logo">${esc(name)}${m.name_sub ? `<small>${esc(m.name_sub)}</small>` : ''}</p><p class="ft-a">${[m.address, m.access, m.hours ? `営業時間　${m.hours}` : '', m.holiday ? `定休日　${m.holiday}` : ''].filter(has).map(J).join('<br>')}</p></div>
<nav aria-label="フッターメニュー"><ul><li><a href="index.html"><b>Home</b><small>トップ</small></a></li>${navItems}${m.instagram ? `<li><a href="${esc(m.instagram)}" rel="noopener"><b>Instagram</b><small>インスタグラム</small></a></li>` : ''}</ul></nav>
</div><p class="cp">© ${esc(name)}</p></footer>
<div class="bar">${r.href ? `<a href="${esc(r.href)}" rel="noopener"><b>${esc(r.label || 'Reserve')}</b><small>${esc(r.web || 'WEB予約')}</small></a>` : ''}${m.tel ? `<a class="ol" href="tel:${esc(String(m.tel).replace(/[^\d+]/g, ''))}"><b>Tel</b><small>電話</small></a>` : ''}</div>
<script>(function(){var t=document.getElementById('nv');document.querySelectorAll('.nv a').forEach(function(a){a.addEventListener('click',function(){if(t)t.checked=false})});${m.motion === false ? '' : "var els=document.querySelectorAll('.rv');if(!('IntersectionObserver' in window))return;var d=document.documentElement,ok=false;d.classList.add('js');var io=new IntersectionObserver(function(es){ok=true;es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -6% 0px'});els.forEach(function(e){io.observe(e)});setTimeout(function(){if(!ok){io.disconnect();d.classList.remove('js')}},2500);"}})();</script>`;
  const sh = (en, ja, cls = '') => `<header class="sh ${cls}"><p class="sh-en">${esc(en)}</p><h2 class="sh-ja">${esc(ja)}</h2></header>`;
  const more = (href, ja) => `<a class="more" href="${href}">View More<small>${esc(ja)}</small></a>`;
  const ld = { '@context': 'https://schema.org', '@type': 'HairSalon', name: m.project, address: m.address, ...(m.geo ? { geo: { '@type': 'GeoCoordinates', latitude: m.geo.lat, longitude: m.geo.lng } } : {}), ...(m.tel ? { telephone: m.tel } : {}) };
  const page = (file, title, body, extraCss = '') => `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(String(m.description || '').replace(/\n/g, ''))}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(String(m.description || '').replace(/\n/g, ''))}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${fontsHref}" rel="stylesheet">
<link rel="stylesheet" href="assets/site.css">${extraCss ? `\n<style>${extraCss}</style>` : ''}
${file === 'index.html' ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head><body>
${header(file)}
<main>
${body}
</main>
${footer()}
</body></html>`;
  const pageTitle = (en, ja, lead) => `<section class="pt"><div class="w"><p class="pt-en">${esc(en)}</p><h1 class="pt-ja">${esc(ja)}</h1>${has(lead) ? `<div class="pt-l tx">${paras(lead)}</div>` : ''}</div></section>`;
  const sub = (x) => `${x}｜${m.project || name}`;

  // ---- トップ ----
  const h = site.home || {};
  const hero = h.hero || {};
  const hp = list(hero.photos).slice(0, 4);
  const n = hp.length;
  const fade = n > 1 ? `@keyframes hf{0%{opacity:0}${(8 / n).toFixed(1)}%{opacity:1}${(100 / n).toFixed(1)}%{opacity:1}${(100 / n + 8 / n).toFixed(1)}%{opacity:0}100%{opacity:0}}${hp.slice(1).map((_, i) => `.hero-ph img:nth-child(${i + 2}){opacity:0;animation:hf ${n * 6}s ${((i + 1) * 6) - 0.5}s infinite}`).join('')}` : '';
  const stylesAll = list(site.styles?.items);
  const staffAll = list(site.staff?.items);
  const person = (x) => `<li class="rv">${x.photo ? img(x.photo, `${x.name}`, '') : `<div class="ph0 ini" aria-hidden="true">${esc([...String(x.name || '')][0] || '')}</div>`}<p class="s-en">${esc(x.name)}</p><p class="s-ro">${[x.role, x.years ? `歴${x.years}` : ''].filter(has).map(esc).join('／')}</p>`;
  const sal = h.salon || {};
  const sp = list(sal.photos).slice(0, 3);
  const index = `<section class="hero${hero.layout === 'full' ? ' full' : hero.layout === 'portrait' ? ' portrait' : ''}"><div class="hero-g">
<div class="hero-ph">${hp.map((x, i) => img(x, i === 0 ? (hero.photo_alt || m.project || name) : '', '', i === 0)).join('')}</div>
<div class="hero-tx">${has(hero.tagline_en) ? `<p class="hero-en">${E(hero.tagline_en)}</p>` : ''}<h1 class="hero-ja">${J(hero.catch || m.project)}</h1>${has(hero.sub) ? `<p class="hero-sub">${J(hero.sub)}</p>` : ''}</div>
</div></section>
<section class="sec" id="concept"><div class="w cg">
<div class="rv">${sh('Concept', 'コンセプト')}${has(h.concept?.heading) ? `<h3 class="h3">${J(h.concept.heading)}</h3>` : ''}<div class="tx">${paras(h.concept?.body)}</div></div>
<div class="c-ph rv">${img(h.concept?.photo, `${m.project || name}の雰囲気`, 'c-ph1', false, h.concept?.photo_pos)}${h.concept?.photo_sub ? img(h.concept.photo_sub, '', 'c-ph2') : ''}</div>
</div></section>
${list(h.features?.items).length ? `<section class="sec" id="feature" style="padding-top:0"><div class="w">
<div class="f-head rv">${sh('Feature', 'こだわり')}${has(h.features.heading) ? `<h3 class="h3">${J(h.features.heading)}</h3>` : ''}</div>
<ol class="fl"${h.features.aspect ? ` style="--fa:${esc(h.features.aspect)}"` : ''}>${list(h.features.items).map((x, i) => `<li class="rv">${img(x.photo, x.photo_alt || '', '', false, x.photo_pos)}<p class="no">${String(i + 1).padStart(2, '0')}</p><h3>${J(x.title)}</h3><p>${J(x.body)}</p></li>`).join('')}</ol>
</div></section>` : ''}
<section class="sec pn" id="menu"><div class="w mg">
<div class="rv">${sh('Menu', 'メニュー・料金')}${has(h.menu?.lead) ? `<div class="tx lead">${paras(h.menu.lead)}</div>` : ''}${more('menu.html', 'メニューをすべて見る')}</div>
<div class="rv">${h.menu?.first ? `<div class="first"><p class="first-l">First Visit<small>はじめての方へ</small></p><p class="first-n">${J(h.menu.first.name)}</p><p class="first-p">${yen(h.menu.first.price)}</p>${has(h.menu.first.note) ? `<p class="first-c">${J(h.menu.first.note)}</p>` : ''}</div>` : ''}
<dl class="pl">${list(h.menu?.items).map((x) => `<div><dt>${J(x.name)}</dt><i></i><dd class="pr">${yen(x.price)}</dd></div>`).join('')}</dl>${has(h.menu?.note) ? `<p class="note">${J(h.menu.note)}</p>` : ''}</div>
</div></section>
${list(h.news?.items).length ? `<section class="sec" id="news" style="padding-bottom:0"><div class="w nw rv">${sh('News', 'お知らせ')}<ul class="nws">${list(h.news.items).map((x) => `<li><time>${esc(x.date)}</time><p>${x.href ? `<a href="${esc(x.href)}">${J(x.title)}</a>` : J(x.title)}</p></li>`).join('')}</ul></div></section>` : ''}
${stylesAll.length ? `<section class="sec" id="style"><div class="w">
<div class="s-head rv">${sh('Style', 'ヘアスタイル')}${has(h.style?.lead) ? `<p class="lead">${J(h.style.lead)}</p>` : ''}</div>
<ul class="sg">${stylesAll.slice(0, h.style?.count || 6).map((x) => `<li class="rv"><figure>${img(x.photo, x.name || 'ヘアスタイル', '')}${has(x.name) ? `<figcaption>${J(x.name)}</figcaption>` : ''}</figure></li>`).join('')}</ul>
${more('style.html', 'スタイルをもっと見る')}</div></section>` : ''}
${staffAll.length ? `<section class="sec pn" id="staff"><div class="w">
<div class="s-head rv">${sh('Staff', 'スタッフ')}${has(h.staff?.lead) ? `<p class="lead">${J(h.staff.lead)}</p>` : ''}</div>
<ul class="stf">${staffAll.slice(0, h.staff?.count || 4).map((x) => person(x) + '</li>').join('')}</ul>
${more('staff.html', 'スタッフ紹介を見る')}</div></section>` : ''}
<section class="sec" id="salon"><div class="w sl">
<div class="mos rv${sp.length < 3 ? ' one' : ''}">${(sp.length < 3 ? sp.slice(0, 1) : sp).map((x) => img(x, `${m.project || name}の店内`, '')).join('')}</div>
<div class="rv">${sh('Salon', '店舗・アクセス')}${has(sal.heading) ? `<h3 class="h3">${J(sal.heading)}</h3>` : ''}<div class="tx">${paras(sal.body)}</div>
<dl class="inf">${[['所在地', m.address], ['アクセス', m.access], ['営業時間', m.hours], ['定休日', m.holiday]].filter(([, v]) => has(v)).map(([k, v]) => `<div><dt>${k}</dt><dd>${J(v)}</dd></div>`).join('')}</dl>
${more('salon.html', '店舗の詳細と地図')}</div>
</div></section>
${reserveBlock(h.reserve)}`;

  // ---- メニュー ----
  const mn = site.menu || {};
  const menu = `${pageTitle('Menu', 'メニュー・料金', mn.lead)}
<section class="sec" style="padding-top:56px"><div class="w">
${list(mn.groups).map((g) => `<div class="mgp rv"><header class="mg-h"><p class="mg-en">${esc(g.en)}</p><h2 class="mg-ja">${esc(g.ja)}</h2>${has(g.note) ? `<p class="mg-n">${J(g.note)}</p>` : ''}</header>
<ul class="ml">${list(g.items).map((x) => `<li><div><h3>${J(x.name)}</h3>${list(x.includes).length ? `<p class="tags">${list(x.includes).map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}${has(x.note) ? `<p class="ml-c">${J(x.note)}</p>` : ''}</div><p class="pr">${yen(x.price)}</p></li>`).join('')}</ul></div>`).join('\n')}
${list(mn.notes).length ? `<div class="note" style="margin-top:34px">${list(mn.notes).map((x) => `<p>※${J(x)}</p>`).join('')}</div>` : ''}
</div></section>
${reserveBlock(h.reserve)}`;

  // ---- スタイル ----
  const sty = site.styles || {};
  const style = `${pageTitle('Style', 'ヘアスタイル', sty.lead)}
<section class="sec" style="padding-top:64px"><div class="w">
<ul class="sg four">${stylesAll.map((x) => `<li class="rv"><figure>${img(x.photo, x.name || 'ヘアスタイル', '')}${has(x.name) ? `<figcaption>${J(x.name)}</figcaption>` : ''}</figure></li>`).join('')}</ul>
${has(sty.note) ? `<p class="note" style="margin-top:40px">${J(sty.note)}</p>` : ''}
</div></section>
${reserveBlock(h.reserve)}`;

  // ---- スタッフ ----
  const stf = site.staff || {};
  const staff = `${pageTitle('Staff', 'スタッフ', stf.lead)}
<section class="sec" style="padding-top:64px"><div class="w">
<ul class="stf${staffAll.length > 4 ? ' three' : ''}">${staffAll.map((x) => `${person(x)}${has(x.body) ? `<p class="s-bd">${J(x.body)}</p>` : ''}</li>`).join('')}</ul>
${has(stf.note) ? `<p class="note" style="margin-top:40px">${J(stf.note)}</p>` : ''}
</div></section>
${reserveBlock(h.reserve)}`;

  // ---- 店舗 ----
  const sa = site.salon || {};
  const g = sa.map || (m.geo ? { ...m.geo, embed: true } : null);
  const mapUrl = g ? `https://www.google.com/maps?q=${g.lat},${g.lng}&z=17` : '';
  const salon = `${pageTitle('Salon', '店舗・アクセス', sa.lead)}
${list(sa.photos).length ? `<section class="sec" style="padding:56px 0 0"><div class="w"><div class="gal">${list(sa.photos).map((x) => `<figure class="rv">${img(x.photo, x.caption || `${m.project || name}の店内`, '')}${has(x.caption) ? `<figcaption>${J(x.caption)}</figcaption>` : ''}</figure>`).join('')}</div></div></section>` : ''}
<section class="sec" id="access"><div class="w">
${sh('Access', 'アクセス')}
<div class="ac"><div class="rv"><dl class="inf" style="margin-top:0">${list(sa.rows).map((x) => `<div><dt>${esc(x.label)}</dt><dd>${J(x.value)}</dd></div>`).join('')}</dl></div>
<div class="rv">${g && g.embed !== false ? `<iframe class="map" src="${mapUrl}&output=embed" loading="lazy" title="${esc(m.project || name)}の地図" referrerpolicy="no-referrer-when-downgrade"></iframe>` : ''}${has(sa.guide) ? `<p class="guide">${J(sa.guide)}</p>` : ''}${mapUrl ? `<a class="more" href="${mapUrl}" rel="noopener" style="margin-top:24px">Google Maps<small>地図アプリで開く</small></a>` : ''}</div></div>
</div></section>
${reserveBlock(h.reserve)}`;

  return {
    files: {
      'index.html': page('index.html', m.title || m.project || name, index, fade),
      'menu.html': page('menu.html', sub('メニュー・料金'), menu),
      'style.html': page('style.html', sub('ヘアスタイル'), style),
      'staff.html': page('staff.html', sub('スタッフ'), staff),
      'salon.html': page('salon.html', sub('店舗・アクセス'), salon),
      'assets/site.css': css,
    },
    used: [...used],
  };
}
