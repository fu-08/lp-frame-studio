// lp-frame-studio core: data loading, industry lookup, frame generation, validation.
// 依存パッケージなし（Node 18+）。MCPサーバーとCLIスクリプトの両方から使う。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (name) => JSON.parse(readFileSync(join(ROOT, 'data', name), 'utf8'));

let cache;
export function data() {
  if (!cache) {
    cache = {
      industries: load('industries.json'),
      formulas: load('copy-formulas.json'),
      sections: load('sections.json'),
      examples: load('examples.json'),
    };
  }
  return cache;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[\s・/／｜|、,]+/g, '');

export function listIndustries() {
  return data().industries.industries.map((i) => ({
    id: i.id, name: i.name, subgenres: i.subgenres, samples: i.samples,
    analyzed: i.analyzed, confidence: i.confidence, default_goal: i.default_goal,
  }));
}

/** id・名称・別名・サブジャンルのどれでも引ける。見つからなければ null。 */
export function findIndustry(query) {
  const q = norm(query);
  if (!q) return null;
  const list = data().industries.industries;
  const exact = list.find((i) => [i.id, i.name, ...(i.aliases || [])].some((a) => norm(a) === q));
  if (exact) return exact;
  const score = (i) => {
    let s = 0;
    for (const a of [i.id, i.name, ...(i.aliases || []), ...(i.subgenres || [])]) {
      const n = norm(a);
      if (n && (n.includes(q) || q.includes(n))) s = Math.max(s, Math.min(n.length, q.length));
    }
    return s;
  };
  const best = list.map((i) => [score(i), i]).sort((a, b) => b[0] - a[0])[0];
  return best && best[0] >= 2 ? best[1] : null;
}

export function getFormulas({ industry, section } = {}) {
  let list = data().formulas.formulas;
  if (section) list = list.filter((f) => f.sections.includes(section));
  if (industry) {
    const ind = findIndustry(industry);
    if (ind) {
      const pref = ind.fv.formulas;
      list = [...list].sort((a, b) => {
        const ia = pref.indexOf(a.id), ib = pref.indexOf(b.id);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      }).map((f) => ({ ...f, recommended_for_industry: pref.includes(f.id) }));
    }
  }
  return list;
}

export function getGoal(id) {
  return data().industries.goals.find((g) => g.id === id) || null;
}

/** 業種の標準構成を、ゴール（CVの種類）に合わせて調整して返す。 */
export function getStructure(industry, goalId) {
  const ind = findIndustry(industry);
  if (!ind) return null;
  const goal = getGoal(goalId || ind.default_goal) || getGoal(ind.default_goal);
  let order = [...ind.structure];
  for (const drop of goal.drop || []) order = order.filter((s) => s !== drop);
  for (const add of goal.add || []) {
    if (order.includes(add.id)) continue;
    const at = order.indexOf(add.before);
    if (at >= 0) order.splice(at, 0, add.id); else order.push(add.id);
  }
  order = order.filter((s, i) => !(s === 'cta' && order[i - 1] === 'offer')); // オファー帯は自前のCTAを持つので直後のCTA帯は省く
  const defs = data().sections.sections;
  return {
    industry: ind.id, goal: goal.id, goal_name: goal.name,
    notes: ind.structure_notes,
    sections: order.map((id, n) => {
      const d = defs.find((s) => s.id === id);
      return { order: n + 1, id, name: d?.name, purpose: d?.purpose, has_image: !!d?.image };
    }),
  };
}

const SIZE = { '16:9': '1536x864', '3:2': '1536x1024', '4:3': '1408x1056', '1:1': '1024x1024', '3:4': '1056x1408', '2:3': '1024x1536', '9:16': '864x1536' };

/** frame.json の雛形。コピーは空欄＋書き方のヒント、画像スロットは業種のトーンを織り込んだプロンプト下書き。 */
export function newFrame({ industry, goal, project } = {}) {
  const ind = findIndustry(industry);
  if (!ind) throw new Error(`業種が見つかりません: ${industry}（lp_list_industries で一覧を確認）`);
  const st = getStructure(ind.id, goal);
  const g = getGoal(st.goal);
  const defs = data().sections.sections;
  const sections = [];
  const counts = {};
  for (const s of st.sections) {
    const d = defs.find((x) => x.id === s.id);
    counts[s.id] = (counts[s.id] || 0) + 1;
    const sid = counts[s.id] > 1 ? `${s.id}-${counts[s.id]}` : s.id;
    const sec = { id: sid, type: s.id, name: d.name, purpose: d.purpose, copy: structuredClone(d.copy) };
    if (s.id === 'fv') {
      sec.copy._formulas = ind.fv.formulas;
      sec.copy._hint = ind.fv.pattern;
      sec.copy.badges = ind.fv.badges.slice(0, 3).map((b) => `【要差替】${b}`);
    }
    if (d.copy.cta !== undefined) {
      sec.copy.cta = { label: g.cta_labels[0], micro: g.micro[0] };
    }
    if (d.heading_templates) sec.copy._heading_templates = d.heading_templates;
    if (d.image) {
      const slots = Array.isArray(d.image) ? d.image : [d.image];
      sec.images = slots.map((im) => ({
        slot: `${sid}-${im.role}`,
        file: `assets/img/${sid}-${im.role}.png`,
        role: im.role,
        aspect: im.aspect,
        size: SIZE[im.aspect] || '1536x1024',
        count: im.count || 1,
        text_in_image: false,
        prompt: [im.prompt_base, im.role === 'hero' ? ind.visual.hero : null].filter(Boolean).join('。') + '【この案件の被写体・場所・小物に書き換える】',
        avoid: ind.visual.avoid, // 共通の禁止事項（文字・ロゴ等）は指示書の冒頭に入る
        status: 'todo',
      }));
    }
    sections.push(sec);
  }
  return {
    $schema: 'lp-frame/1',
    meta: {
      project: project || '【案件名】',
      industry: ind.id,
      industry_name: ind.name,
      goal: g.id,
      goal_name: g.name,
      target: '【誰に】年齢・状況・検索した瞬間の気持ち',
      offer: '【何を・いくらで・いつまで】初回特典や無料の中身',
      proof: ['【証拠】数字・資格・実績・受賞・メディア'],
      tone: ind.visual.tone,
      palette: ind.visual.palette,
      font: { heading: 'Noto Sans JP', body: 'Noto Sans JP' },
      compliance: ind.compliance,
      image_model: '画像生成ツール',
    },
    sections,
  };
}

