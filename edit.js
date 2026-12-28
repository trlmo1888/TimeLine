/* Montaje automático del fondo y editor visual */
const imgs = {};
const wall = $('#wall');
const iOS = /iP(hone|ad|od)/.test(navigator.userAgent);
const save = () => { try { localStorage.setItem('reloj', JSON.stringify(S)); } catch {} };

// Dibuja la imagen de fondo cubriendo W×H, con zoom y desplazamiento
function place(ctx, W, H, z, ox, oy) {
  const i = imgs.wall, k = Math.max(W / i.width, H / i.height) * z;
  ctx.drawImage(i, (W - i.width * k) / 2 + ox * W, (H - i.height * k) / 2 + oy * H, i.width * k, i.height * k);
}
function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', {willReadFrequently:true})];
}
function gray(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = .3 * d[i*4] + .59 * d[i*4+1] + .11 * d[i*4+2];
  return g;
}

// Busca cómo ha encuadrado el móvil el fondo y hasta dónde llegan hora y fecha
function auto() {
  const ref = imgs.ref, ratio = ref.height / ref.width, full = imgs.wall;
  const [mini, m] = canvas(390, Math.round(390 * full.height / full.width));
  m.drawImage(full, 0, 0, mini.width, mini.height);
  imgs.wall = mini;
  const sample = w => {
    const h = Math.round(w * ratio), [, a] = canvas(w, h), [, b] = canvas(w, h);
    a.drawImage(ref, 0, 0, w, h);
    const target = gray(a, w, h);
    return {w, h, diff(z, ox, oy) {
      place(b, w, h, z, ox, oy);
      const g = gray(b, w, h), d = target.map((v, i) => v - g[i]);
      // solo la parte sin reloj sirve para comparar
      const low = d.subarray(Math.round(h * .45) * w, Math.round(h * .85) * w);
      const mean = low.reduce((s, v) => s + v, 0) / low.length;
      const err = low.map(v => Math.abs(v - mean)).sort().subarray(0, low.length * .8 | 0);
      return {d, mean, score: err.reduce((s, v) => s + v, 0) / err.length};
    }};
  };
  const small = sample(48);
  let best = {score: Infinity};
  const search = (c, rz, ro, sz, so) => {
    for (let z = Math.max(1, c.z - rz); z <= c.z + rz + 1e-6; z += sz)
      for (let x = c.x - ro; x <= c.x + ro + 1e-6; x += so)
        for (let y = c.y - ro; y <= c.y + ro + 1e-6; y += so) {
          const {score} = small.diff(z, x, y);
          if (score < best.score) best = {score, z, x, y};
        }
  };
  search({z:1.25, x:0, y:0}, .25, .2, .05, .04);
  search({...best}, .04, .03, .01, .01);
  const ok = best.score < 14;
  Object.assign(S, {zoom: ok ? best.z : 1, ox: ok ? best.x : 0, oy: ok ? best.y : 0, bandTop: 0, bandBot: 34});

  if (ok) {
    const big = sample(150), {d, mean} = big.diff(S.zoom, S.ox, S.oy);
    let first = 0, last = 0;
    for (let y = Math.round(big.h * .07); y < big.h * .5; y++) {
      let n = 0;
      for (let x = 0; x < big.w; x++) if (Math.abs(d[y * big.w + x] - mean) > 30) n++;
      if (n > big.w * .04) { first ||= y; last = y; }
    }
    if (last) {
      S.bandBot = Math.min(55, last / big.h * 100 + 2);
      // En iPhone se tapa también la barra de la captura: iOS ya pone la suya
      if (!iOS) S.bandTop = Math.max(0, first / big.h * 100 - 2);
    }
  }
  imgs.wall = full;
  save(); syncInputs(); style();
  if (!ok) alert('No he podido encajar el fondo solo. Ajústalo en el editor visual.');
}

