// frame.json → 1ファイルのレスポンシブHTML。画像が無いスロットはサイズ入りのワイヤー枠で表示する。
import { jpLine } from './jp.mjs';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inl = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong class="big">$1</strong>').replace(/==([^=]+)==/g, '<span class="mk">$1</span>');
const plain = (s) => String(s ?? '').replace(/\*\*|==/g, '');
/** 見出しを行ごとに折り返し禁止で組む。len は最長行の全角換算の文字数（強調は1.3倍） */
const lines = (s) => {
  const ls = String(s ?? '').split('\n').filter((x) => x.trim());
  const w = (l) => [...plain(l)].reduce((n, ch) => n + (/[ -~]/.test(ch) ? 0.56 : 1), 0) + [...l.matchAll(/\*\*([^*]+)\*\*/g)].reduce((n, m) => n + [...m[1]].length * 0.3, 0);
  return { html: ls.map((l) => `<span class="ln">${inl(l)}</span>`).join(''), len: Math.max(1, ...ls.map(w)) };
};
const LAUREL = (() => {
  let d = '';
  for (let i = 0; i < 9; i++) {
    const t = ((246 - i * 15.5) * Math.PI) / 180, x = 60 + 45 * Math.cos(t), y = 54 - 45 * Math.sin(t);
    const rot = (Math.atan2(Math.cos(t), Math.sin(t)) * 180) / Math.PI - 32;
    d += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(9.5 - i * 0.35).toFixed(1)}" ry="3.7" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  }
  return `<svg class="laurel" viewBox="0 0 120 112" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9d08a"/><stop offset=".5" stop-color="#b8923c"/><stop offset="1" stop-color="#8c6a1f"/></linearGradient></defs><g fill="url(#lg)">${d}<g transform="translate(120 0) scale(-1 1)">${d}</g><path d="M60 104l3.2 2.4-1.2-3.8 3.2-2.3h-4L60 96.5l-1.2 3.8h-4l3.2 2.3-1.2 3.8z"/></g></svg>`;
})();
const badge = (b) => {
  const ls = String(b).split('\n');
  const wide = (l) => Math.max(2, ...[...l.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => [...m[1]].reduce((n, ch) => n + (/[ -~]/.test(ch) ? 0.58 : 1), 0)));
  return `<li>${LAUREL}<div class="b-in">${ls.map((l) => (/\*\*/.test(l) ? `<p class="b-main" style="--n:${wide(l).toFixed(1)}">${inl(l)}</p>` : `<p class="b-sub">${inl(l)}</p>`)).join('')}</div></li>`;
};
let KEEP = []; // 途中で折り返さない語（屋号など）。renderLP の冒頭で meta から入れる
const br = (s) => String(s ?? '').split('\n').map((l) => jpLine(l, { esc, inl, plain }, KEEP)).join('<br>');
const has = (v) => (Array.isArray(v) ? v.some(has) : v && typeof v === 'object' ? Object.entries(v).some(([k, x]) => !k.startsWith('_') && has(x)) : !!String(v ?? '').trim());
const list = (a) => (Array.isArray(a) ? a.filter(has) : []);

