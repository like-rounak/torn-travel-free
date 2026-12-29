import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8'));

const banner = `// ==UserScript==
// @name         torn.travel Free — Travel 2.0 Planner
// @namespace    https://torn-travel-free.vercel.app
// @version      ${pkg.version}
// @description  Free, local-only Torn Travel 2.0 route planner with stock predictions, restock pauses, and BETA two-way trading (Torn Web + Torn PDA).
// @author       Lithium69
// @match        https://www.torn.com/page.php?sid=travel*
// @match        https://www.torn.com/shops.php*
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @connect      torn-travel-free.vercel.app
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// @noframes
// ==/UserScript==
`;

const outfile = join(__dirname, 'torn-travel-free.user.js');

await build({
  entryPoints: [join(__dirname, 'src/index.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  platform: 'browser',
  minify: false,
  keepNames: true,
  outfile,
  banner: { js: banner },
  legalComments: 'inline',
});

// Sanity check generated userscript for policy compliance and PDA placeholder integrity.
const output = readFileSync(outfile, 'utf8');
if (!output.includes('###PDA-APIKEY###')) {
  throw new Error('Build failed: ###PDA-APIKEY### placeholder missing from output.');
}
if (/\beval\s*\(/.test(output) || /\bnew\s+Function\s*\(/.test(output)) {
  throw new Error('Build failed: forbidden dynamic code evaluation detected.');
}
if (/\brequire\s*\(/.test(output)) {
  throw new Error('Build failed: CommonJS require() leaked into browser userscript.');
}
if (output.includes('sb_secret_') || output.includes('service_role')) {
  throw new Error('Build failed: server secret reference detected.');
}

console.log(`Built ${outfile} (${(Buffer.byteLength(output, 'utf8') / 1024).toFixed(1)} kB)`);