// Captura completa + franja de fondo limpio encima de la hora, con bordes difuminados
function compose() {
  const {ref, wall: bg} = imgs;
  if (!ref && !bg) return;
  const base = ref || bg, W = base.width, H = base.height;
  wall.width = W; wall.height = H; wall.hidden = false; $('#hint').hidden = true;
  const ctx = wall.getContext('2d');
  ctx.drawImage(base, 0, 0);
  if (!ref || !bg) return;
  const [c, p] = canvas(W, H);
  place(p, W, H, S.zoom, S.ox, S.oy);
  const top = H * S.bandTop / 100, bot = H * S.bandBot / 100, f = H * .02;
  const g = p.createLinearGradient(0, top - f, 0, bot + f), len = bot - top + 2 * f;
  g.addColorStop(0, '#0000'); g.addColorStop(f * 2 / len, '#000');
  g.addColorStop(1 - f * 2 / len, '#000'); g.addColorStop(1, '#0000');
  p.globalCompositeOperation = 'destination-in';
  if (top <= 0) { // sin difuminado en el borde superior
    const t = p.createLinearGradient(0, bot - f, 0, bot + f);
    t.addColorStop(0, '#000'); t.addColorStop(1, '#0000'); p.fillStyle = t;
  } else p.fillStyle = g;
  p.fillRect(0, 0, W, H);
  ctx.drawImage(c, 0, 0);
}

async function loadImage(key, blob) {
  imgs[key] = await createImageBitmap(blob);
  const p = $('#p-' + key); p.textContent = '✓ Cambiar'; p.classList.add('ok');
  if (key === 'ref') $('#ref').src = URL.createObjectURL(blob);
}

/* Editor visual */
const grab = $('#grab'), bar = $('#edit'), band = $('#band');
const touches = new Map();
let tool = 'time', queued = false;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function drawBand() {
  band.hidden = tool !== 'band' || bar.hidden;
  band.style.top = S.bandTop + '%';
  band.style.height = S.bandBot - S.bandTop + '%';
}
function refresh() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; style(); compose(); drawBand(); syncInputs(); save(); });
}
$('#openEdit').onclick = () => { menu.hidden = true; bar.hidden = grab.hidden = $('#tip').hidden = false; drawBand(); };
bar.onclick = e => {
  const t = e.target.dataset.tool;
  if (!t) return;
  if (t === 'done') { bar.hidden = grab.hidden = band.hidden = $('#tip').hidden = true; $('#ref').hidden = true; menu.hidden = false; return; }
  if (t === 'ghost') { const r = $('#ref'); r.style.opacity = .5; r.hidden = !r.hidden || !imgs.ref; return; }
  tool = t;
  bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  drawBand();
};
grab.onpointerdown = e => { grab.setPointerCapture(e.pointerId); touches.set(e.pointerId, {x:e.clientX, y:e.clientY}); };
grab.onpointerup = grab.onpointercancel = e => touches.delete(e.pointerId);
grab.onpointermove = e => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const next = {x:e.clientX, y:e.clientY};
  const dx = (next.x - p.x) / grab.clientWidth, dy = (next.y - p.y) / grab.clientHeight;
  if (touches.size === 2) { // pellizco: tamaño o zoom
    const o = [...touches].find(([id]) => id !== e.pointerId)[1];
    const k = Math.hypot(next.x - o.x, next.y - o.y) / (Math.hypot(p.x - o.x, p.y - o.y) || 1);
    if (tool === 'time') S.size = clamp(S.size * k, 12, 45);
    if (tool === 'date') S.dateSize = clamp(S.dateSize * k, 3, 8);
    if (tool === 'wall') S.zoom = clamp(S.zoom * k, 1, 2);
  } else {
    if (tool === 'time') S.timeY = clamp(S.timeY + dy * 100, 5, 45);
    if (tool === 'date') S.dateY = clamp(S.dateY + dy * 100, 3, 40);
    if (tool === 'wall') { S.ox += dx; S.oy += dy; }
    if (tool === 'band') {
      const y = next.y / grab.clientHeight * 100;
      if (Math.abs(y - S.bandTop) < Math.abs(y - S.bandBot)) S.bandTop = clamp(y, 0, S.bandBot - 5);
      else S.bandBot = clamp(y, S.bandTop + 5, 70);
    }
  }
  touches.set(e.pointerId, next);
  refresh();
};

(async () => {
  const get = async key => new Promise(async ok => {
    const r = (await store('readonly')).get(key);
    r.onsuccess = () => ok(r.result); r.onerror = () => ok();
  });
  for (const key of ['ref', 'wall']) { const b = await get(key); if (b) await loadImage(key, b); }
  compose();
})();
