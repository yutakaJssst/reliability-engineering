#!/usr/bin/env node
// 授業スライドの元データ（JSON）から、公開用のHTMLを作る。
//   node tools/build.mjs [assurance_book_tex/lecture2026/slides のパス]
// 公開するのは学生配布用（role が answer のスライドと講師ノートを除いた版）。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(process.argv[2] || path.join(root, '../assurance_book_tex/lecture2026/slides'));
const BOOK_URL = 'https://www.coronasha.co.jp/np/isbn/9784339029598/';
const CHAPTERS = [
  ['1章', 'ディペンダビリティの基礎'],
  ['2章', '安全分析の基本手法：FTAとFMEA'],
  ['3章', '安全分析手法STAMP/STPA'],
  ['4章', 'モデルベースシステムズエンジニアリング'],
  ['5章', 'アシュアランスケースとD-Caseによる合意形成'],
  ['6章', '総合演習：自動運転システムの安全性分析と保証'],
  ['7章', 'まとめと今後の展望'],
];

// ---------- 元データ ----------
const imgMap = new Function('return ' + fs.readFileSync(path.join(src, 'lecture_renderer.mjs'), 'utf8').match(/const imgMap=(\{.*?\});/s)[1])();
function loadLecture(nn) {
  const student = path.join(src, 'lectures', `lec${nn}_student.json`);
  const common = path.join(src, 'lectures', `lec${nn}.json`);
  if (!fs.existsSync(common)) return null;
  const data = JSON.parse(fs.readFileSync(fs.existsSync(student) ? student : common, 'utf8'));
  return data.filter(d => d.role !== 'answer');
}
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < b.length;) { // JPEG: SOFn を探す
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  throw Error('size: ' + file);
}
const usedImages = new Set();

// ---------- 文字 ----------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = s => esc(s).replace(/https?:\/\/[^\s<>（）「」、。]+/g, u => `<a href="${u}">${u}</a>`).replace(/\n/g, '<br>');
// **太字**、{m:補足}、{h:強調}、{t|b|r|p|g|o:色つき太字}
function fmt(t) {
  return String(t).split(/(\*\*.+?\*\*|\{[a-z]:.+?\})/g).filter(Boolean).map(x => {
    if (x.startsWith('**') && x.endsWith('**')) return `<b>${inline(x.slice(2, -2))}</b>`;
    if (/^\{[a-z]:/.test(x)) {
      const k = x[1], body = inline(x.slice(3, -1));
      return k === 'm' ? `<span class="c-m">${body}</span>` : `<b class="c-${k === 'h' ? 't' : k}">${body}</b>`;
    }
    return inline(x);
  }).join('');
}
const plain = t => String(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\{[a-z]:(.+?)\}/g, '$1');
const arr = v => Array.isArray(v) ? v : [v];
const sz = (n, d) => ` style="--s:${n || d}"`;

// ---------- 図（ノードと矢印） ----------
let svgId = 0;
function diagram(d, title) {
  const id = 'm' + (++svgId), nodes = {}, lh = 1.42, out = [];
  const lines = (text, cx, top, size, o = {}) => text.split('\n').map((l, i) =>
    `<text x="${cx}" y="${(top + (i + 0.5) * size * lh + size * 0.35).toFixed(1)}" font-size="${size}" text-anchor="${o.anchor || 'middle'}" fill="${o.fill || '#333'}"${o.bold ? ' font-weight="700"' : ''}>${esc(l)}</text>`).join('');
  const colors = new Set(['#333']);
  for (const n of d.nodes) {
    nodes[n.id] = n;
    const size = n.size || 12, rows = (n.text || '').split('\n').length;
    out.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="${n.fill || '#fff'}" stroke="${n.color || '#333'}"/>`);
    if (n.text) out.push(lines(n.text, n.x + n.w / 2, n.y + (n.h - rows * size * lh) / 2, size, {bold: n.bold}));
  }
  const side = (n, s) => s === 'right' ? [n.x + n.w, n.y + n.h / 2] : s === 'left' ? [n.x, n.y + n.h / 2] : s === 'top' ? [n.x + n.w / 2, n.y] : [n.x + n.w / 2, n.y + n.h];
  const vertical = s => s === 'top' || s === 'bottom';
  const block = (o, color) => {
    const anchor = o.align === 'center' ? 'middle' : o.align === 'right' ? 'end' : 'start';
    const x = o.align === 'center' ? o.x + (o.w || 150) / 2 : o.align === 'right' ? o.x + (o.w || 150) : o.x;
    return lines(o.label ?? o.text, x, o.y, o.size || (o.label != null ? 10.5 : 11), {anchor, fill: color});
  };
  for (const e of d.edges) {
    const fs_ = e.fromSide || 'bottom', ts = e.toSide || 'top', color = e.color || '#333';
    const [fx, fy] = side(nodes[e.from], fs_), [tx, ty] = side(nodes[e.to], ts);
    colors.add(color);
    let pts = [[fx, fy], [tx, ty]];
    if (e.kind === 'elbow') {
      if (vertical(fs_) && !vertical(ts)) pts = [[fx, fy], [fx, ty], [tx, ty]];
      else if (!vertical(fs_) && vertical(ts)) pts = [[fx, fy], [tx, fy], [tx, ty]];
      else if (vertical(fs_)) pts = [[fx, fy], [fx, (fy + ty) / 2], [tx, (fy + ty) / 2], [tx, ty]];
      else pts = [[fx, fy], [(fx + tx) / 2, fy], [(fx + tx) / 2, ty], [tx, ty]];
    }
    out.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="1.3"${e.dashed ? ' stroke-dasharray="5 4"' : ''} marker-end="url(#${id}-${color.slice(1)})"/>`);
    if (e.label) out.push(block(e, color));
  }
  for (const l of d.labels || []) out.push(block(l, l.color || '#777'));
  const defs = [...colors].map(c => `<marker id="${id}-${c.slice(1)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="${c}"/></marker>`).join('');
  return `<svg class="dg" viewBox="0 0 ${d.width} ${d.height}" role="img" aria-label="${esc(title)}の図"><defs>${defs}</defs>${out.join('')}</svg>`;
}

