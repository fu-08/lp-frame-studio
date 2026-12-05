// 日本語の改行制御。
// 文 > 句（読点まで）> 文節 の3段で組む。文と句は inline-block にして「入りきらなければ手前で改行」させ、
// 文節の間だけに <wbr> を置く（CSS 側は word-break:keep-all）。単語の途中では折り返さない。
const SEG = new Intl.Segmenter('ja', { granularity: 'word' });

// 前の語にくっつける語（助詞・助動詞・活用語尾・接尾語）
const ATTACH = new Set(
  ('が の を に へ と で も は や か な ね よ わ ぞ さ から まで より など だけ しか ほど くらい ぐらい ばかり こそ でも ので のに ても では には とは にも へも とも って たり けど けれど ながら ' +
    'です ます ました ません でした でしょう ましょう だ だっ だった だろ である する して した しない します し され させ れる られる せる ない なく なかっ たい たく ある あり あっ いる い いた う た て ば ' +
    'こと もの よう ため とき ところ まま さま さん ください くださる いただけ いただき いただく おり おる なる なり なっ なら れ られ せ ず ぬ ん そう らしい みたい かも しれ かな のみ ずつ ごと たち ら ' +
    'として という といった によって による により となり となる について において にて やすい やすく にくい づらい ' +
    '的 化 性 様 氏 中 内 外 後 前 用 式 制 型 済み').split(' ')
);
const OPEN = /^[「『（(［[“‘〈《]/;
const CLOSE = /^[、。，．！？!?）)」』］\]”’〉》…‥・ー〜～：:；;％%／/]/;
const HIRA = /^[ぁ-ゟ]+$/;
const CONTENT = /^[一-鿿々〆ヶ゠-ヿA-Za-z0-9０-９Ａ-Ｚａ-ｚ]/;
// ひらがなで始まる自立語。助詞のあとにこれが来たら、そこを文節の切れ目にする
const STARTERS = 'あなた こんな そんな どんな この その あの どの ここ そこ どこ これ それ まず そろそろ やさし しつこ いくら いつ なぜ もう すぐ ずっと しっかり ゆっくり でき いい よい よく ほぐ ごまか つら かか わか たった わずか さらに そして また ぜひ ありがと うれし たのし おすすめ はじめ いちばん ひとり ひとつ ふたつ みなさ すべて たくさん ちょっと とても なかなか ほとんど もっと やっと きちんと ていねい'.split(' ');
const K_KATA = '方';
// 「座り姿勢」「痛み止め」のような、連用形＋漢字の複合語は切らない
const STEM = /^[一-鿿]{1,2}[りみき]$/;
const isPrefix =(sg) => sg === 'お' || sg === 'ご';

/** 素のテキスト → 文節の配列 */
export function bunsetsu(text) {
  text = String(text);
  let pos = 0;
  const out = [];
  let glue = false; // 次の語を必ず前に付ける（接頭の「お」「ご」、開きかっこの直後）
  const segs = [...SEG.segment(String(text))].map((x) => x.segment);
  segs.forEach((sg, i) => {
    const rest = text.slice(pos);
    pos += sg.length;
    const prev = out[out.length - 1];
    const next = segs[i + 1] || '';
    let start;
    if (prev === undefined) start = true;
    else if (glue) start = false;
    else if (/^\s+$/.test(sg)) start = false;
    else if (OPEN.test(sg)) start = true;
    else if (CLOSE.test(sg)) start = false;
    else if (/[\s、。，！？!?・／/]$/.test(prev)) start = true;
    else if (isPrefix(sg) && CONTENT.test(next)) start = true;
    else if (ATTACH.has(sg)) start = false;
    else if (sg === K_KATA && /[ぁ-ゟ]$/.test(prev) && !/[がをにはでもとのへやな]$/.test(prev)) start = false;
    else if (/^[ぁ-ゟ]/.test(sg)) start = /[ぁ-ゟ]$/.test(prev) && (STARTERS.some((w) => rest.startsWith(w)) || /^[おご][一-鿿]/.test(rest));
    else if (/[0-9０-９][かヶケカ]$/.test(prev)) start = false;
    else if (STEM.test(prev) && /^[一-鿿]/.test(sg)) start = false;
    else start = /[ぁ-ゟ]$/.test(prev);
    glue = (OPEN.test(sg) && sg.length === 1) || (isPrefix(sg) && start && CONTENT.test(next));
    if (start) out.push(sg);
    else out[out.length - 1] += sg;
  });
  return out;
}

const SHORT = 4; // これ以下の句は次の句とまとめる
const FIT = 20; // スマホ本文の1行に収まる文字数の目安
const ATOM_SRC = String.raw`「[^」「]{1,10}」|\*\*==[^=]+==\*\*|==\*\*[^*]+\*\*==|\*\*[^*]+\*\*|==[^=]+==|【[^】]*】`;

/**
 * 1行ぶんのテキスト → HTML。
 * @param {string} line  `**強調**` `==マーカー==` `【未記入】` を含んでよい
 * @param {{esc:Function, inl:Function, plain:Function}} h  描画側のエスケープ関数
 */
export function jpLine(line, { esc, inl, plain }, keep = []) {
  const words = keep.filter(Boolean).map((w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const ATOM = new RegExp('(' + [...words, ATOM_SRC].join('|') + ')');
  const units = []; // {html, raw}
  String(line).split(ATOM).forEach((part, i) => {
    if (!part) return;
    if (i % 2) {
      // 強調・未記入マークは途中で折り返さない1つの塊
      units.push({ html: part.startsWith('【') ? `<mark class="todo">${esc(part)}</mark>` : `<span class="nb">${inl(part)}</span>`, raw: plain(part) });
      return;
    }
    bunsetsu(part).forEach((b, k) => {
      const last = units[units.length - 1];
      const first = [...SEG.segment(b)][0]?.segment || '';
      // 強調の直後に続く助詞・句読点は、その強調に付ける
      if (k === 0 && last && (CLOSE.test(b) || ATTACH.has(first))) { last.html += esc(b); last.raw += b; }
      else units.push({ html: esc(b), raw: b });
    });
  });
  // 句（読点まで）→ 文（句点まで）にまとめる。頭の短い句（「なぜ、」「はい、」）は次の句と一緒にする
  const sentences = [[{ h: [], n: 0 }]];
  for (const u of units) {
    const st = sentences[sentences.length - 1];
    const c = st[st.length - 1];
    c.h.push(u.html);
    c.n += [...u.raw.trim()].length;
    if (/[。！？!?][」』）)”’]*s*$/.test(u.raw)) sentences.push([{ h: [], n: 0 }]);
    else if (/[、，][」』）)”’]*s*$/.test(u.raw) && c.n > SHORT) st.push({ h: [], n: 0 });
  }
  const live = sentences.map((st) => st.filter((c) => c.h.length)).filter((st) => st.length);
  // 1行に収まりそうな句だけを箱にして、入りきらなければ読点の位置で改行させる。長い句は文節で折り返す
  const cl = (c, box) => (box && c.n <= FIT ? `<span class="cl">${c.h.join('<wbr>')}</span>` : c.h.join('<wbr>'));
  if (live.length === 1 && live[0].length === 1) return cl(live[0][0], false);
  return live.map((st) => `<span class="st">${st.map((c) => cl(c, st.length > 1)).join('<wbr>')}</span>`).join('');
}
