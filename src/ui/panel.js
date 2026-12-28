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
import { COMMAND_SHOES } from '../fx/wearmess.js';
import { dress } from './icons.js';
import { makeSheet, makeStrips, reveal } from './sheet.js';

const $ = (s) => document.querySelector(s);
const COMBOS = Object.keys(SHOES).filter((k) => k !== 'none').flatMap((shoe) => ['thin', 'thick', 'bare'].map((foot) => ({ shoe, foot })));
const SOLO = Object.keys(SHOES).filter((k) => k !== 'none' && k !== 'rainbag').map((shoe) => ({ shoe }));
/** a colour from the materials, linear, as CSS */
const css = (c) => `rgb(${c.map((v) => Math.round(255 * v ** (1 / 2.2))).join(' ')})`;
/** the longest label sets how many fit in a line of the panel */
const buttons = (g, list) => { g.style.setProperty('--em', Math.max(...list.map((e) => e[1].length + (e[2] ? 1.3 : 0)))); g.replaceChildren(...list.map(([value, textContent, colour]) => { const b = Object.assign(document.createElement('button'), { textContent, value }); if (colour) { b.className = 'dot'; b.style.setProperty('--dot', css(colour)); } return b; })); };
const press = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };

/** Controls. Rows are filled from the scene, sock, shoe and tactile registries. */
export function makePanel({ S, set, scene, act, stat, stage, tools, takenOff, shoeMess, commandToggleWear, commandAction, clearAllMess }) {
  buttons($('#scenes'), SCENES.filter((s) => !s.offline || s.id === S.scene).map((s) => [s.id, s.name]));
  buttons($('[data-group=look]'), Object.entries(LOOKS).map(([k, v]) => [k, v.name]));
  const toeOpts = Object.entries(POSES).map(([k, v]) => [k, v.name]);
  if (!('wave' in POSES)) toeOpts.push(['wave', '依次']);
  toeOpts.push(['hand', '逐趾']);
  buttons($('[data-group=toes]'), toeOpts);
  buttons($('[data-group=tool]'), Object.entries(TOOLS).map(([k, v]) => [k, v.name]));
  buttons($('[data-group=medium]'), Object.entries(FLUIDS).map(([k, v]) => [k, v.name, v.gelColor]));
  buttons($('[data-group=gel]'), Object.entries(GEL_STYLES).map(([k, v]) => [k, v.name, v.color]));
  buttons($('[data-group=substrate]'), Object.entries(FOAM_MODES).map(([k, v]) => [k, v.name]));
  buttons($('[data-group=tint]'), Object.entries(STOCKING_TINTS).map(([k, v]) => [k, v.name, v.color]));
  for (const b of $('[data-group=tool]').children) dress(b, b.value);
  for (const b of document.querySelectorAll('[data-icon]')) dress(b, b.dataset.icon);

  let shown = null;
  const slider = (name, min, put) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'range', min, max: 1, step: 0.01, value: 0 }); i.setAttribute('value', 0); i.oninput = () => { put(+i.value); if (S.toes !== 'hand') set({ toes: 'hand' }); }; l.append(name, i); return l; };
  $('#hand').append(...['拇趾', '二趾', '三趾', '四趾', '小趾'].map((n, d) => slider(n, -1, (v) => { S.toe[d] = v; })), slider('张开', 0, (v) => { S.fan = v; }));
  const ranges = [...document.querySelectorAll('#panel input')], print = (i) => { const v = +i.value; i.nextSibling.textContent = i.dataset.mm == null ? v.toFixed(2) : (v * 1000).toFixed(0) + ' mm'; i.style.setProperty('--at', (v - i.min) / (i.max - i.min)); };
  for (const i of ranges) { i.after(document.createElement('output')); i.addEventListener('input', () => print(i)); print(i); }
  makeStrips(); const sheet = makeSheet({ panel: $('#panel'), grip: $('#grip'), scrim: $('#scrim'), opener: $('#open-panel'), closer: $('#close-panel') });
  for (const g of document.querySelectorAll('[data-group]')) g.onclick = (e) => { const v = e.target.closest('button')?.value; if (v) set({ [g.dataset.group]: v }); };
  for (const k of ['speed', 'slip', 'slack', 'mu', 'denier', 'fog']) { const el = $('#' + k); if (el) el.oninput = (e) => { set({ [k]: +e.target.value }); }; }
  $('#phase').oninput = (e) => { set({ phase: +e.target.value, playing: false, observe: false }); };
  $('#play').onclick = () => { S.playing = !S.playing; S.observe = false; sync(); };
  $('#observe').onclick = () => { S.playing = false; S.observe = !S.observe; sync(); };
  $('#blur').onclick = () => { S.blur = !S.blur; sync(); };
  $('#unbuckle').onclick = () => set({ open: !S.open });
  $('#snag').onclick = () => set({ runs: (S.runs + 1) % 4 });
  $('#again').onclick = () => act().again?.();
  $('#clearfx').onclick = () => { tools?.clearFx(); clearAllMess?.(); act().again?.(); syncWearCmd(); };
  $('#wear-cmd').onclick = () => commandToggleWear?.();
  $('#wear-cmd-panel').onclick = () => commandToggleWear?.();
  $('#action-cmd').onclick = () => commandAction?.();
  $('#action-cmd-panel').onclick = () => commandAction?.();
  $('#steam').onclick = () => set({ steam: !S.steam });
  $('#sound').onclick = () => set({ sound: !S.sound });
  const cycle = (d) => { const solo = scene().panel.includes('shoe-solo'), list = solo ? SOLO : COMBOS; set(list[(list.findIndex((c) => c.shoe === S.shoe && (solo || c.foot === S.foot)) + d + list.length) % list.length]); };
  $('#prev').onclick = () => cycle(-1); $('#next').onclick = () => cycle(1);
  const face = (hidden) => { const t = $('#toggle'); dress(t, hidden ? 'show' : 'hide', hidden ? '控制台' : '隐藏'); t.setAttribute('aria-label', hidden ? '显示控制台' : '隐藏控制台'); t.setAttribute('aria-expanded', String(!hidden)); };
  $('#toggle').onclick = () => { sheet.close(); face(document.body.classList.toggle('immersive')); }; face(false);
  // the tool bar folds into one button that shows the tool in hand. On a phone lying on its side it starts folded, until the user decides
  const low = matchMedia('(max-height:500px)'); let folded = null;
  const foldDock = () => { const f = folded ?? low.matches, b = $('#fold-dock'); document.body.classList.toggle('dock-folded', f); dress(b, f ? S.tool : 'fold', ''); b.classList.toggle('on', f); b.setAttribute('aria-expanded', String(!f)); b.setAttribute('aria-label', f ? `展开工具栏，当前：${TOOLS[S.tool]?.name}` : '收起工具栏'); };
  $('#fold-dock').onclick = () => { folded = !document.body.classList.contains('dock-folded'); foldDock(); }; low.addEventListener('change', foldDock);
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft' && !$('#prev').hidden) cycle(-1);
    else if (e.key === 'ArrowRight' && !$('#next').hidden) cycle(1);
    else if (e.key === 'h' && !e.metaKey && !e.ctrlKey) $('#toggle').click();
    else if (e.key === ' ' && !e.target.matches(':is(button,summary):focus-visible')) { e.preventDefault(); $('#play').click(); }
    else if (e.key >= '1' && e.key <= '6') { const id = Object.keys(TOOLS)[+e.key - 1]; if (id) set({ tool: id }); }
  });

  let tool = null, scened = null, rest = 0, lastCmdText = '', lastActText = '';
  function syncWearCmd() {
    const d = scene(), has = (k) => d.panel.includes(k);
    const dockBtn = $('#wear-cmd'), panelBtn = $('#wear-cmd-panel');
    const actDock = $('#action-cmd'), actPanel = $('#action-cmd-panel');
    const isSolo = has('shoe-solo');
    const canOff = has('shoe-off');
    const activeShoe = isSolo ? S.shoe : (S.shoe === 'none' ? (takenOff?.shoeId || shoeMess?.preferredShoe || 'maryjane') : S.shoe);
    const supported = COMMAND_SHOES.has(activeShoe) && (isSolo || canOff);
    if (!supported) {
      dockBtn.hidden = true;
      panelBtn.hidden = true;
    } else {
      const wantWear = isSolo || S.shoe === 'none';
      const ml = shoeMess ? shoeMess.totalShoeMl(takenOff) : 0;
      const mlTag = ml >= 0.2 ? ` (${ml.toFixed(ml >= 10 ? 0 : 1)}ml)` : '';
      const label = (wantWear ? '命令穿上' : '命令脱下') + mlTag;
      const dirtyHighlight = ml >= 0.2;
      dockBtn.hidden = false;
      panelBtn.hidden = false;
      if (label !== lastCmdText) {
        dress(dockBtn, 'shoe', label);
        panelBtn.textContent = label;
        lastCmdText = label;
      }
      press(dockBtn, dirtyHighlight);
      press(panelBtn, dirtyHighlight);
    }

    // Secondary expressive command button: `命令踩挤` when wearing Mary Jane / Crystal Mary Jane, `命令抬脚` when unshod!
    const canAction = !isSolo && !has('grid') && d.id !== 'glass' && d.id !== 'windshield'
      && (S.shoe === 'none' || COMMAND_SHOES.has(S.shoe));
    if (!canAction) {
      actDock.hidden = true;
      actPanel.hidden = true;
    } else {
      const aLabel = S.shoe === 'none' ? '命令抬脚' : '命令踩挤';
      const ml = shoeMess ? Math.max(shoeMess.totalShoeMl(takenOff), shoeMess.totalFootMl()) : 0;
      actDock.hidden = false;
      actPanel.hidden = false;
      if (aLabel !== lastActText) {
        dress(actDock, 'spark', aLabel);
        actPanel.textContent = aLabel;
        lastActText = aLabel;
      }
      press(actDock, ml >= 0.3);
      press(actPanel, ml >= 0.3);
    }
  }
  function sync() {
    const d = scene(), has = (k) => d.panel.includes(k);
    if (shown !== d) {
      shown = d; document.body.dataset.scene = d.id; buttons($('[data-group=foot]'), Object.entries(SOCKS).map(([k, v]) => [k, v.name])); buttons($('[data-group=shoe]'), Object.entries(SHOES).filter(([k]) => (has('shoe-solo') ? (k !== 'none' && k !== 'rainbag') : (k !== 'none' || has('shoe-off')))).map(([k, v]) => [k, v.name])); buttons($('[data-group=cam]'), Object.entries(d.cams).map(([k, v]) => [k, v.name]));
      for (const e of document.querySelectorAll('[data-in]')) e.hidden = !e.dataset.in.split(' ').some(has); for (const e of document.querySelectorAll('[data-out]')) e.hidden = e.dataset.out.split(' ').some(has); $('#blur').hidden = !!d.flat;
    }
    for (const g of document.querySelectorAll('[data-group]')) for (const b of g.children) press(b, String(S[g.dataset.group]) === b.value);
    const showGel = S.tool === 'splat', showMed = S.tool === 'fluid' || (d.id === 'ink' && !showGel);
    $('#sub-medium').hidden = !showMed;
    $('#sub-gel').hidden = !showGel;
    if (tool !== S.tool) {      // small screens show the hint for a moment only
      const h = $('#tool-hint'), b = $('[data-group=tool] .on'); h.textContent = TOOLS[S.tool]?.hint || ''; h.classList.remove('read'); clearTimeout(rest); rest = setTimeout(() => h.classList.add('read'), 5000);
      if (b) reveal(b, tool !== null); tool = S.tool; foldDock();
    }
    if (scened !== d) { const b = $('#scenes .on'); if (b) reveal(b, scened !== null); scened = d; }
    document.body.dataset.tool = S.tool;
    $('#tint-row').hidden = has('grid') || has('shoe-solo') || !SOCKS[S.foot].veil;
    $('#denier').value = S.denier;
    $('#fog').value = S.fog;
    $('#fog').parentElement.hidden = !(SHOES[S.shoe].clear || SHOES[S.shoe].rainbag);
    press($('#steam'), S.steam); press($('#sound'), S.sound); dress($('#sound'), S.sound ? 'sound' : 'mute');
    $('#observe').textContent = S.observe ? '冻结全场' : '停步观察';
    $('#play').textContent = S.playing ? '暂停' : '播放'; $('#unbuckle').textContent = S.open ? '扣上搭扣' : '解开搭扣'; $('#unbuckle').disabled = !SHOES[S.shoe].strap; $('#slack').disabled = !SHOES[S.shoe].strap || has('shoe-solo'); $('#snag').disabled = !SOCKS[S.foot].veil || has('shoe-solo'); $('#snag').textContent = S.runs === 3 ? '换新袜' : '勾丝'; const off = S.shoe === 'none' && !has('grid'); $('#slip').disabled = off || S.fit === 'force'; $('#mu').disabled = off || S.fit === 'curve'; $('#speed').value = S.speed;
    press($('#blur'), S.blur);
    const tintLabel = SOCKS[S.foot].veil && S.tint !== 'white' ? `(${STOCKING_TINTS[S.tint]?.name})` : '';
    $('#name').textContent = has('grid') ? '' : has('shoe-solo') ? `实体鞋 · ${SHOES[S.shoe].name}` : `${SOCKS[S.foot].name}${tintLabel} · ${SHOES[S.shoe].name}`;
    $('#combo').hidden = has('grid');
    syncWearCmd();
    for (const g of document.querySelectorAll('.acts,section.grp')) if (!g.dataset.in) g.hidden = ![...g.children].some((e) => e.tagName !== 'H2' && !e.hidden);
    ranges.forEach(print);
  }
  /** section through the near shoe: insole vs. underside of the foot, true scale */
  function section(l, c = $('#section')) {
    const g = c.getContext('2d'), W = c.width, H = c.height, k = W / 0.245, X = (z) => W - (z + 0.018) * k, Y = (y) => H * 0.90 - y * k; g.clearRect(0, 0, W, H); if (!l.last) return;
    const s = l.section().filter((p) => p[0] > -0.012 && p[0] < 0.190), line = (j) => { g.beginPath(); s.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[j]))); };
    g.beginPath(); s.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); [...s].reverse().forEach((p) => g.lineTo(X(p[0]), Y(Math.min(p[1], p[2])))); g.fillStyle = '#ffb45488'; g.fill();
    g.lineWidth = W / 110; g.strokeStyle = '#8d94a3'; line(2); g.stroke(); g.strokeStyle = '#f3d9cc'; line(1); g.stroke();
  }
  function hud() {
    syncWearCmd();
    if (S.playing) { $('#phase').value = S.phase % 1; print($('#phase')); } act().hud?.(); $('#fps').textContent = `${(1000 / stage.ms).toFixed(0)} fps / ${stat.cpu.toFixed(1)} ms`; if (scene().panel.includes('grid')) return;
    const l = act().legs[0]; if (!l) return; const s = l.strap, mm = (v) => (v * 1000).toFixed(1) + ' mm'; if ($('#more').open) section(l);
    $('#gap').textContent = l.last ? mm(l.heelGap()) : '–'; $('#buckle').textContent = s ? mm(s.travel()) : '–'; $('#tension').textContent = s ? Math.round(s.tension * 100) + ' %' : '–'; const b = S.fit === 'force' && l.slipModel?.last; $('#moment').textContent = b ? `${b.open.toFixed(2)} / ${b.close.toFixed(2)} / ±${b.grip.toFixed(2)} N·m` : '–'; $('#press').textContent = l.last ? mm(l.outer.maxPen) : '–'; const t = l.toes.read(); $('#bend').textContent = `${t.toe.join(' ')}° / ${t.fold.toFixed(1)} mm`;
    const k = l.sockRead(); $('#band').textContent = k.band ? `${k.band.kPa.toFixed(1)} kPa / ${k.band.back.toFixed(1)}·${k.band.front.toFixed(1)} mm` : '–'; $('#knit').textContent = k.stretch ? `小腿 ${k.stretch.calf}% 踝 ${k.stretch.ankle}%，动作 ${k.stretch.least}~+${k.stretch.most}%` : k.wall ? `${k.wall.loose.toFixed(1)} mm，最薄 ${k.wall.least.toFixed(1)} mm` : '–';
    if ($('#more').open) { const f = l.loadRead(l.lastP); $('#sole').textContent = f.sole ? `${f.sole.kPa} kPa / ${f.sole.cm2.toFixed(0)} cm²` : '–'; $('#rim').textContent = f.rim ? `${f.rim.mm.toFixed(1)} mm / 脚背 ${f.vamp.throat.toFixed(1)}·趾 ${f.vamp.toe.toFixed(1)} mm` : '–'; }
  }
  return { sync, hud };
}
