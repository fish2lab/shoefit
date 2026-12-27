import walk from './walk.js';
import fit from './fit.js';
import wet from './wet.js';
import tile from './tile.js';
import glass from './glass.js';
import foam from './foam.js';
import windshield from './windshield.js';
import seat from './seat.js';
import shoe from './shoe.js';
import mirror from './mirror.js';
import ink from './ink.js';
/**
 * Scene registry. A scene is
 *   { id, name, cams, cam, panel: extra control groups, shod: always in shoes, flat: no depth of field, under: how far down the camera may go, polar angle; clear: nothing dark below, state: values it needs on entry, create(ctx) }
 * and create({stage, head, S, set}) returns
 *   { legs, build(), aim(cam, out), advance(dt), update(dt), dispose(), draw?(), changed?(), clasp?(), hud?(), read?() }
 */
export const SCENES = [walk, fit, wet, tile, glass, foam, windshield, seat, shoe, mirror, ink];
