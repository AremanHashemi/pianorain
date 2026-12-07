import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

// Provide Web-standard DOMParser in Node so MusicXML and MuseScore .mscx parsers run identically to browsers
if (typeof globalThis.DOMParser === 'undefined') {
  const dom = new JSDOM('');
  globalThis.DOMParser = dom.window.DOMParser;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const entryFile = path.join(__dirname, 'import-musescore.ts');
const cacheDir = path.join(repoRoot, 'node_modules', '.cache', 'pianorain-cli');
fs.mkdirSync(cacheDir, { recursive: true });
const outFile = path.join(cacheDir, 'import-musescore.bundle.mjs');

await build({
  entryPoints: [entryFile],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: 'inline',
  external: ['jsdom', 'esbuild'],
  banner: {
    js: "import { createRequire as __pianorainCreateRequire } from 'node:module'; const require = __pianorainCreateRequire(import.meta.url);",
  },
  logLevel: 'silent',
});

const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
if (typeof mod.runCli === 'function') {
  await mod.runCli(process.argv.slice(2), repoRoot);
}
