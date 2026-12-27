// Material library. Everything goes through patch(): one deformation, one set of hooks, per-material GLSL.
export { footUniforms, depthMaterial, soleHeightMaterial, patch, VERT_PARS as bendGLSL } from './patch.js';
export { loadTextures } from './textures.js';
export { makeSkin } from './skin.js';
export { makeThick, makeThin } from './knit.js';
export { shoeMaterials, makeMetal } from './leather.js';
export { HEAT, rampAt, heatLook } from './heat.js';
