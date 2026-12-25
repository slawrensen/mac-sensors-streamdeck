// Ported from slawrensen/hwinfo-streamdeck scripts/bundle-inventory.mjs at 9d2d471e362746bf9314972f6bd9db8157353c01.
// The bundle gate (scripts/lib/bundle-inventory.mjs, copied) on the built plugin: re-runs the production rollup configuration in
// memory, proves the result is byte for byte build/plugin/bin/plugin.js (so the inventory describes the shipped bytes), prints the
// rendered bytes per npm package, and fails on zod or on any package NOTICE.md does not cover. Run it after `npm run build`.
//   node scripts/bundle-inventory.mjs [--out <inventory.json>]
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {BUNDLED_PACKAGES,generateBundle,inventoryProblems,summarize} from './lib/bundle-inventory.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2),at=args.indexOf('--out');
if(at>=0&&(!args[at+1]||args[at+1].startsWith('--')))throw new Error('--out needs a file');
const out=at>=0?path.resolve(args[at+1]):null,pluginJs=path.join(root,'build/plugin/bin/plugin.js');
if(!fs.existsSync(pluginJs))throw new Error('build/plugin/bin/plugin.js not found; run npm run build first');
const shipped=createHash('sha256').update(fs.readFileSync(pluginJs)).digest('hex');
const bundle=await generateBundle(root),summary=summarize(bundle.modules,root),problems=inventoryProblems(summary);
if(bundle.sha256!==shipped)problems.unshift(`the production rollup configuration renders ${bundle.sha256.slice(0,12)}, build/plugin/bin/plugin.js is ${shipped.slice(0,12)}: the bundle on disk is stale or was not built from this tree; run npm run build`);
console.log(`bin/plugin.js ${shipped}${bundle.sha256===shipped?' (the in-memory build matches)':''}`);
console.log('rendered bytes per package:');
for(const [name,bytes] of Object.entries(summary.packages))console.log(`  ${name.padEnd(20)} ${String(bytes).padStart(8)}${Object.hasOwn(BUNDLED_PACKAGES,name)?'':'  NOT IN NOTICE.md'}`);
console.log(`  ${'(this repository)'.padEnd(20)} ${String(summary.firstParty).padStart(8)}`);
console.log(`  ${'(rollup helpers)'.padEnd(20)} ${String(summary.generated).padStart(8)}`);
if(out!==null)fs.writeFileSync(out,JSON.stringify({pluginJsSha256:shipped,generatedSha256:bundle.sha256,...summary,allowed:Object.keys(BUNDLED_PACKAGES),problems},null,'\t')+'\n');
if(problems.length){console.error(`BUNDLE INVENTORY: ${problems.length} failure(s)`);for(const problem of problems)console.error('  '+problem);process.exitCode=1;}
else console.log(`BUNDLE INVENTORY: OK (${Object.keys(summary.packages).join(', ')}; no zod)`);
