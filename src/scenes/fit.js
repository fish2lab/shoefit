import { NoToneMapping, Vector3 } from 'three';
import { makeFloor } from '../env/floor.js';
import { Leg } from '../foot/leg.js';
import { FitProbe } from '../foot/fit.js';
import { PERIOD } from '../foot/gait.js';
import { heatLook } from '../materials/index.js';
import { FitCards } from '../ui/fitcards.js';

/** Fit analysis: every shoe with every sock stepping in place, in phase, with the clearance the contact solver sees painted on the sock. */
const PAIRS = ['maryjane', 'loafer'].flatMap((shoe) => ['thin', 'thick'].map((foot) => ({ shoe, foot })));
const DX = 0.46, DZ = 0.335, wrap = (p) => ((p % 1) + 1) % 1;
/** The four pairs seen from `grid`, for a view of w × h pixels with nothing over it between x0 and x1: as large as fits there, in the middle of it and `up` pixels above the middle of the view. */
function frameGrid({ w, h, x0, x1, up }) {
  const H = Math.min(h, w / 1.45), k = Math.min(1.45, 0.94 * (x1 - x0) / (0.89 * H), (h - 110) / (0.66 * H)), metre = 1.42 * H * k;      // H: the height the lens is set for (Stage.resize); at k = 1 they stand 0.89 H wide and 0.66 H high; 110 px go to the bars
  cams.grid.from = [1.96 / k, 1.22 / k, 0.02]; cams.grid.at = [0.02, 0.020 - up / metre / 0.85, -0.010 + ((x0 + x1 - w) / 2) / metre];
}
const cams = {
  grid: { name: '并排', from: [1.96, 1.22, 0.02], at: [0.02, 0.020, 0.150] },
  side: { name: '侧面', from: [0.98, 0.20, 0.05], at: [0, 0.055, 0.155] },
  toe: { name: '鞋头', from: [0.40, 0.28, 0.70], at: [-0.02, 0.040, 0.175] },
  heel: { name: '跟部', from: [0.62, 0.24, -0.70], at: [0, 0.078, 0.110] },
  top: { name: '俯视', from: [0.16, 0.95, 0.02], at: [0, 0.030, 0.150] },
};
export default {
  id: 'fit', name: '贴合分析', cams, cam: 'grid', panel: ['grid', 'heat'], flat: true, offline: true, far: 4.5, state: { heat: 'gap', focus: 0, speed: 0.5 },
  create({ stage, head, S, set }) {
    const { look, show } = heatLook(), floor = makeFloor(), v = new Vector3(); floor.glow.value = 0.35; stage.dress({ floor, tone: NoToneMapping, haze: 0, vignette: 0.25 });
    const legs = PAIRS.map((_, i) => { const l = new Leg(head, 1); l.anchor = { x: i < 2 ? -DX / 2 : DX / 2, z: (i % 2 ? -DZ / 2 : DZ / 2) - 0.11 }; stage.scene.add(l.group); return l; }), probes = legs.map((l) => new FitProbe(l));
    const cards = new FitCards(PAIRS, (focus) => set({ focus, cam: S.cam === 'grid' ? 'side' : focus === S.focus ? 'grid' : S.cam })); let tick = 0;
    const act = {
      legs,
      build() { legs.forEach((l, i) => { l.build(PAIRS[i].foot, PAIRS[i].shoe, look); probes[i].settle(S); }); act.changed(); },
      seek() { probes.forEach((q) => q.reset()); tick = 0; },
      changed() { probes.forEach((q) => q.configure(S)); show(S.heat); cards.legend(S.heat); tick = 0; },
      aim(name, out) { if (name === 'grid') { const r = cards.room(); if (r) frameGrid(r); } out.set(...cams[name].at); if (name !== 'grid') { const a = legs[S.focus].anchor; out.x += a.x; out.z += a.z; } return out; },
      advance(dt) { S.phase += dt * S.speed / PERIOD; },
      update(dt) { const p = wrap(S.phase); legs.forEach((l, i) => { l.update(p, dt, S); probes[i].trace(p, S.heat === 'load', S.phase); }); },
      draw() {
        const grid = S.cam === 'grid'; legs.forEach((l, i) => { l.group.visible = grid || i === S.focus; }); cards.place(legs.map((l) => v.set(l.anchor.x, 0, l.anchor.z + 0.10).project(stage.camera).toArray()), grid, S.focus);
        if (S.manual || tick++ % 6 === 0) cards.update(probes, S.heat, wrap(S.phase));
      },
      read: () => ({ fit: probes.map((q, i) => {
        const r = q.read(), value = (k, scale = 1000, digits = 1) => r[k] == null ? null : +(r[k] * scale).toFixed(digits);
        return { ...PAIRS[i], toe: value('toe'), arch: value('arch'), held: value('held', 1, 2), ball: value('ball'), peak: value('peak'),
          kPa: value('kPa', 1, 0), area: value('area', 1), rim: value('rim', 1000, 2), standPhase: r.standPhase ?? null };
      }) }),
      dispose() { for (const l of legs) { l.dispose(); l.group.removeFromParent(); } cards.dispose(); floor.dispose(); },
    };
    return act;
  },
};
