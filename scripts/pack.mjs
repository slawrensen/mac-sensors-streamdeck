// Ported from slawrensen/hwinfo-streamdeck scripts/pack.mjs at 11b9645b78395f157493648d873a3066673ba493; reviewed through 1.8 (9d2d471e).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {elgatoCli,pinnedElgatoCliVersion} from './lib/elgato-cli.mjs';
import {PLUGIN_ROOT,PLUGIN_UUID} from './lib/pack-contract.mjs';
import {nativeExpectationsFromManifest,validateStaging,validatePack} from './lib/pack-validation.mjs';
import {verifyBuild} from './lib/build-evidence.mjs';
import {verifyNativeSources} from './native-source-id.mjs';
const version=JSON.parse(fs.readFileSync('package.json','utf8')).version,record=JSON.parse(fs.readFileSync('build/native/build-record.json','utf8'));
// MACSENSORS_NATIVE_MANIFEST names a native manifest (scripts/native-manifest.mjs) the packed readers must match; it must exist when named.
const manifestPath=process.env.MACSENSORS_NATIVE_MANIFEST||undefined;
if(manifestPath!==undefined&&!fs.existsSync(manifestPath))throw new Error(`MACSENSORS_NATIVE_MANIFEST names ${manifestPath}, which does not exist`);
const expectedNative=manifestPath===undefined?new Map():nativeExpectationsFromManifest(JSON.parse(fs.readFileSync(manifestPath,'utf8')));
// The locked CLI from node_modules, run by its own entry script under this Node with no shell; it must be the exact version package.json pins.
const cli=elgatoCli(process.cwd()),pinned=pinnedElgatoCliVersion(process.cwd());
if(cli===null)throw new Error('The Elgato CLI is not installed in node_modules; run npm ci');
if(cli.version!==pinned)throw new Error(`node_modules holds @elgato/cli ${cli.version}, package.json pins ${pinned}; run npm ci`);
// A build older than its sources would pack old text or code under the current version.
verifyNativeSources(record);verifyBuild('build/plugin');validateStaging('build/plugin',record.sourceId);
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'mac-pack-')),stage=path.join(scratch,PLUGIN_ROOT),output=path.join(scratch,'output');
try {
	fs.cpSync('build/plugin',stage,{recursive:true});
	execFileSync(process.execPath,[cli.entry,'pack',stage,'--output',output,'--force','--no-update-check'],{stdio:'inherit'});
	const packed=path.join(output,PLUGIN_UUID+'.streamDeckPlugin'),bytes=fs.readFileSync(packed);
	const result=validatePack({archiveBytes:bytes,stagingDir:'build/plugin',packageVersion:version,sourceId:record.sourceId,expectedNative});
	fs.mkdirSync('release',{recursive:true});const target=path.join('release',PLUGIN_UUID+'.streamDeckPlugin'),next=target+'.next';fs.writeFileSync(next,bytes);fs.renameSync(next,target);
	fs.writeFileSync('release/pack-validation.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({archive:target,...result}));
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
