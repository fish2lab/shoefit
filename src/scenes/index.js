import walk from './walk.js';
import fit from './fit.js';
import wet from './wet.js';
/**
 * Scene registry. A scene is
 *   { id, name, cams, cam, panel: extra control groups, shod: always in shoes, flat: no depth of field, state: values it needs on entry, create(ctx) }
 * and create({stage, head, S, set}) returns
 *   { legs, build(), aim(cam, out), advance(dt), update(dt), dispose(), draw?(), changed?(), clasp?(), hud?(), read?() }
 */
export const SCENES = [walk, fit, wet];
