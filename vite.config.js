import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const text = (dir) => readdirSync(dir).filter((f) => /^licen[cs]e/i.test(f)).sort().map((f) => join(dir, f));
/** The notices a build has to carry, read off what went into it: every package and ported file. A package without a licence text stops the build. */
const notices = () => ({
  name: 'notices', apply: 'build',
  generateBundle(_, bundle) {
    const used = new Map();
    for (const id of Object.values(bundle).flatMap((c) => Object.keys(c.modules ?? {}))) {
      const file = id.replace(/^\0/, '').split('?')[0]; if (!existsSync(file)) continue;
      if (file.includes('/node_modules/')) {
        let dir = dirname(file); while (!(existsSync(join(dir, 'package.json')) && JSON.parse(readFileSync(join(dir, 'package.json'))).version)) dir = dirname(dir);
        const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'))); used.set(`${name} ${version} (${license})`, text(dir));
      }
    }
    for (const file of text('src/vendor')) used.set('ported: ' + basename(file).replace('LICENSE.', ''), [file]);
    for (const [name, files] of used) if (!files.length) this.error('no licence text for ' + name);
    const out = [...used].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, files]) => `==== ${name}\n\n${files.map((f) => readFileSync(f, 'utf8').trim()).join('\n\n')}\n`);
    this.emitFile({ type: 'asset', fileName: 'LICENSES.txt', source: out.join('\n') });
    this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY.md', source: readFileSync('THIRD_PARTY.md') });
  },
});
export default { plugins: [notices()] };
