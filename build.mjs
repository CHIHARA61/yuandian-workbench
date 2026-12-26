import { build } from 'esbuild';
import { copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
  throw new Error(`manifest.json version must be x.y.z, got: ${manifest.version}`);
}
if (pkg.version !== manifest.version) {
  throw new Error(`package.json version (${pkg.version}) must match manifest.json version (${manifest.version})`);
}

await build({
  entryPoints: [path.join(root, 'src', 'main.js')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'es2020',
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  outfile: path.join(root, 'main.js'),
  logLevel: 'info',
  charset: 'utf8',
});

await copyFile(path.join(root, 'src', 'styles.css'), path.join(root, 'styles.css'));
console.log(`Built ${manifest.name} ${manifest.version}`);