/** フレームの抜け漏れチェック。errors は生成前に直すべきもの、warnings は見直し推奨。 */
export function validateFrame(frame) {
  const errors = [], warnings = [];
  if (!frame || !Array.isArray(frame.sections)) return { ok: false, errors: ['sections がありません'], warnings };
  const txt = JSON.stringify(frame, (k, v) => (k.startsWith('_') ? undefined : v)); // _source などの材料欄は数えない
  const todo = (txt.match(/【[^】]*】/g) || []);
  if (todo.length) warnings.push(`未記入のプレースホルダーが ${todo.length} 箇所あります（例: ${[...new Set(todo)].slice(0, 4).join(' ')}）`);
  const fv = frame.sections.find((s) => s.type === 'fv');
  if (!fv) errors.push('FV（ファーストビュー）がありません');
  else {
    const main = fv.copy?.main || '';
    if (!main) errors.push('FVのメインコピーが空です');
    else if (main.replace(/\s/g, '').length > 40) warnings.push(`FVメインコピーが${main.replace(/\s/g, '').length}字です。分析したLPの多くは2行・30字前後でした`);
    if (!fv.copy?.cta?.label) errors.push('FVにCTAがありません');
    if (!(fv.copy?.badges || []).length) warnings.push('FVに実績・権威・オファーのバッジがありません');
  }
  const ctas = frame.sections.filter((s) => s.copy?.cta?.label).length;
  if (ctas < 3) warnings.push(`CTAが${ctas}箇所です。FV直下・中盤・末尾の3箇所以上が目安`);
  const types = frame.sections.map((s) => s.type);
  for (const need of ['problem', 'reasons', 'faq']) if (!types.includes(need)) warnings.push(`「${need}」セクションがありません`);
  if (!types.some((t) => ['voice', 'case', 'numbers', 'authority'].includes(t))) warnings.push('社会的証明（声・事例・数字・権威）のセクションがありません');
  const seen = new Set();
  for (const s of frame.sections) for (const im of s.images || []) {
    if (seen.has(im.file)) errors.push(`画像ファイル名が重複: ${im.file}`);
    seen.add(im.file);
    if (!im.prompt || im.prompt.length < 30) errors.push(`画像プロンプトが短すぎます: ${im.slot}`);
    if (im.text_in_image) warnings.push(`${im.slot}: 画像内に文字を入れる指定です。日本語は崩れやすいのでHTML側で重ねるのを推奨`);
  }
  const copyText = JSON.stringify(frame.sections.map((s) => s.copy), (k, v) => (k.startsWith('_') ? undefined : v));
  if (/No\.?1|ナンバーワン|日本一|最安|絶対|必ず|100%|完治|治る|治り/.test(copyText)) {
    warnings.push('最上級・断定表現（No.1/日本一/必ず/治る 等）があります。根拠の明記と meta.compliance の確認を');
  }
  return { ok: errors.length === 0, errors, warnings, images: seen.size, sections: frame.sections.length };
}

export function searchExamples(query, industry) {
  const q = norm(query);
  const ind = industry ? findIndustry(industry) : null;
  return data().examples.examples.filter((e) => {
    if (ind && e.industry !== ind.id) return false;
    if (!q) return true;
    return norm([e.name, e.theme, e.fv_main, e.fv_sub, ...(e.headings || []), ...(e.cta || [])].join(' ')).includes(q);
  }).slice(0, 12);
}

export function imageBrief(industry, sectionId) {
  const ind = findIndustry(industry);
  if (!ind) return null;
  const defs = data().sections.sections.filter((s) => s.image && (!sectionId || s.id === sectionId));
  return {
    industry: ind.id,
    visual: ind.visual,
    rules: data().sections.image_rules,
    slots: defs.flatMap((d) => (Array.isArray(d.image) ? d.image : [d.image]).map((im) => ({ section: d.id, ...im, size: SIZE[im.aspect] }))),
  };
}
