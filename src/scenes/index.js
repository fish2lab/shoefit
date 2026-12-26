import walk from './walk.js';
/**
 * Scene registry. A scene is
 *   { id, name, cams, cam, panel: extra control groups, state: values it needs on entry, create(ctx) }
 * and create({stage, head, S}) returns
 *   { legs, build(), aim(cam, out), advance(dt), update(dt), dispose(), hud?(), read?() }
 */
export const SCENES = [walk];
