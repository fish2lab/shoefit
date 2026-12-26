import { TextureLoader, RepeatWrapping, SRGBColorSpace } from 'three';

// ---------------------------------------------------------------- Poly Haven maps, CC0
export const T = {};
export async function loadTextures() {
  const names = ['cotton_jersey_diff', 'cotton_jersey_rough', 'jersey_melange_diff', 'jersey_melange_nor_gl', 'crepe_satin_nor_gl', 'crepe_satin_rough', 'fabric_leather_01_diff', 'fabric_leather_01_nor_gl', 'fabric_leather_02_diff'];
  const load = new TextureLoader();
  await Promise.all(names.map(async (n) => {
    const t = await load.loadAsync(`/assets/tex/${n}.jpg`);
    t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
    if (n.endsWith('_diff')) t.colorSpace = SRGBColorSpace;
    T[n] = { value: t };
  }));
}
