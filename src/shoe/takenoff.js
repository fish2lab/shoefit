import { Group, Mesh, Vector3 } from 'three';
import { SHOES, partGeometry } from './index.js';
import { footUniforms, shoeMaterials, depthMaterial } from '../materials/index.js';

/**
 * Freshly taken-off pair of shoes resting naturally on the floor beside bare/socked feet.
 * Reuses baked shoe geometries & materials (no extra assets) and exposes exact collar opening
 * coordinates so Steam can curl delicate, restrained warm vapor gently out of the worn insoles.
 */
export class TakenOffShoes {
  constructor(head) {
    this.head = head;
    this.group = new Group();
    this.group.visible = false;
    this.shoeId = null;
    this.pairs = [];
    this._openings = [new Vector3(), new Vector3()];
  }

  /** Build (or rebuild if shoe style changed) a pair of resting empty shoes. */
  setShoe(shoeId = 'loafer') {
    const id = (shoeId && shoeId !== 'none' && SHOES[shoeId]) ? shoeId : 'loafer';
    if (this.shoeId === id && this.pairs.length) return;
    this.dispose(false);
    this.shoeId = id;
    const K = SHOES[id], meshKey = K.mesh || id, info = this.head.shoes[meshKey];
    const m = this.head.meshes, mtpZ = this.head.mtp[2];

    for (const side of [1, -1]) {
      const shoeGroup = new Group();
      shoeGroup.scale.x = side;
      const U = footUniforms();
      U.uHinge.value.set(info.h0, mtpZ);
      const mats = shoeMaterials(id, U);
      for (const k of info.parts) {
        if (!mats[k]) continue;
        const g = partGeometry(m[`${meshKey}.${k}`], mtpZ);
        const o = new Mesh(g, mats[k]);
        o.castShadow = !(K.clear && k !== 'sole' && k !== 'heel');
        o.receiveShadow = true;
        o.customDepthMaterial = depthMaterial(U, k === 'sole' || k === 'heel' ? 0 : k === 'lining' ? -1 : 1);
        if (K.clear) o.renderOrder = (k === 'sole' || k === 'heel') ? 3 : 4;
        shoeGroup.add(o);
      }
      this.group.add(shoeGroup);
      this.pairs.push(shoeGroup);
    }
  }

  /** Place the resting taken-off pair naturally for the active scene (only visible when S.shoe === 'none'). */
  place(sceneId, visible) {
    // Show kicked-off pair in stationary-floor scenes (seat, ink, tile, foam) when wearing no shoes
    const allowed = visible && ['seat', 'ink', 'tile', 'foam'].includes(sceneId);
    this.group.visible = allowed;
    if (!allowed || this.pairs.length < 2) return;

    if (sceneId === 'seat' || sceneId === 'ink') {
      // Neatly kicked off on the floor slightly ahead & right under the swinging seated feet
      this.pairs[0].position.set(0.24, 0, -0.02);
      this.pairs[0].rotation.y = -0.26;
      this.pairs[1].position.set(0.11, 0, -0.14);
      this.pairs[1].rotation.y = 0.14;
    } else if (sceneId === 'tile' || sceneId === 'foam') {
      // Resting cleanly off to the side of the stepping strip so feet never collide with them
      this.pairs[0].position.set(0.32, 0, -0.14);
      this.pairs[0].rotation.y = -0.35;
      this.pairs[1].position.set(0.21, 0, -0.24);
      this.pairs[1].rotation.y = -0.12;
    } else {
      // walk (stationary/beside)
      this.pairs[0].position.set(0.28, 0, -0.10);
      this.pairs[0].rotation.y = -0.22;
      this.pairs[1].position.set(0.16, 0, -0.20);
      this.pairs[1].rotation.y = 0.08;
    }
    this.group.updateMatrixWorld(true);
  }

  /** World-space positions of the warm hollow shoe openings (for subtle rising insole steam). */
  openings() {
    if (!this.group.visible || this.pairs.length < 2) return [];
    this.pairs.forEach((p, i) => {
      this._openings[i].set(0, 0.052, 0.075).applyMatrix4(p.matrixWorld);
    });
    return this._openings;
  }

  dispose(removeSelf = true) {
    for (const p of this.pairs) {
      p.removeFromParent();
      p.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
        o.customDepthMaterial?.dispose();
      });
    }
    this.pairs.length = 0;
    this.shoeId = null;
    if (removeSelf) this.group.removeFromParent();
  }
}
