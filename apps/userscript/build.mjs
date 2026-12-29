import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8'));
const INSTALL_URL = 'https://torn-travel-free.vercel.app/userscript/torn-travel-free.user.js';

const banner = `// ==UserScript==
// @name         torn.travel Free — Travel 2.0 Planner
// @namespace    https://torn-travel-free.vercel.app
// @version      ${pkg.version}
// @description  Free, local-only Torn Travel 2.0 route planner (V3 Weibull/conformal predictions, 15s Landing Companion, BETA two-way trading, Torn Web + Torn PDA).
// @author       Lithium69
// @match        https://www.torn.com/page.php?sid=travel*
// @match        https://www.torn.com/shops.php*
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @match        https://www.torn.com/laptop.php*
// @updateURL    ${INSTALL_URL}
// @downloadURL  ${INSTALL_URL}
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

const output = readFileSync(outfile, 'utf8');
// Strip comments before scanning for forbidden DOM/code patterns so explanatory comments don't false-positive.
const codeOnly = output
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|\s)\/\/.*$/gm, '$1');

const checks = [
  ['###PDA-APIKEY### placeholder missing', !output.includes('###PDA-APIKEY###')],
  ['eval() detected', /\beval\s*\(/.test(codeOnly)],
  ['new Function() detected', /\bnew\s+Function\s*\(/.test(codeOnly)],
  ['innerHTML detected', /\.innerHTML\b/.test(codeOnly)],
  ['outerHTML detected', /\.outerHTML\b/.test(codeOnly)],
  ['insertAdjacentHTML detected', /\.insertAdjacentHTML\b/.test(codeOnly)],
  ['document.write detected', /\bdocument\.write\s*\(/.test(codeOnly)],
  ['location mutation detected', /\b(?:window\.)?location(?:\.href)?\s*=(?!=)/.test(codeOnly)],
  ['location.reload detected', /\blocation\.reload\s*\(/.test(codeOnly)],
  ['auto .click() detected', /\.click\s*\(\s*\)/.test(codeOnly)],
  ['auto .submit() detected', /\.submit\s*\(\s*\)/.test(codeOnly)],
  ['CommonJS require() leaked', /\brequire\s*\(/.test(codeOnly)],
  ['server secret reference detected', output.includes('sb_secret_') || output.includes('service_role')],
];

for (const [label, failed] of checks) {
  if (failed) {
    throw new Error(`Build failed: ${label}`);
  }
}

const bytes = Buffer.byteLength(output, 'utf8');
const sha256 = createHash('sha256').update(output, 'utf8').digest('hex');

const webPublicDir = join(__dirname, '..', 'web', 'public', 'userscript');
mkdirSync(webPublicDir, { recursive: true });
writeFileSync(join(webPublicDir, 'torn-travel-free.user.js'), output, 'utf8');

const metaDir = join(__dirname, '..', 'web', 'src', 'lib');
mkdirSync(metaDir, { recursive: true });
writeFileSync(
  join(metaDir, 'userscript-meta.json'),
  `${JSON.stringify(
    {
      version: pkg.version,
      sizeKb: Number((bytes / 1024).toFixed(1)),
      sha256,
      installUrl: INSTALL_URL,
      builtAtIso: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
  'utf8',
);

console.log(`Built ${outfile} (${(bytes / 1024).toFixed(1)} kB) sha256:${sha256.slice(0, 12)}…`);
