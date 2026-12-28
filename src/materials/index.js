// Material library. Everything goes through patch(): one deformation, one set of hooks, per-material GLSL.
export { footUniforms, depthMaterial, clearDepthMaterial, soleHeightMaterial, patch } from './patch.js';
export { loadTextures } from './textures.js';
export { makeSkin } from './skin.js';
export { makeThick, makeThin, STOCKING_TINTS } from './knit.js';
export { shoeMaterials, makeMetal } from './leather.js';
export { HEAT, rampAt, heatLook } from './heat.js';
