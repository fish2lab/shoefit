import { makeFloor } from '../env/floor.js';
import { Stride, STRIDE_CAMS } from './stride.js';
/** The original demo: one shoe walking on a polished studio floor. */
export default {
  id: 'walk', name: '行走', cams: STRIDE_CAMS, cam: 'hero', panel: ['pair', 'shoe-off'],
  create(ctx) {
    const { stage } = ctx, stride = new Stride(ctx), floor = makeFloor(); stage.dress({ floor, props: true });
    return Object.assign(stride, { update(dt) { Stride.prototype.update.call(this, dt); stage.props.belt = this.belt; }, dispose() { Stride.prototype.dispose.call(this); floor.dispose(); } });
  },
};
