import { SCENES } from '../scenes/index.js';
import { SOCKS } from '../sock/index.js';
import { SHOES } from '../shoe/index.js';
import { LOOKS } from '../env/looks.js';
import { POSES } from '../foot/toes.js';
import { FLUIDS } from '../fx/soak.js';
import { GEL_STYLES } from '../fx/gel.js';
import { FOAM_MODES } from '../fx/foam.js';
import { STOCKING_TINTS } from '../materials/index.js';
import { TOOLS } from '../interact/tools.js';

const $ = (s) => document.querySelector(s);
const COMBOS = Object.keys(SHOES).filter((k) => k !== 'none').flatMap((shoe) => ['thin', 'thick', 'bare'].map((foot) => ({ shoe, foot })));
const buttons = (g, list) => g && g.replaceChildren(...list.map(([v, name]) => Object.assign(document.createElement('button'), { textContent: name, value: v })));

/** Controls. Rows are filled from the scene, sock, shoe and tactile registries. */
export function makePanel({ S, set, scene, act, stat, stage, tools }) {
  buttons($('#scenes'), SCENES.map((s) => [s.id, s.name]));
  buttons($('[data-group=look]'), Object.entries(LOOKS).map(([k, v]) => [k, v.name]));
  const toeOpts = Object.entries(POSES).map(([k, v]) => [k, v.name]);
  if (!('wave' in POSES)) toeOpts.push(['wave', '依次']);
  toeOpts.push(['hand', '逐趾']);
  buttons($('[data-group=toes]'), toeOpts);
  buttons($('[data-group=tool]'), Object.entries(TOOLS).map(([k, v]) => [k, v.name]));
  buttons($('[data-group=medium]'), Object.entries(FLUIDS).map(([k, v]) => [k, v.name]));
  buttons($('[data-group=gel]'), Object.entries(GEL_STYLES).map(([k, v]) => [k, v.name]));
  buttons($('[data-group=substrate]'), Object.entries(FOAM_MODES).map(([k, v]) => [k, v.name]));
  buttons($('[data-group=tint]'), Object.entries(STOCKING_TINTS).map(([k, v]) => [k, v.name]));

  let shown = null;
  const slider = (name, min, put) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'range', min, max: 1, step: 0.01, value: 0 }); i.setAttribute('value', 0); i.oninput = () => { put(+i.value); if (S.toes !== 'hand') set({ toes: 'hand' }); }; l.append(name, i); return l; };
  $('#hand').append(...['拇趾', '二趾', '三趾', '四趾', '小趾'].map((n, d) => slider(n, -1, (v) => { S.toe[d] = v; })), slider('张开', 0, (v) => { S.fan = v; }));
  for (const g of document.querySelectorAll('[data-group]')) g.onclick = (e) => { const v = e.target.value; if (v) set({ [g.dataset.group]: v }); };
  for (const k of ['speed', 'slip', 'slack', 'mu', 'denier', 'fog']) { const el = $('#' + k); if (el) el.oninput = (e) => { set({ [k]: +e.target.value }); }; }
  $('#phase').oninput = (e) => { set({ phase: +e.target.value, playing: false, observe: false }); };
  $('#play').onclick = () => { S.playing = !S.playing; S.observe = false; sync(); };
  $('#observe').onclick = () => { S.playing = false; S.observe = !S.observe; sync(); };
  $('#blur').onclick = () => { S.blur = !S.blur; sync(); };
  $('#unbuckle').onclick = () => set({ open: !S.open });
  $('#snag').onclick = () => set({ runs: (S.runs + 1) % 4 });
  $('#again').onclick = () => act().again?.();
  $('#clearfx').onclick = () => { tools?.clearFx(); act().again?.(); };
  $('#steam').onclick = () => set({ steam: !S.steam });
  $('#sound').onclick = () => set({ sound: !S.sound });
  const cycle = (d) => set(COMBOS[(COMBOS.findIndex((c) => c.shoe === S.shoe && c.foot === S.foot) + d + COMBOS.length) % COMBOS.length]);
  $('#prev').onclick = () => cycle(-1); $('#next').onclick = () => cycle(1);
  $('#toggle').onclick = () => { const hidden = document.body.classList.toggle('immersive'); $('#toggle').textContent = hidden ? '控制台' : '隐藏'; $('#toggle').setAttribute('aria-expanded', String(!hidden)); };
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft' && !$('#prev').hidden) cycle(-1);
    else if (e.key === 'ArrowRight' && !$('#next').hidden) cycle(1);
    else if (e.key === ' ') { e.preventDefault(); $('#play').click(); }
    else if (e.key >= '1' && e.key <= '6') { const id = Object.keys(TOOLS)[+e.key - 1]; if (id) set({ tool: id }); }
  });

  function sync() {
    const d = scene(), has = (k) => d.panel.includes(k);
    if (shown !== d) {
      shown = d; document.body.dataset.scene = d.id; buttons($('[data-group=foot]'), Object.entries(SOCKS).map(([k, v]) => [k, v.name])); buttons($('[data-group=shoe]'), Object.entries(SHOES).filter(([k]) => (has('shoe-solo') ? (k !== 'none' && k !== 'rainbag') : (k !== 'none' || has('shoe-off')))).map(([k, v]) => [k, v.name])); buttons($('[data-group=cam]'), Object.entries(d.cams).map(([k, v]) => [k, v.name]));
      for (const e of document.querySelectorAll('[data-in]')) e.hidden = !e.dataset.in.split(' ').some(has); for (const e of document.querySelectorAll('[data-out]')) e.hidden = e.dataset.out.split(' ').some(has); $('#blur').hidden = !!d.flat;
    }
    for (const g of document.querySelectorAll('[data-group]')) for (const b of g.children) b.classList.toggle('on', String(S[g.dataset.group]) === b.value);
    const showMed = S.tool === 'fluid' || d.id === 'ink';
    const showGel = S.tool === 'splat';
    $('#sub-medium').hidden = !showMed;
    $('#sub-gel').hidden = !showGel;
    $('#tool-hint').textContent = TOOLS[S.tool]?.hint || '';
    document.body.dataset.tool = S.tool;
    $('#tint-row').hidden = has('grid') || has('shoe-solo') || !SOCKS[S.foot].veil;
    $('#denier').value = S.denier;
    $('#fog').value = S.fog;
    $('#fog').parentElement.hidden = !(SHOES[S.shoe].clear || SHOES[S.shoe].rainbag);
    $('#steam').textContent = S.steam ? '热气 ON' : '热气';
    $('#steam').classList.toggle('on', S.steam);
    $('#sound').textContent = S.sound ? '声音 ON' : '声音 OFF';
    $('#sound').classList.toggle('on', S.sound);
    $('#observe').textContent = S.observe ? '冻结全场' : '停步观察';
    $('#play').textContent = S.playing ? '暂停' : '播放'; $('#unbuckle').textContent = S.open ? '扣上搭扣' : '解开搭扣'; $('#unbuckle').disabled = !SHOES[S.shoe].strap; $('#slack').disabled = !SHOES[S.shoe].strap || has('shoe-solo'); $('#snag').disabled = !SOCKS[S.foot].veil || has('shoe-solo'); $('#snag').textContent = S.runs === 3 ? '换新袜' : '勾丝'; const off = S.shoe === 'none' && !has('grid'); $('#slip').disabled = off || S.fit === 'force'; $('#mu').disabled = off || S.fit === 'curve'; $('#speed').value = S.speed;
    $('#blur').textContent = `背景虚化 ${S.blur ? 'ON' : 'OFF'}`; $('#blur').classList.toggle('on', S.blur);
    const tintLabel = SOCKS[S.foot].veil && S.tint !== 'white' ? `(${STOCKING_TINTS[S.tint]?.name})` : '';
    $('#name').textContent = has('grid') ? '' : has('shoe-solo') ? `实体鞋 · ${SHOES[S.shoe].name}` : `${SOCKS[S.foot].name}${tintLabel} · ${SHOES[S.shoe].name}`;
  }
  /** section through the near shoe: insole vs. underside of the foot, true scale */
  function section(l, c = $('#section')) {
    const g = c.getContext('2d'), W = c.width, H = c.height, k = W / 0.245, X = (z) => W - (z + 0.018) * k, Y = (y) => H * 0.90 - y * k; g.clearRect(0, 0, W, H); if (!l.last) return;
    const s = l.section().filter((p) => p[0] > -0.012 && p[0] < 0.190), line = (j) => { g.beginPath(); s.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[j]))); };
    g.beginPath(); s.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); [...s].reverse().forEach((p) => g.lineTo(X(p[0]), Y(Math.min(p[1], p[2])))); g.fillStyle = '#ffb45488'; g.fill();
    g.lineWidth = W / 110; g.strokeStyle = '#8d94a3'; line(2); g.stroke(); g.strokeStyle = '#f3d9cc'; line(1); g.stroke();
  }
  function hud() {
    if (S.playing) $('#phase').value = S.phase % 1; act().hud?.(); $('#fps').textContent = `${(1000 / stage.ms).toFixed(0)} fps / ${stat.cpu.toFixed(1)} ms`; if (scene().panel.includes('grid')) return;
    const l = act().legs[0]; if (!l) return; const s = l.strap, mm = (v) => (v * 1000).toFixed(1) + ' mm'; if ($('#more').open) section(l);
    $('#gap').textContent = l.last ? mm(l.heelGap()) : '–'; $('#buckle').textContent = s ? mm(s.travel()) : '–'; $('#tension').textContent = s ? Math.round(s.tension * 100) + ' %' : '–'; const b = S.fit === 'force' && l.slipModel?.last; $('#moment').textContent = b ? `${b.open.toFixed(2)} / ${b.close.toFixed(2)} / ±${b.grip.toFixed(2)} N·m` : '–'; $('#press').textContent = l.last ? mm(l.outer.maxPen) : '–'; const t = l.toes.read(); $('#bend').textContent = `${t.toe.join(' ')}° / ${t.fold.toFixed(1)} mm`;
    const k = l.sockRead(); $('#band').textContent = k.band ? `${k.band.kPa.toFixed(1)} kPa / ${k.band.back.toFixed(1)}·${k.band.front.toFixed(1)} mm` : '–'; $('#knit').textContent = k.stretch ? `小腿 ${k.stretch.calf}% 踝 ${k.stretch.ankle}%，动作 ${k.stretch.least}~+${k.stretch.most}%` : k.wall ? `${k.wall.loose.toFixed(1)} mm，最薄 ${k.wall.least.toFixed(1)} mm` : '–';
    if ($('#more').open) { const f = l.loadRead(l.lastP); $('#sole').textContent = f.sole ? `${f.sole.kPa} kPa / ${f.sole.cm2.toFixed(0)} cm²` : '–'; $('#rim').textContent = f.rim ? `${f.rim.mm.toFixed(1)} mm / 脚背 ${f.vamp.throat.toFixed(1)}·趾 ${f.vamp.toe.toFixed(1)} mm` : '–'; }
  }
  return { sync, hud };
}