// ---------- ブロック ----------
// w は使える幅（スライド全体を720としたときの値）。画像の大きさを元のPPTXと同じ規則で決めるために持ち回る。
function blocks(bs, w, title) {
  return bs.map(b => {
    const [k, v] = b;
    switch (k) {
      case 'h2': return `<h3 class="h2">${fmt(v)}</h3>`;
      case 'h3': return `<h4 class="h3">${fmt(v)}</h4>`;
      case 'p': return `<div class="p"${sz(b[2], 13)}>${arr(v).map(t => `<p>${fmt(t)}</p>`).join('')}</div>`;
      case 'ul': case 'ol': return `<${k} class="l"${sz(b[2], 13)}>${arr(v).map(t => `<li>${fmt(t)}</li>`).join('')}</${k}>`;
      case 'note': case 'quote': case 'warn': return `<div class="box ${k}"${sz(b[2], 11.5)}>${arr(v).map(t => `<p>${fmt(t)}</p>`).join('')}</div>`;
      case 'big': return `<div class="big">${arr(v).map(t => `<p>${fmt(t)}</p>`).join('')}</div>`;
      case 'badge': return `<div class="badge"><span>${fmt(v)}</span><b>${fmt(b[2])}</b></div>`;
      case 'space': return `<div style="height:calc(${v}*var(--u))"></div>`;
      case 'flow': return `<div class="flow"${sz(b[2], 11.5)}>${v.map(st => st[0] === 'step'
        ? `<div class="step"${st[3] ? ` style="border-color:${st[3]}"` : ''}><b>${fmt(st[1])}</b><br>${fmt(st[2])}</div>`
        : `<div class="arr">${fmt(st[1])}</div>`).join('')}</div>`;
      case 'img': {
        const file = imgMap[v];
        if (!file) throw Error('image: ' + v);
        usedImages.add(file);
        const [pw, ph] = imageSize(path.join(src, 'img', file));
        let iw = Math.min(b[2] || w, w), ih = iw * ph / pw;
        if (b[3] && ih > b[3]) { iw *= b[3] / ih; ih = b[3]; }
        return `<div class="im" style="--w:${iw.toFixed(1)};--h:${ih.toFixed(1)}"><img src="img/${file}" alt="${esc(title)}の図" loading="lazy"></div>`;
      }
      case 'cols': {
        const r = b[3] || [1, 1], lw = (w - 20) * r[0] / (r[0] + r[1]), rw = w - 20 - lw;
        const shrink = JSON.stringify(b).includes('"img"') ? ' has-img' : '';
        return `<div class="cols${shrink}"><div class="col" style="flex:${r[0]} 1 0">${blocks(v, lw, title)}</div><div class="col" style="flex:${r[1]} 1 0">${blocks(b[2], rw, title)}</div></div>`;
      }
      case 'cards': {
        const cw = (w - 16 * (v.length - 1)) / v.length;
        return `<div class="cards">${v.map(c => `<div class="card"><h4 class="h3">${fmt(c[0])}</h4>${blocks(c[1], cw - 22, title)}</div>`).join('')}</div>`;
      }
      case 'table': {
        const [, headers, rows, cws, size] = b, total = cws.reduce((a, c) => a + c, 0);
        return `<table class="t"${sz(size, 10.5)}><colgroup>${cws.map(c => `<col style="width:${(100 * c / total).toFixed(2)}%">`).join('')}</colgroup>`
          + `<thead><tr>${headers.map(h => `<th>${fmt(h)}</th>`).join('')}</tr></thead>`
          + `<tbody>${rows.map(r => `<tr>${r.map(c => `<td>${fmt(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      }
      case 'diagram': return diagram(v, title);
      default: throw Error('Unsupported block ' + k);
    }
  }).join('');
}

function slide(d, n, total) {
  let cls = 'slide', inner;
  if (d.type === 'title') {
    cls += ' k-title';
    inner = `<h2 class="tt">${fmt(d.title)}</h2><p class="ts">${fmt(d.subtitle)}</p><div class="ti">${(d.info || []).map(t => `<p>${fmt(t)}</p>`).join('')}</div>`;
  } else if (d.type === 'section') {
    cls += ' k-section';
    inner = `<h2 class="sect">${fmt(d.title)}</h2>${d.sub ? `<p class="ss">${fmt(d.sub)}</p>` : ''}`;
  } else {
    if (d.style) cls += ' k-' + d.style;
    inner = `<h2 class="st">${fmt(d.title)}</h2><div class="body">${blocks(d.blocks || [], 652, plain(d.title))}</div>`;
  }
  return `<section class="${cls}" id="s${n}" aria-label="${n} / ${total}"><div class="stage">${inner}<div class="foot"><span>信頼性工学 2026 ｜ matsulab</span><span>${n}</span></div></div></section>`
    + (d.studentNotes ? `<p class="src">${inline(d.studentNotes)}</p>` : '');
}

// ---------- ページ ----------
const lectures = [];
for (let i = 1; i <= 13; i++) {
  const nn = String(i).padStart(2, '0'), data = loadLecture(nn);
  if (!data) continue;
  const t = data[0];
  lectures.push({no: i, nn, data, subtitle: t.subtitle, date: (t.info || []).at(-1) || ''});
}

fs.mkdirSync(path.join(root, 'slides/img'), {recursive: true});
lectures.forEach((lec, idx) => {
  const total = lec.data.length, prev = lectures[idx - 1], next = lectures[idx + 1];
  const name = `第${lec.no}回 ${plain(lec.subtitle)}`;
  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}｜信頼性工学 2026</title>
<link rel="stylesheet" href="deck.css">
</head>
<body>
<header class="bar">
  <a class="home" href="../">信頼性工学 2026</a>
  <h1>${esc(name)}</h1>
  <span class="meta">${esc(lec.date)}・${total}枚</span>
  <button type="button" id="present">発表モード</button>
</header>
<main class="deck">
${lec.data.map((d, i) => slide(d, i + 1, total)).join('\n')}
</main>
<nav class="pager">
  ${prev ? `<a href="lec${prev.nn}.html">← 第${prev.no}回 ${esc(plain(prev.subtitle))}</a>` : '<span></span>'}
  <a href="../">一覧へ</a>
  ${next ? `<a href="lec${next.nn}.html">第${next.no}回 ${esc(plain(next.subtitle))} →</a>` : '<span></span>'}
</nav>
<button type="button" id="exit" aria-label="発表モードを終了">終了</button>
<script src="deck.js"></script>
</body>
</html>
`;
  fs.writeFileSync(path.join(root, 'slides', `lec${lec.nn}.html`), html);
});
usedImages.add(imgMap.bookCover);
for (const f of usedImages) fs.copyFileSync(path.join(src, 'img', f), path.join(root, 'slides/img', f));

// 授業予定は第1回の「授業スケジュール」の表から取る。
const schedule = lectures[0].data.filter(d => d.title.startsWith('授業スケジュール'))
  .flatMap(d => d.blocks.filter(b => b[0] === 'table').flatMap(b => b[2]));
const rows = schedule.map(([no, date, theme, chapter, form]) => {
  const lec = lectures.find(l => String(l.no) === no);
  return `<tr><td>${esc(no)}</td><td>${esc(date)}</td><td>${lec ? `<a href="slides/lec${lec.nn}.html">${esc(plain(lec.subtitle))}</a>` : esc(theme)}</td><td>${esc(chapter)}</td><td>${esc(form)}</td><td>${lec ? `${lec.data.length}枚` : '—'}</td></tr>`;
}).join('\n        ');
const chapterRows = CHAPTERS.map(([c, t]) => {
  const nos = schedule.filter(r => r[3] === c).map(r => r[0]);
  return `<tr><td>${c}</td><td>${esc(t)}</td><td>${nos.length ? `第${nos[0]}${nos.length > 1 ? '〜' + nos.at(-1) : ''}回` : '—'}</td></tr>`;
}).join('\n        ');

const index = fs.readFileSync(path.join(root, 'tools/index.template.html'), 'utf8')
  .replace('<!--LECTURES-->', rows).replace('<!--CHAPTERS-->', chapterRows).replaceAll('{{BOOK_URL}}', BOOK_URL);
fs.writeFileSync(path.join(root, 'index.html'), index);
console.log(lectures.map(l => `第${l.no}回 ${l.data.length}枚`).join('、'), `／画像 ${usedImages.size}点`);
