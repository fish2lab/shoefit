import { DataTexture, Vector3 } from 'three';
import { makeFloor } from '../env/floor.js';
import { tileBounce, tileFinish } from '../env/tiles.js';

const cams = {
  hero:   { name: '双鞋全景', from: [0.40, 0.36, 0.42], at: [-0.005, 0.042, 0.000] },
  inside: { name: '鞋口俯视', from: [0.06, 0.35, 0.18], at: [0.065, 0.036, 0.005] },
  side:   { name: '鞋面侧面', from: [0.48, 0.12, 0.10], at: [0.025, 0.045, 0.005] },
  strap:  { name: '扣带特写', from: [0.24, 0.18, 0.24], at: [0.068, 0.054, -0.010] },
};

/**
 * Standalone Solid Shoes Showcase (`实体鞋`):
 * Orbit freely 360 degrees around the pair of physical shoes (Mary Jane, Loafer, Crystal Mary Jane, Amber Loafer),
 * look right down into their hollow insoles, unbuckle straps, coat outer glossy leather & straps with creeping
 * 3D rivulets and filaments, and pour/squirt liquid directly INTO the shoes to watch the insole pool fill & ripple!
 */
export default {
  id: 'shoe', name: '实体鞋', cams, cam: 'hero',
  panel: ['shoe-solo'], under: Math.PI / 2 - 0.03,
  state: { shoe: 'maryjane', tool: 'splat', gel: 'cream' },
  create({ stage, S, takenOff }) {
    const dry = new DataTexture(new Uint8Array(4), 1, 1); dry.needsUpdate = true;
    const damp = { uniforms: { tDamp: { value: dry }, uBelt: { value: 0 }, uTravel: { value: 0 }, uSize: { value: new Vector3(1, 1, 0) } } };
    const floor = makeFloor(tileFinish(damp)), bounce = tileBounce(0.95);
    stage.scene.add(bounce);
    stage.dress({ floor });

    return {
      legs: [], belt: 0,
      build() {
        const id = (S.shoe && S.shoe !== 'none' && S.shoe !== 'rainbag') ? S.shoe : 'maryjane';
        takenOff.setShoe(id);
        takenOff.setOpen(!!S.open);
        takenOff.place('shoe', true);
      },
      clasp() { takenOff.setOpen(!!S.open); },
      again() { takenOff.clearLiquid(); },
      aim(name, out) { return out.set(...(cams[name] || cams.hero).at); },
      advance() {},
      update() {},
      read() {
        return {
          shoe: takenOff.shoeId,
          open: takenOff.open,
          poolMl: takenOff.pairs.map((p) => +p.pool.fillMl.toFixed(2)),
        };
      },
      dispose() { bounce.removeFromParent(); dry.dispose(); floor.dispose(); },
    };
  },
};
