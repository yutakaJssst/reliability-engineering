#!/usr/bin/env node
// 授業スライドの元データ（JSON）から、公開用のHTMLを作る。
//   node tools/build.mjs [assurance_book_tex/lecture2026/slides のパス]
//   MAX_LECTURE=12 node tools/build.mjs   # 公開する最終回を指定（既定: 13）
// 公開するのは学生配布用（role が answer のスライドと講師ノートを除いた版）。
// 外部再配布不可の図・授業内限定URL・受講生個人名は公開版から自動的に除外・匿名化する。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(process.argv[2] || path.join(root, '../assurance_book_tex/lecture2026/slides'));
const MAX_LECTURE = Number(process.env.MAX_LECTURE || 13);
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

// 授業内限定（外部再配布不可）の図：公開リポジトリにはコピーせず代替枠を出す。
const RESTRICTED_IMAGES = {
  heptaSubsystem: 'HEPTA-SAT サブシステム構成図（山﨑研究室提供・授業内限定資料のため公開版では非掲載）',
  heptaComponent: 'HEPTA-SAT 機器レベルの構成図（山﨑研究室提供・授業内限定資料のため公開版では非掲載）',
};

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
// 公開版での匿名化・授業内限定URLの省略
function sanitizePublic(s) {
  return String(s)
    .replace(/\{[a-z]:https:\/\/miro\.com\/app\/board\/[^\s}]+\}/g, '{m:（授業内限定URLのため公開版では省略）}')
    .replace(/https:\/\/miro\.com\/app\/board\/[^\s<>（）「」、。}]+/g, '（授業内限定URLのため公開版では省略）')
    .replace(/（アドバイザ：郷路さん）/g, '（アドバイザ：山﨑研究室の受講生）')
    .replace(/アドバイザ：郷路さん/g, 'アドバイザ（山﨑研究室の受講生）')
    .replace(/航空宇宙工学専攻（山﨑研究室）の郷路さん/g, '航空宇宙工学専攻（山﨑研究室）の受講生')
    .replace(/アドバイザ講評の観点（郷路さん）/g, 'アドバイザ講評の観点')
    .replace(/アドバイザ（郷路さん）/g, 'アドバイザ')
    .replace(/アドバイザの郷路さん/g, 'アドバイザ')
    .replace(/（郷路さん）/g, '（アドバイザ）')
    .replace(/郷路さん/g, 'アドバイザ');
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = s => esc(s).replace(/https?:\/\/[^\s<>（）「」、。]+/g, u => `<a href="${u}">${u}</a>`).replace(/\n/g, '<br>');
// **太字**、{m:補足}、{h:強調}、{t|b|r|p|g|o:色つき太字}
function fmt(t) {
  return sanitizePublic(t).split(/(\*\*.+?\*\*|\{[a-z]:.+?\})/g).filter(Boolean).map(x => {
    if (x.startsWith('**') && x.endsWith('**')) return `<b>${inline(x.slice(2, -2))}</b>`;
    if (/^\{[a-z]:/.test(x)) {
      const k = x[1], body = inline(x.slice(3, -1));
      return k === 'm' ? `<span class="c-m">${body}</span>` : `<b class="c-${k === 'h' ? 't' : k}">${body}</b>`;
    }
    return inline(x);
  }).join('');
}
const plain = t => sanitizePublic(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\{[a-z]:(.+?)\}/g, '$1');
const arr = v => Array.isArray(v) ? v : [v];
const sz = (n, d) => ` style="--s:${n || d}"`;

// ---------- 図（ノードと矢印） ----------
let svgId = 0;
function svgTextSpans(line, baseBold) {
  return sanitizePublic(line).split(/(\*\*.+?\*\*)/g).filter(Boolean).map(seg => {
    if (seg.startsWith('**') && seg.endsWith('**')) return `<tspan font-weight="700">${esc(seg.slice(2, -2))}</tspan>`;
    return baseBold ? `<tspan font-weight="700">${esc(seg)}</tspan>` : esc(seg);
  }).join('');
}
function diamondPoly(P, Q, size, color) {
  const L = {sm: 7, med: 9, lg: 11}[size] || 11, W = L * 0.6;
  const dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, vx = -uy, vy = ux;
  const p1 = [P[0], P[1]];
  const p2 = [P[0] + ux * L / 2 + vx * W / 2, P[1] + uy * L / 2 + vy * W / 2];
  const p3 = [P[0] + ux * L, P[1] + uy * L];
  const p4 = [P[0] + ux * L / 2 - vx * W / 2, P[1] + uy * L / 2 - vy * W / 2];
  return `<polygon points="${[p1, p2, p3, p4].map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="${color}" stroke="${color}" stroke-width="0.8"/>`;
}
function hollowTriPoly(P, Q, size, color) {
  const L = {sm: 8, med: 10, lg: 12}[size] || 10, W = L * 0.9;
  const dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, vx = -uy, vy = ux;
  const tip = [Q[0], Q[1]];
  const b1 = [Q[0] - ux * L + vx * W / 2, Q[1] - uy * L + vy * W / 2];
  const b2 = [Q[0] - ux * L - vx * W / 2, Q[1] - uy * L - vy * W / 2];
  return `<polygon points="${[tip, b1, b2].map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="#fff" stroke="${color}" stroke-width="1.2"/>`;
}
function diagram(d, title) {
  const id = 'm' + (++svgId), nodes = {}, out = [];
  const lines = (text, cx, top, size, o = {}) => {
    const lh = o.lh || 1.42;
    return String(text).split('\n').map((l, i) =>
      `<text x="${cx.toFixed(1)}" y="${(top + (i + 0.5) * size * lh + size * 0.35).toFixed(1)}" font-size="${size}" text-anchor="${o.anchor || 'middle'}" fill="${o.fill || '#333'}">${svgTextSpans(l, o.bold)}</text>`).join('');
  };
  const markers = new Map();
  const markerId = (kind, color, size, dir) => {
    const k = `${kind}-${color.slice(1)}-${size}-${dir}`;
    if (!markers.has(k)) markers.set(k, {id: `${id}-${k}`, kind, color, size, dir});
    return `${id}-${k}`;
  };
  for (const n of d.nodes) {
    nodes[n.id] = n;
    const fill = n.fill || '#fff', stroke = n.color || '#333', shape = n.shape || 'rect';
    if (!(fill === 'none' && stroke === 'none')) {
      const sw = stroke === 'none' ? 0 : 1.1;
      if (shape === 'ellipse') {
        out.push(`<ellipse cx="${(n.x + n.w / 2).toFixed(1)}" cy="${(n.y + n.h / 2).toFixed(1)}" rx="${(n.w / 2).toFixed(1)}" ry="${(n.h / 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
      } else if (shape === 'parallelogram') {
        const sk = 0.25 * Math.min(n.w, n.h);
        const pts = [[n.x + sk, n.y], [n.x + n.w, n.y], [n.x + n.w - sk, n.y + n.h], [n.x, n.y + n.h]];
        out.push(`<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
      } else if (shape === 'roundRect') {
        const rx = Math.min(10, n.h / 2, n.w / 4);
        out.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${rx.toFixed(1)}" ry="${rx.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
      } else {
        out.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
      }
    }
    if (n.text) {
      const size = n.size || 12, rows = n.text.split('\n').length;
      const mid = (n.valign || d.valign) === 'middle';
      const lh = mid ? 1.28 : 1.38;
      out.push(lines(n.text, n.x + n.w / 2, n.y + (n.h - rows * size * lh) / 2, size, {bold: n.bold, lh}));
    }
    if (n.undeveloped) {
      const D = 11, cx = n.x + n.w / 2, top = n.y + n.h;
      const pts = [[cx, top], [cx + D * 0.6, top + D / 2], [cx, top + D], [cx - D * 0.6, top + D / 2]];
      out.push(`<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="#fff" stroke="${stroke === 'none' ? '#333' : stroke}" stroke-width="1.1"/>`);
    }
    if (n.mark) {
      out.push(`<text x="${(n.x + n.w + 2).toFixed(1)}" y="${(n.y + n.h - 2).toFixed(1)}" font-size="11" font-weight="700" fill="#333">${esc(n.mark)}</text>`);
    }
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
    const head = e.head || 'none', tail = e.tail || 'triangle';
    const hs = e.headSize || 'sm', ts_ = e.tailSize || 'sm';
    let pts = [[fx, fy], [tx, ty]];
    if (e.kind === 'elbow') {
      if (vertical(fs_) && !vertical(ts)) pts = [[fx, fy], [fx, ty], [tx, ty]];
      else if (!vertical(fs_) && vertical(ts)) pts = [[fx, fy], [tx, fy], [tx, ty]];
      else if (vertical(fs_)) pts = [[fx, fy], [fx, (fy + ty) / 2], [tx, (fy + ty) / 2], [tx, ty]];
      else pts = [[fx, fy], [(fx + tx) / 2, fy], [(fx + tx) / 2, ty], [tx, ty]];
    }
    let attrs = '';
    if (head !== 'none' && head !== 'diamond') attrs += ` marker-start="url(#${markerId(head, color, hs, 'start')})"`;
    if (tail !== 'none' && tail !== 'diamond' && tail !== 'hollow') attrs += ` marker-end="url(#${markerId(tail, color, ts_, 'end')})"`;
    out.push(`<polyline points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="1.3"${e.dashed ? ' stroke-dasharray="5 4"' : ''}${attrs}/>`);
    if (head === 'diamond') out.push(diamondPoly(pts[0], pts[1], hs, color));
    if (tail === 'diamond') out.push(diamondPoly(pts.at(-1), pts.at(-2), ts_, color));
    if (tail === 'hollow') out.push(hollowTriPoly(pts.at(-2), pts.at(-1), ts_, color));
    if (e.label) out.push(block(e, color));
  }
  for (const l of d.labels || []) out.push(block(l, l.color || '#777'));
  const defs = [...markers.values()].map(m => {
    const s = {sm: 6.5, med: 8, lg: 9.5}[m.size] || 7;
    const orient = m.dir === 'start' ? 'auto-start-reverse' : 'auto';
    if (m.kind === 'arrow') {
      return `<marker id="${m.id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="${s}" markerHeight="${s}" orient="${orient}"><path d="M1,1.5L8.5,5L1,8.5" fill="none" stroke="${m.color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
    }
    return `<marker id="${m.id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${s}" markerHeight="${s}" orient="${orient}"><path d="M0,0L10,5L0,10z" fill="${m.color}"/></marker>`;
  }).join('');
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
        if (RESTRICTED_IMAGES[v]) {
          return `<div class="im-omitted" role="note">${esc(RESTRICTED_IMAGES[v])}</div>`;
        }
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
    + (d.studentNotes ? `<p class="src">${inline(sanitizePublic(d.studentNotes))}</p>` : '');
}

// ---------- ページ ----------
const lectures = [];
const upcomingSubtitles = {};
for (let i = 1; i <= 13; i++) {
  const nn = String(i).padStart(2, '0'), data = loadLecture(nn);
  if (!data) continue;
  const t = data[0];
  if (i <= MAX_LECTURE) {
    lectures.push({no: i, nn, data, subtitle: t.subtitle, date: (t.info || []).at(-1) || ''});
  } else {
    upcomingSubtitles[String(i)] = plain(t.subtitle);
  }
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

// 補助資料：HEPTA-SAT シミュレーター チュートリアル（解答スライド・講師ノート除外）
let tutorialSummary = '';
const simTutFile = path.join(src, 'lectures', 'sim_tutorial.json');
if (fs.existsSync(simTutFile)) {
  const tutData = JSON.parse(fs.readFileSync(simTutFile, 'utf8')).filter(d => d.role !== 'answer');
  const total = tutData.length, t = tutData[0];
  const name = plain(t.subtitle);
  const meta = (t.info || []).at(-1) || '';
  const tutHtml = `<!DOCTYPE html>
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
  <span class="meta">${esc(meta)}・${total}枚</span>
  <button type="button" id="present">発表モード</button>
</header>
<main class="deck">
${tutData.map((d, i) => slide(d, i + 1, total)).join('\n')}
</main>
<nav class="pager">
  <a href="../simulator.html">HEPTA-SAT シミュレーターを開く</a>
  <a href="../">一覧へ</a>
  <span></span>
</nav>
<button type="button" id="exit" aria-label="発表モードを終了">終了</button>
<script src="deck.js"></script>
</body>
</html>
`;
  fs.writeFileSync(path.join(root, 'slides', 'sim_tutorial.html'), tutHtml);
  tutorialSummary = `、シミュレーター手引き ${total}枚`;
}

usedImages.add(imgMap.bookCover);
for (const f of usedImages) fs.copyFileSync(path.join(src, 'img', f), path.join(root, 'slides/img', f));

// 授業予定は第1回の「授業スケジュール」の表から取る。
const schedule = lectures[0].data.filter(d => d.title.startsWith('授業スケジュール'))
  .flatMap(d => d.blocks.filter(b => b[0] === 'table').flatMap(b => b[2]));
const rows = schedule.map(([no, date, theme, chapter, form]) => {
  const lec = lectures.find(l => String(l.no) === no);
  const actualForm = lec && lec.date.includes('オンデマンド') ? 'オンデマンド' : form;
  const displayTheme = lec ? `<a href="slides/lec${lec.nn}.html">${esc(plain(lec.subtitle))}</a>` : esc(upcomingSubtitles[no] || theme);
  return `<tr><td>${esc(no)}</td><td>${esc(date)}</td><td>${displayTheme}</td><td>${esc(chapter)}</td><td>${esc(actualForm)}</td><td>${lec ? `${lec.data.length}枚` : '—'}</td></tr>`;
}).join('\n        ');
const chapterRows = CHAPTERS.map(([c, t]) => {
  const nos = schedule.filter(r => r[3] === c).map(r => r[0]);
  return `<tr><td>${c}</td><td>${esc(t)}</td><td>${nos.length ? `第${nos[0]}${nos.length > 1 ? '〜' + nos.at(-1) : ''}回` : '—'}</td></tr>`;
}).join('\n        ');

const index = fs.readFileSync(path.join(root, 'tools/index.template.html'), 'utf8')
  .replace('<!--LECTURES-->', rows).replace('<!--CHAPTERS-->', chapterRows).replaceAll('{{BOOK_URL}}', BOOK_URL);
fs.writeFileSync(path.join(root, 'index.html'), index);
console.log(lectures.map(l => `第${l.no}回 ${l.data.length}枚`).join('、') + tutorialSummary, `／画像 ${usedImages.size}点`);
