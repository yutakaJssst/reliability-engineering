// 発表モード：F または「発表モード」で開始、←→ でページ送り、Esc で終了。
const slides = [...document.querySelectorAll('.slide')];
const body = document.body;
let cur = 0;

function show(i) {
  cur = Math.max(0, Math.min(slides.length - 1, i));
  slides.forEach((s, j) => s.classList.toggle('on', j === cur));
  history.replaceState(null, '', '#s' + (cur + 1));
}
function nearest() {
  const mid = innerHeight / 2;
  let best = 0, dist = Infinity;
  slides.forEach((s, i) => {
    const r = s.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid);
    if (d < dist) { dist = d; best = i; }
  });
  return best;
}
function enter() {
  const i = nearest();
  body.classList.add('present');
  show(i);
  document.documentElement.requestFullscreen?.().catch(() => {});
}
function exit() {
  if (!body.classList.contains('present')) return;
  body.classList.remove('present');
  if (document.fullscreenElement) document.exitFullscreen();
  slides[cur].scrollIntoView({block: 'center'});
}

document.getElementById('present').addEventListener('click', enter);
document.getElementById('exit').addEventListener('click', exit);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) exit(); });
document.addEventListener('click', e => {
  if (!body.classList.contains('present') || !e.target.closest('.slide') || e.target.closest('a')) return;
  show(cur + (e.clientX < innerWidth / 3 ? -1 : 1));
});
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!body.classList.contains('present')) {
    if (e.key === 'f' || e.key === 'F') enter();
    return;
  }
  const next = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'], prev = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];
  if (next.includes(e.key)) show(cur + 1);
  else if (prev.includes(e.key)) show(cur - 1);
  else if (e.key === 'Home') show(0);
  else if (e.key === 'End') show(slides.length - 1);
  else if (e.key === 'Escape') exit();
  else return;
  e.preventDefault();
});
