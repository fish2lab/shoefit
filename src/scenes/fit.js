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
const cams = {
  grid: { name: '并排', from: [1.96, 1.22, 0.02], at: [0.02, 0.020, 0.150] },
  side: { name: '侧面', from: [0.98, 0.20, 0.05], at: [0, 0.055, 0.155] },
  toe: { name: '鞋头', from: [0.34, 0.24, 0.62], at: [0, 0.040, 0.165] },
  heel: { name: '跟部', from: [0.42, 0.20, -0.52], at: [0, 0.050, 0.055] },
  top: { name: '俯视', from: [0.16, 0.95, 0.02], at: [0, 0.030, 0.150] },
};
export default {
  id: 'fit', name: '贴合分析', cams, cam: 'grid', panel: ['grid', 'heat'], flat: true, state: { heat: 'gap', focus: 0, speed: 0.5 },
  create({ stage, head, S, set }) {
    const { look, show } = heatLook(), floor = makeFloor(), v = new Vector3(); floor.glow.value = 0.35; stage.dress({ floor, tone: NoToneMapping, haze: 0, vignette: 0.25 });
    const legs = PAIRS.map((_, i) => { const l = new Leg(head, 1); l.anchor = { x: i < 2 ? -DX / 2 : DX / 2, z: (i % 2 ? -DZ / 2 : DZ / 2) - 0.11 }; stage.scene.add(l.group); return l; }), probes = legs.map((l) => new FitProbe(l));
    const cards = new FitCards(PAIRS, (focus) => set({ focus, cam: S.cam === 'grid' ? 'side' : S.cam })); let tick = 0;
    const act = {
      legs,
      build() { legs.forEach((l, i) => { l.build(PAIRS[i].foot, PAIRS[i].shoe, look); probes[i].settle(S.slip); }); act.changed(); },
      changed() { show(S.heat); cards.legend(S.heat); tick = 0; },
      aim(name, out) { out.set(...cams[name].at); if (name !== 'grid') { const a = legs[S.focus].anchor; out.x += a.x; out.z += a.z; } return out; },
      advance(dt) { S.phase += dt * S.speed / PERIOD; },
      update(dt) { const p = wrap(S.phase); legs.forEach((l, i) => { l.update(p, dt, S.slip, 0); probes[i].trace(p); }); },
      draw() {
        const grid = S.cam === 'grid'; legs.forEach((l, i) => { l.group.visible = grid || i === S.focus; }); cards.place(legs.map((l) => v.set(l.anchor.x, 0, l.anchor.z + 0.10).project(stage.camera).toArray()), grid, S.focus);
        if (S.manual || tick++ % 6 === 0) cards.update(probes, S.heat, wrap(S.phase));
      },
      read: () => ({ fit: probes.map((q, i) => { const r = q.read(), mm = (k) => +(r[k] * 1000).toFixed(1); return { ...PAIRS[i], toe: mm('toe'), arch: mm('arch'), held: +r.held.toFixed(2), ball: mm('ball'), peak: mm('peak') }; }) }),
      dispose() { for (const l of legs) { l.dispose(); l.group.removeFromParent(); } cards.dispose(); floor.dispose(); },
    };
    return act;
  },
};
