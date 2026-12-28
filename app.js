const $ = s => document.querySelector(s);
const lock = $('#lock'), pad = $('#pad'), menu = $('#menu');
const defaults = {dir:'back', input:false, black:false, fixed:5, font:'-apple-system,system-ui,sans-serif',
  weight:600, color:'#ffffff', timeY:13, size:25, stretch:1, dateY:9, dateSize:5,
  bandTop:0, bandBot:34, zoom:1, ox:0, oy:0};
let S = {...defaults};
try { Object.assign(S, JSON.parse(localStorage.getItem('reloj') || '{}')); } catch {}

let offset = 0;          // minutos de diferencia con la hora real
let shown = null;        // minuto mostrado durante la animación
let armed = true;        // el siguiente toque lanza el truco
let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const nowMin = () => Math.floor(Date.now() / 60000);

const h12 = new Intl.DateTimeFormat(undefined, {hour:'numeric'}).resolvedOptions().hour12;
const dateFmt = new Intl.DateTimeFormat(navigator.language, {weekday:'long', day:'numeric', month:'long'});

function render() {
  const d = new Date((shown ?? nowMin() + offset) * 60000);
  const h = h12 ? d.getHours() % 12 || 12 : d.getHours();
  $('#time').textContent = `${h}:${String(d.getMinutes()).padStart(2, '0')}`;
  $('#date').textContent = dateFmt.format(d);
}

function style() {
  const t = $('#time').style, f = $('#date').style;
  t.fontFamily = f.fontFamily = S.font;
  t.color = f.color = S.color;
  t.fontWeight = S.weight;
  t.top = S.timeY + '%'; t.fontSize = S.size + 'vw'; t.transform = `scaleY(${S.stretch})`;
  f.top = S.dateY + '%'; f.fontSize = S.dateSize + 'vw'; f.fontWeight = 600;
}

// Vuelve al estado inicial, como recién abierta
function reset() {
  timers.forEach(clearTimeout); timers = [];
  shown = null;
  menu.hidden = true; $('#edit').hidden = $('#grab').hidden = $('#tip').hidden = $('#band').hidden = true; $('#ref').hidden = true;
  pad.hidden = !S.input;
  pad.classList.remove('black');
  if (S.input) {
    offset = 0; armed = false;
    if (S.black) later(() => pad.classList.add('black'), 2000);
  } else start(S.fixed);
  render();
}

function start(n) {
  offset = (S.dir === 'back' ? 1 : -1) * n;
  armed = true;
  pad.hidden = true;
  render();
}

// Espera 3 s y va minuto a minuto hasta la hora real de ese momento
function travel() {
  armed = false;
  later(() => {
    shown = nowMin() + offset;
    const step = Math.max(60, Math.min(500, 4000 / Math.abs(offset || 1)));
    const tick = () => {
      const diff = shown - nowMin();
      if (!diff) { offset = 0; shown = null; render(); return; }
      shown -= Math.sign(diff);
      render();
      later(tick, step);
    };
    tick();
  }, 3000);
}

function openMenu() {
  timers.forEach(clearTimeout); timers = [];
  offset = 0; shown = null; armed = false;
  pad.hidden = true; menu.hidden = false; $('#hint').hidden = true;
  render();
}

/* Gestos: un dedo = toque, dos dedos hacia abajo = menú oculto */
const pts = new Map();
let fingers = 0, moved = 0, drop = 0;
for (const el of [lock, pad]) {
  el.addEventListener('pointerdown', e => {
    if (!pts.size) fingers = moved = drop = 0;
    pts.set(e.pointerId, {x:e.clientX, y:e.clientY, t:e.target});
    fingers = Math.max(fingers, pts.size);
  });
  el.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    moved = Math.max(moved, Math.hypot(e.clientX - p.x, e.clientY - p.y));
    drop = Math.max(drop, e.clientY - p.y);
    if (fingers >= 2 && drop > 70) { pts.clear(); openMenu(); }
  });
  el.addEventListener('pointerup', e => {
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (!p || pts.size || fingers !== 1 || moved > 25 || !menu.hidden) return;
    if (!pad.hidden) { if (p.t.dataset.n) start(+p.t.dataset.n); }
    else if (armed && offset) travel();
  });
  el.addEventListener('pointercancel', e => pts.delete(e.pointerId));
}
document.addEventListener('touchmove', e => { if (!menu.contains(e.target)) e.preventDefault(); }, {passive:false});
document.addEventListener('keydown', e => { if (e.key === 's') openMenu(); });   // para probar en ordenador

/* Imágenes en IndexedDB (no caben bien en localStorage) */
const db = new Promise((ok, ko) => {
  const r = indexedDB.open('reloj', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('img');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
const store = async mode => (await db).transaction('img', mode).objectStore('img');

/* Menú */
const status = t => { $('#status').textContent = t; };
document.querySelectorAll('[data-img]').forEach(i => i.onchange = async () => {
  const file = i.files[0];
  if (!file) return;
  try {
    status('Cargando foto…');
    await loadImage(i.dataset.img, file);
    try { (await store('readwrite')).put(file, i.dataset.img); }
    catch { alert('La foto se usará ahora, pero no se ha podido guardar.'); }
    if (imgs.ref && imgs.wall) {
      status('Montando el fondo, espera unos segundos…');
      await new Promise(ok => setTimeout(ok, 100)); // deja que se vea el aviso
      auto(); compose();
      status('✓ Fondo montado. Vuelve con la flecha.');
    } else {
      compose();
      status('Foto cargada. Falta la otra.');
    }
  } catch (e) { status('Error con la foto: ' + e.message); }
  i.value = '';
});
const syncInputs = () => document.querySelectorAll('[data-s]').forEach(el => {
  el[el.type === 'checkbox' ? 'checked' : 'value'] = S[el.dataset.s];
});
syncInputs();
document.querySelectorAll('[data-s]').forEach(el => {
  const k = el.dataset.s, check = el.type === 'checkbox';
  el.oninput = () => {
    S[k] = check ? el.checked : typeof defaults[k] === 'number' ? Math.abs(+el.value) : el.value;
    // Black necesita Input Mode
    if (k === 'black' && S.black) S.input = $('[data-s=input]').checked = true;
    if (k === 'input' && !S.input) S.black = $('[data-s=black]').checked = false;
    try { localStorage.setItem('reloj', JSON.stringify(S)); } catch {}
    style();
  };
});
$('#done').onclick = reset;

// Cada vez que se vuelve a la app, empieza de cero (salvo si estás en ajustes)
document.addEventListener('visibilitychange', () => { if (!document.hidden && menu.hidden && $('#edit').hidden) reset(); });
setInterval(render, 250);
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
style();
reset();
