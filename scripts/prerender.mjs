// Runs after `vite build`: writes the text of every public page to dist/_pages, where worker/site.ts picks it up.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'vite';

process.env.NODE_ENV = 'production';
const work = 'node_modules/.prerender';
await build({ logLevel: 'warn', build: { ssr: 'src/prerender.tsx', outDir: work, emptyOutDir: true, copyPublicDir: false } });
const { pages, gameFont } = await import(new URL(`../${work}/prerender.js`, import.meta.url));

await rm('dist/_pages', { recursive: true, force: true });
await mkdir('dist/_pages', { recursive: true });
const written = pages();
for (const [name, html] of written) {
  if (!html.includes('<main id="main">') || !/<h1|aria-label="Loading"/.test(html)) throw new Error(`The page "${name}" came out empty.`);
  await writeFile(`dist/_pages/${name}.html`, html);
}
if (gameFont) await writeFile('dist/index.html', (await readFile('dist/index.html', 'utf8')).replace('<html ', '<html class="game-font" ')); // or the text changes font when the app starts
console.log(`Wrote the text of ${written.length} pages.`);
process.exit(0); // the sign-in client keeps a timer running