export function renderLP(frame, { have, expandSlots, fvBaked }) {
  const m = frame.meta || {};
  KEEP = [String(m.project || '').replace(/[（(].*$/, ''), ...(m.keep_words || [])].filter((w) => w && String(w).length <= 16);
  const p = { main: '#1E5AA8', accent: '#F28C1E', base: '#F5F8FC', text: '#1B2733', ...(m.palette || {}) };
  const slots = expandSlots(frame);
  const firstCta = frame.sections.find((s) => s.copy?.cta?.label)?.copy.cta;

  const img = (sec, role, index = 1, cls = '') => {
    const s = slots.find((x) => x.section === sec.id && x.role === role && x.index === index);
    if (!s) return '';
    const [w, h] = s.size.split('x');
    // 実写は元の縦横比がまちまちなので、枠の比率に合わせて切り抜く。pos で見せる位置を選べる（left / right / "50% 20%"）
    const op = /^[a-z0-9%. ]{1,24}$/i.test(String(s.pos || '')) ? `;object-position:${s.pos}` : '';
    if (have.has(s.file)) return `<img class="ph ${cls}" src="${esc(s.file)}" width="${w}" height="${h}" alt="${esc(s.alt || '')}" loading="${role === 'hero' ? 'eager' : 'lazy'}" style="aspect-ratio:${w}/${h}${op}">`;
    if (cls === "round") return `<div class="ph wire round"><b>画像</b></div>`;
    return `<div class="ph wire ${cls}" style="aspect-ratio:${w}/${h}"><b>${esc(s.slot)}</b><span>${esc(s.size)}・${esc(s.aspect)}</span><small>${esc(s.prompt).slice(0, 90)}…</small></div>`;
  };
  const cta = (c, big) => (c && c.label ? `<div class="cta-wrap">${c.above ? `<p class="cta-above">＼${br(c.above)}／</p>` : ''}<a class="btn${big ? ' big' : ''}" href="${esc(c.href || '#contact')}">${br(c.label)}</a>${c.micro ? `<p class="cta-micro">${br(c.micro)}</p>` : ''}</div>` : '');
  const head = (c, en) => (has(c.heading) ? `<header class="sec-head">${en ? `<p class="en">${en}</p>` : ''}<h2>${br(c.heading)}</h2>${has(c.lead) ? `<p class="lead">${br(c.lead)}</p>` : ''}</header>` : '');

  const R = {
    fv: (s, c) => {
      if (fvBaked) return `<h1 class="sr">${esc(plain(c.main).replace(/\n/g, ' '))}</h1><a class="baked-link" href="${esc(c.cta?.href || "#contact")}"><picture><source media="(min-width:821px)" srcset="assets/img/fv-text-pc.png"><img class="baked" src="assets/img/fv-text-sp.png" alt="${esc([c.eyebrow, plain(c.main), c.sub].join(' ').replace(/\n/g, ' '))}"></picture></a>`;
      const pc = lines(c.main), sp = lines(c.main_sp || c.main);
      return `<div class="fv-img">${img(s, 'hero')}</div><div class="fv-text">
      ${has(c.eyebrow) ? `<p class="eyebrow">${br(c.eyebrow)}</p>` : ''}
      ${has(c.main) ? `<h1><span class="pc" style="--len:${pc.len.toFixed(1)}">${pc.html}</span><span class="sp" style="--len:${sp.len.toFixed(1)}">${sp.html}</span></h1>` : '<h1><mark class="todo">【メインコピー】</mark></h1>'}
      ${has(c.sub) ? `<p class="fv-sub">${br(c.sub)}</p>` : ''}
      ${list(c.badges).length ? `<ul class="badges">${list(c.badges).map(badge).join('')}</ul>` : ''}${has(c.note) ? `<p class="fv-note">${br(c.note)}</p>` : ''}
      ${cta(c.cta, true)}</div>`;
    },
    problem: (s, c) => `${head(c)}<div class="split"><ul class="checks">${list(c.items).map((i) => `<li>${br(i)}</li>`).join('')}</ul>${img(s, 'empathy')}</div>${has(c.bridge) ? `<p class="bridge">${br(c.bridge)}</p>` : ''}`,
    cause: (s, c) => `${head(c)}<div class="narrow">${has(c.body) ? `<p>${br(c.body)}</p>` : ''}${img(s, 'diagram')}${has(c.risk) ? `<p class="risk">${br(c.risk)}</p>` : ''}</div>`,
    solution: (s, c) => `<div class="split rev">${img(s, 'solution')}<div>${head(c)}${has(c.definition) ? `<p class="definition">${br(c.definition)}</p>` : ''}${has(c.body) ? `<p>${br(c.body)}</p>` : ''}</div></div>`,
    reasons: (s, c) => `${head(c, 'REASON')}<ol class="cards num">${list(c.items).map((i, n) => `<li>${img(s, 'reason', n + 1)}<div><span class="no">${String(n + 1).padStart(2, '0')}</span><h3>${br(i.title)}</h3><p>${br(i.body)}</p></div></li>`).join('')}</ol>`,
    service: (s, c) => `${head(c, 'SERVICE')}<ul class="cards">${list(c.items).map((i, n) => `<li>${img(s, 'service', n + 1)}<div><h3>${br(i.title)}</h3><p>${br(i.body)}</p></div></li>`).join('')}</ul>`,
    beforeafter: (s, c) => `${head(c, 'CASE')}<div class="split">${img(s, 'result')}<ul class="cases">${list(c.items).map((i) => `<li><h3>${br(i.title)}</h3><dl><dt>Before</dt><dd>${br(i.before)}</dd><dt>After</dt><dd>${br(i.after)}</dd></dl>${has(i.note) ? `<small>${br(i.note)}</small>` : ''}</li>`).join('')}</ul></div>`,
    numbers: (s, c) => `${head(c)}<ul class="nums">${list(c.items).map((i) => `<li><strong>${br(i.value)}<em>${br(i.unit)}</em></strong><span>${br(i.label)}</span></li>`).join('')}</ul>${has(c.note) ? `<p class="note">${br(c.note)}</p>` : ''}`,
    voice: (s, c) => `${head(c, 'VOICE')}<ul class="cards voice">${list(c.items).map((i, n) => `<li>${img(s, 'portrait', n + 1, 'round')}<div><h3>${br(i.title)}</h3><p>${br(i.body)}</p><small>${br(i.who)}</small></div></li>`).join('')}</ul>${has(c.note) ? `<p class="note">${br(c.note)}</p>` : ''}`,
    authority: (s, c) => `${head(c)}<ul class="auth">${list(c.items).map((i) => `<li><b>${br(i.who)}</b><p>${br(i.body)}</p></li>`).join('')}</ul>`,
    compare: (s, c) => `${head(c)}<div class="tbl"><table><thead><tr><th></th>${(c.columns || []).map((x, n) => `<th${n === 0 ? ' class="us"' : ''}>${br(x)}</th>`).join('')}</tr></thead><tbody>${list(c.rows).map((r) => `<tr><th>${br(r.label)}</th><td class="us">${br(r.us)}</td><td>${br(r.them)}</td></tr>`).join('')}</tbody></table></div>`,
    price: (s, c) => `${head(c, 'PRICE')}<ul class="plans">${list(c.plans).map((x) => `<li><h3>${br(x.name)}</h3><p class="yen">${br(x.price)}<em>${br(x.unit)}</em></p><ul>${list(x.includes).map((y) => `<li>${br(y)}</li>`).join('')}</ul>${has(x.note) ? `<small>${br(x.note)}</small>` : ''}</li>`).join('')}</ul>${has(c.note) ? `<p class="note">${br(c.note)}</p>` : ''}`,
    offer: (s, c) => `<div class="offer-in">${head(c)}${has(c.main) ? `<p class="offer-main">${br(c.main)}</p>` : ''}${list(c.items).length ? `<ul class="gifts">${list(c.items).map((i) => `<li>${br(i)}</li>`).join('')}</ul>` : ''}${has(c.limit) ? `<p class="limit">${br(c.limit)}</p>` : ''}${cta(c.cta, true)}</div>`,
    flow: (s, c) => `${head(c, 'FLOW')}<ol class="steps">${list(c.steps).map((i, n) => `<li>${img(s, 'step', n + 1, 'round')}<span class="no">STEP ${n + 1}</span><h3>${br(i.title)}</h3><p>${br(i.body)}</p></li>`).join('')}</ol>`,
    faq: (s, c) => `${head(c, 'FAQ')}<div class="narrow faq">${list(c.items).map((i) => `<details><summary>${br(i.q)}</summary><p>${br(i.a)}</p></details>`).join('')}</div>`,
    profile: (s, c) => `${head(c, 'PROFILE')}<div class="split profile">${img(s, 'profile')}<div><p class="role">${br(c.title)}</p><h3>${br(c.name)}</h3>${list(c.career).length ? `<ul class="career">${list(c.career).map((x) => `<li>${br(x)}</li>`).join('')}</ul>` : ''}<p>${br(c.message)}</p></div></div>`,
    staff: (s, c) => `${head(c, 'STAFF')}<ul class="staff">${list(c.items).map((i) => `<li>${has(i.photo) ? `<img class="ph round" src="${esc(i.photo)}" alt="${esc(i.name)}" loading="lazy" style="object-position:${/^[a-z0-9%. ]{1,24}$/i.test(String(i.photo_pos || '')) ? i.photo_pos : '50% 14%'}">` : `<div class="ph round ini" aria-hidden="true">${esc([...String(i.name || '')][0] || '')}</div>`}<div><h3>${br(i.name)}</h3>${has(i.role) ? `<p class="role">${br(i.role)}</p>` : ''}${has(i.body) ? `<p>${br(i.body)}</p>` : ''}</div></li>`).join('')}</ul>${has(c.note) ? `<p class="note">${br(c.note)}</p>` : ''}`,
    cta: (s, c) => `<div class="cta-band-in">${head(c)}${cta(c.cta, true)}${list(c.sub_actions).length ? `<p class="subact">${list(c.sub_actions).map(br).join('　|　')}</p>` : ''}</div>`,
    access: (s, c) => `${head(c, 'ACCESS')}<div class="split">${img(s, 'place')}<table class="info"><tbody>${list(c.rows).map((r) => `<tr><th>${br(r.label)}</th><td>${br(r.value)}</td></tr>`).join('')}</tbody></table></div>`,
  };

  const bgOf = (s) => {
    const role = { offer: 'offer', cta: 'cta-bg' }[s.type];
    const sl = role && slots.find((x) => x.section === s.id && x.role === role);
    return sl && have.has(sl.file) ? ` style="background-image:linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.45)),url('${esc(sl.file)}')"` : '';
  };
  const body = frame.sections.map((s, n) => {
    const fn = R[s.type];
    if (!fn) return `<!-- 未対応のセクション種別: ${esc(s.type)} -->`;
    return `<section id="${esc(s.id)}" class="sec sec-${esc(s.type)}${n % 2 ? ' alt' : ''}"${bgOf(s)}><div class="wrap">${fn(s, s.copy || {})}</div></section>`;
  }).join('\n');

  const title = plain(frame.sections.find((s) => s.type === 'fv')?.copy?.main || m.project || 'LP').replace(/\n/g, '');
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}｜${esc(m.project || '')}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;900&family=Noto+Serif+JP:wght@900&display=swap" rel="stylesheet">
<style>
:root{--main:${p.main};--accent:${p.accent};--base:${p.base};--text:${p.text};--line:color-mix(in srgb,var(--main) 16%,#fff)}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;font-family:"Noto Sans JP","Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif;color:var(--text);line-height:1.85;font-size:16px;background:#fff;word-break:keep-all;overflow-wrap:anywhere;line-break:strict;-webkit-font-smoothing:antialiased;padding-bottom:0}
img{max-width:100%;height:auto;display:block}h1,h2,h3,p,ul,ol,dl{margin:0}ul,ol{padding:0;list-style:none}
.wrap{max-width:1080px;margin:0 auto;padding:0 24px}.narrow{max-width:760px;margin:0 auto}
.sec{padding:88px 0}.sec.alt{background:var(--base)}
.sec-head{text-align:center;margin-bottom:48px}.sec-head .en{color:var(--accent);font-weight:700;letter-spacing:.2em;font-size:13px}
.sec-head h2{font-size:clamp(22px,3.4vw,36px);line-height:1.45;font-weight:900}.sec-head h2::after{content:"";display:block;width:56px;height:4px;border-radius:2px;background:var(--accent);margin:18px auto 0}
.lead{margin-top:16px}
mark.todo{background:#FFF3B0;color:#7a5b00;font-weight:500;border-radius:3px;padding:0 2px}
.ph{width:100%;border-radius:14px;object-fit:cover}.ph.round{border-radius:50%;width:112px;height:112px;aspect-ratio:1/1!important;flex:none}
.wire{background:repeating-linear-gradient(45deg,#eef1f5,#eef1f5 12px,#e4e8ee 12px,#e4e8ee 24px);border:2px dashed #9aa6b5;color:#4a5665;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:12px;gap:4px;font-size:13px;overflow:hidden}
.wire small{font-size:11px;line-height:1.5;opacity:.8;max-width:34em}.wire.round small,.wire.round span{display:none}.wire.round b{font-size:10px;word-break:break-all}
.btn{display:inline-block;background:var(--accent);color:#fff;font-weight:900;text-decoration:none;padding:18px 44px;border-radius:999px;font-size:18px;box-shadow:0 6px 0 color-mix(in srgb,var(--accent) 70%,#000),0 14px 24px rgba(0,0,0,.14);transition:transform .15s,box-shadow .15s}
.btn:hover{transform:translateY(3px);box-shadow:0 3px 0 color-mix(in srgb,var(--accent) 70%,#000),0 8px 14px rgba(0,0,0,.14)}.btn.big{font-size:20px;padding:20px 56px}
.cta-wrap{margin-top:28px;text-align:center}.cta-above{font-weight:700;color:var(--main);margin-bottom:8px}.cta-micro{font-size:13px;margin-top:14px;opacity:.85}
.sec.sec-fv{padding:0;background:linear-gradient(160deg,var(--base),#fff 70%);position:relative;overflow:hidden}
.sec-fv>.wrap{position:relative;min-height:600px;display:flex;align-items:center;padding-top:56px;padding-bottom:64px}
.fv-img{position:absolute;top:0;bottom:0;right:calc(50% - 50vw);width:min(52vw,820px);z-index:0}
.fv-img .ph{height:100%;border-radius:0;aspect-ratio:auto!important;object-position:50% 22%;-webkit-mask-image:linear-gradient(90deg,transparent,#000 38%);mask-image:linear-gradient(90deg,transparent,#000 38%)}
.fv-text{position:relative;z-index:1;max-width:620px}
.ln{display:block;white-space:nowrap}.sp{display:none}
strong.big{font-size:1.32em;color:var(--main);font-weight:900;letter-spacing:.02em}
.mk{background:linear-gradient(transparent 62%,#ffe45c 62%,#ffe45c 94%,transparent 94%);padding:0 .08em}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.baked{width:100%;height:auto;display:block}.sec-fv:has(.baked)>.wrap{display:block;padding:0;max-width:1280px}.baked-link{display:block}.sec-fv:has(.baked) .cta-wrap{text-align:center}
.eyebrow{display:inline-block;background:var(--main);color:#fff;font-weight:700;padding:6px 18px;border-radius:999px;font-size:14px;margin-bottom:18px}
h1{font-size:clamp(24px,calc(600px / var(--len,14)),46px);line-height:1.42;font-weight:900;letter-spacing:.01em}h1 .pc{display:block;font-size:min(46px,calc(600px / var(--len)))}h2,h3,.bridge,.offer-main,.lead,.definition{text-wrap:balance}
.st,.cl{display:inline-block;max-width:100%;vertical-align:top}.cl{text-wrap:balance}.nb{white-space:nowrap}
.fv-sub{text-wrap:balance;margin-top:18px;font-size:17px;font-weight:500}.fv-text .cta-wrap{text-align:left}
.badges{display:flex;gap:6px;flex-wrap:nowrap;margin-top:26px}
.badges li{position:relative;width:132px;aspect-ratio:120/112;display:flex;align-items:center;justify-content:center;text-align:center;flex:none}
.laurel{position:absolute;inset:0;width:100%;height:100%;filter:drop-shadow(0 1px 1px rgba(90,60,0,.25))}
.b-in{position:relative;padding:0 0 6px;line-height:1.2;color:var(--text)}.b-in p{white-space:nowrap}.b-sub{font-size:10.5px;font-weight:700;letter-spacing:.04em}
.b-main{font-size:13px;font-weight:900}.b-main strong.big{font-size:min(2.05em,calc(62px / var(--n)));line-height:1;color:var(--text);font-family:"Noto Serif JP","Yu Mincho",serif;letter-spacing:0;background:linear-gradient(180deg,#3a2a05,#8c6a1f);-webkit-background-clip:text;background-clip:text;color:transparent}
.split{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center}.split.rev>.ph{order:0}
.sec-problem{background:#2a313b!important;color:#fff}.sec-problem .sec-head h2::after{background:#fff}
.checks li{position:relative;padding:16px 16px 16px 52px;background:rgba(255,255,255,.08);border-radius:10px;margin-bottom:12px;font-weight:500}
.checks li::before{content:"✓";position:absolute;left:16px;top:14px;width:24px;height:24px;border-radius:50%;background:var(--accent);color:#fff;font-weight:900;font-size:14px;line-height:24px;text-align:center}
.bridge{text-align:center;font-size:clamp(18px,2.6vw,26px);font-weight:900;margin-top:48px;color:#fff}.bridge::before{content:"▼";display:block;color:var(--accent);margin-bottom:8px}
.risk{margin-top:24px;padding:18px 22px;border-left:5px solid var(--accent);background:var(--base);font-weight:700}.sec.alt .risk{background:#fff}
.narrow>.ph{margin:28px 0}.definition{font-size:20px;font-weight:900;color:var(--main);margin-bottom:14px;line-height:1.6}
.sec-solution .sec-head{text-align:left;margin-bottom:22px}.sec-solution .sec-head h2::after{margin-left:0}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:26px}
.cards>li{background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 6px 22px rgba(20,40,70,.08);border:1px solid var(--line)}
.cards>li>.ph{border-radius:0}.cards>li>.ph.round,.steps .ph.round{border-radius:50%}.cards>li>div{padding:22px 22px 26px;position:relative}.cards h3{font-size:18px;line-height:1.5;margin-bottom:8px}.cards p{font-size:15px}
.cards.num .no{position:absolute;top:-26px;left:18px;background:var(--main);color:#fff;font-weight:900;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;border:4px solid #fff}
.cards.num>li>div{padding-top:36px}
.cards.voice>li{display:flex;gap:18px;padding:24px;align-items:flex-start}.cards.voice>li>div{padding:0}.cards.voice h3{color:var(--main)}.cards.voice small{display:block;margin-top:10px;opacity:.7}
.cases li{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px;margin-bottom:14px}.cases dl{display:grid;grid-template-columns:72px 1fr;gap:6px 12px;margin-top:10px}.cases dt{font-weight:900;color:var(--main)}.cases small,.note{display:block;font-size:12px;opacity:.7;margin-top:10px}
.note{text-align:center;margin-top:22px}
.nums{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;text-align:center}.nums strong{display:block;font-size:clamp(40px,6vw,64px);font-weight:900;color:var(--main);line-height:1.1}.nums em{font-style:normal;font-size:.4em;margin-left:4px}.nums span{font-weight:700}
.auth{display:grid;gap:16px;max-width:760px;margin:0 auto}.auth li{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px}.auth b{color:var(--main)}
.tbl{overflow-x:auto}table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid var(--line);padding:16px;text-align:center}thead th{background:#eef1f5}th.us,thead th.us{background:var(--main);color:#fff}td.us{background:color-mix(in srgb,var(--main) 8%,#fff);font-weight:700}
table.info th{width:30%;background:var(--base);text-align:left}table.info td{text-align:left}
.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:24px}.plans>li{background:#fff;border:2px solid var(--main);border-radius:16px;padding:28px;text-align:center}.yen{font-size:36px;font-weight:900;color:var(--main);line-height:1.3;margin:8px 0 14px}.yen em{font-style:normal;font-size:14px;margin-left:4px;color:var(--text)}.plans ul li{border-top:1px dashed var(--line);padding:8px 0;font-size:15px}
.sec.sec-offer,.sec.sec-cta{background:linear-gradient(135deg,var(--main),color-mix(in srgb,var(--main) 62%,#000)) center/cover no-repeat;color:#fff;text-align:center}
.sec-offer .sec-head h2::after,.sec-cta .sec-head h2::after{background:#fff}.sec-offer .cta-above,.sec-cta .cta-above{color:#ffe58a}
.offer-main{font-size:clamp(22px,3.6vw,38px);font-weight:900;color:#ffe58a;line-height:1.5}.sec-offer strong.big,.sec-cta strong.big{color:#fff}.gifts{display:inline-grid;gap:10px;margin-top:22px;text-align:left}.gifts li{background:rgba(255,255,255,.14);padding:10px 20px;border-radius:8px;font-weight:700}
.limit{display:inline-block;margin-top:22px;background:#fff;color:var(--main);font-weight:900;padding:6px 20px;border-radius:999px}.subact{margin-top:22px;font-weight:700}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:28px;text-align:center}.steps li{position:relative;background:#fff;border-radius:16px;padding:28px 20px;border:1px solid var(--line)}.steps .ph{margin:0 auto 14px}.steps .no{display:block;color:var(--accent);font-weight:900;letter-spacing:.1em;font-size:13px}.steps h3{font-size:18px;margin:4px 0 8px}.steps p{font-size:15px;text-align:left}
.faq details{background:#fff;border:1px solid var(--line);border-radius:12px;margin-bottom:12px;padding:0 22px}.faq summary{cursor:pointer;font-weight:700;padding:18px 0 18px 36px;position:relative;list-style:none}.faq summary::before{content:"Q";position:absolute;left:0;top:14px;color:var(--main);font-weight:900;font-size:22px}.faq details p{padding:0 0 20px 36px;position:relative}.faq details p::before{content:"A";position:absolute;left:2px;top:-4px;color:var(--accent);font-weight:900;font-size:22px}
.profile .role{color:var(--main);font-weight:700}.profile h3{font-size:26px;margin-bottom:12px}.career{margin-bottom:14px}.career li{padding-left:1.2em;position:relative;font-size:15px}.career li::before{content:"・";position:absolute;left:0}.profile .ph{max-width:360px;margin:0 auto}
.fv-note{font-size:11px;opacity:.7;margin-top:6px;line-height:1.6}
.staff{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}.staff li{display:flex;gap:16px;align-items:center;background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px}.staff .ph.round{width:84px;height:84px}.staff .ini{display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--main) 14%,#fff);color:var(--main);font-weight:900;font-size:30px;font-family:"Noto Serif JP",serif}.staff h3{font-size:18px;line-height:1.4}.staff .role{font-size:13px;color:var(--main);font-weight:700}.staff p{font-size:14px;line-height:1.7}
.sticky{position:fixed;left:0;right:0;bottom:0;padding:10px 14px;background:rgba(255,255,255,.96);box-shadow:0 -4px 16px rgba(0,0,0,.12);display:none;z-index:9;text-align:center}.sticky{padding:8px 12px}.sticky .btn{width:100%;padding:11px 10px;font-size:15px;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 70%,#000)}
footer{padding:28px 0;text-align:center;font-size:12px;background:#1d232b;color:#b8c0cb}
@media(max-width:820px){.sec{padding:60px 0}.split,.cards,.nums{grid-template-columns:1fr}.sec-fv>.wrap{display:block;min-height:0;padding-top:0;padding-bottom:44px}.fv-img{position:relative;right:auto;width:100vw;margin:0 -24px;height:86vw;max-height:520px}.fv-img .ph{-webkit-mask-image:linear-gradient(180deg,#000 52%,transparent 96%);mask-image:linear-gradient(180deg,#000 52%,transparent 96%);object-position:50% 12%}.fv-text{margin-top:-24vw;max-width:none;text-align:center}.pc{display:none!important}.sp{display:block;font-size:min(40px,calc((100vw - 40px) / var(--len)))}.fv-sub{font-size:15px}.fv-text .cta-wrap{text-align:center}.badges{justify-content:center;gap:0}.badges li{width:31%;max-width:132px}.btn.big{width:100%;padding:18px 12px;font-size:18px}.nums{gap:32px}.sticky{display:block}body{padding-bottom:72px}.cards.voice>li{flex-direction:column;align-items:center}.profile .ph{max-width:240px}}
</style></head>
<body>
${body}
<footer><div class="wrap">© ${esc(m.project || '')}</div></footer>
${firstCta ? `<div class="sticky"><a class="btn" href="${esc(firstCta.href || '#contact')}">${br(firstCta.label)}</a></div>` : ''}
</body></html>`;
}
