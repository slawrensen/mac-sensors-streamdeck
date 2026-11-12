// Re-checks a packed archive by hand: node scripts/validate-pack.mjs [archive] [extractTo] [--native-manifest <native-manifest.json>]
// Holds it to scripts/lib/pack-contract.mjs, to build/plugin and, when --native-manifest or MACSENSORS_NATIVE_MANIFEST names one, its readers to the hashes that manifest records.
import fs from 'node:fs';
import {nativeExpectationsFromManifest,validatePack} from './lib/pack-validation.mjs';
const args=process.argv.slice(2),at=args.indexOf('--native-manifest');
if(at>=0&&(!args[at+1]||args[at+1].startsWith('--')))throw new Error('--native-manifest needs a file');
const manifestPath=at>=0?args[at+1]:process.env.MACSENSORS_NATIVE_MANIFEST||undefined,positional=args.filter((_,index)=>at<0||(index!==at&&index!==at+1));
// An unknown option must not become the archive path or the folder the archive is extracted into.
if(positional.length>2||positional.some(arg=>arg.startsWith('-')))throw new Error(`Unexpected arguments: ${positional.join(' ')}`);
if(manifestPath!==undefined&&!fs.existsSync(manifestPath))throw new Error(`Native manifest ${manifestPath} not found`);
const expectedNative=manifestPath===undefined?new Map():nativeExpectationsFromManifest(JSON.parse(fs.readFileSync(manifestPath,'utf8')));
const version=JSON.parse(fs.readFileSync('package.json','utf8')).version,record=JSON.parse(fs.readFileSync('build/native/build-record.json','utf8'));
const archive=positional[0]??'release/com.lawrensen.mac.streamDeckPlugin';
console.log(JSON.stringify(validatePack({archiveBytes:fs.readFileSync(archive),stagingDir:'build/plugin',packageVersion:version,sourceId:record.sourceId,extractTo:positional[1],expectedNative}),null,2));
