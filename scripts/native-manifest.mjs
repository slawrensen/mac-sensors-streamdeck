// Mach-O evidence for the exact read-only addon files supplied to packaging. Every fact is read from the files, or held to them,
// and a reader the gate refuses is never recorded. The fields of the 1.0 manifest come first, unchanged; later fields are appended.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateNativeFiles} from './validate-native.mjs';
import {readMachO} from './lib/macho.mjs';
import {toolchainRecordProblem} from './native-toolchain.mjs';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
/** The build record's toolchain facts are published as release evidence, so one that is not a version is refused, never recorded. */
export function toolchainProblem(record) {
	const checks=[['compiler',/^Apple clang version \d+\.\d+\.\d+ \(clang-\d+(?:\.\d+)*\)$/],['sdk',/^\d+\.\d+(?:\.\d+)?$/],['deploymentTarget',/^\d+\.\d+$/],['nodeHeaders',/^\d+\.\d+\.\d+$/],['headerArchiveSha256',/^[0-9a-f]{64}$/],['sourceId',/^[0-9a-f]{64}$/]];
	const wrong=checks.filter(([field,pattern])=>typeof record?.[field]!=='string'||!pattern.test(record[field]));
	return wrong.length?`build-record.json ${wrong.map(([field])=>`${field} ${JSON.stringify(record?.[field]??null)}`).join(', ')} is not a version or hash; rebuild with npm run build:native`:null;
}
/** One manifest for the production readers in `directory`, or a thrown refusal. */
export function describeNative(directory) {
	const record=JSON.parse(fs.readFileSync(path.join(directory,'../build-record.json'),'utf8'));
	const problem=toolchainProblem(record);if(problem)throw new Error(problem);
	const checked=validateNativeFiles(directory,record.sourceId),entries=[];
	for(const architecture of ['arm64','x86_64']) {
		const file=path.join(directory,`hwmac-${architecture}.node`),bytes=fs.readFileSync(file),sha=sha256(bytes),gate=checked.find(item=>item.file===path.basename(file));
		const otool=execFileSync('otool',['-l',file],{encoding:'utf8'}),linked=execFileSync('otool',['-L',file],{encoding:'utf8'}).split('\n').slice(1).map(x=>x.trim()).filter(Boolean);
		const slices=execFileSync('lipo',['-archs',file],{encoding:'utf8'}).trim().split(/\s+/);
		// codesign writes inspection data to stderr even on success.
		const detail=spawnSync('codesign',['-d','--verbose=4',file],{encoding:'utf8'}),signature=detail.stderr;
		if(detail.status!==0)throw new Error('Signature inspection failed');
		// SECURITY.md publishes ad-hoc signed readers; another signature is a deliberate change to this script and that page, not a recorded surprise.
		const identifier=/^Identifier=(.+)$/m.exec(signature)?.[1];
		if(!/^Signature=adhoc$/m.test(signature)||identifier!==`com.lawrensen.mac.hwmac.production.${architecture}`)throw new Error(`${path.basename(file)} is not ad-hoc signed as com.lawrensen.mac.hwmac.production.${architecture}`);
		const minimum=otool.match(/\bminos\s+(\S+)/)?.[1],sdk=otool.match(/\bsdk\s+(\S+)/)?.[1],uuid=otool.match(/\buuid\s+(\S+)/)?.[1];
		if(!minimum||!sdk||!uuid)throw new Error('Missing Mach-O deployment metadata');
		// The build record's hash before signing describes this file only if its signed hash is this file's.
		const built=record.records?.find(item=>item.kind==='production'&&item.architecture===architecture);
		if(built?.sha256!==sha||!/^[0-9a-f]{64}$/.test(built?.unsignedSha256??''))throw new Error(`build-record.json does not describe ${path.basename(file)} (${sha.slice(0,12)}) as built; rebuild with npm run build:native`);
		const facts=readMachO(file),range=(offset,size)=>sha256(bytes.subarray(offset,offset+size));
		entries.push({file:path.basename(file),architecture,slices,minimumMacOS:minimum,sdk,uuid,linked,signature:'ad-hoc',hardenedRuntime:/flags=.*runtime/.test(signature),cdHash:signature.match(/CDHash=(\S+)/)?.[1],sha256:sha,sliceSha256:sha,bytes:bytes.length,
			identifier,unsignedSha256:built.unsignedSha256,napi:gate.metadata.napi,protocol:gate.metadata.protocol,nativeVersion:gate.metadata.version,sourceId:gate.metadata.sourceId,
			segments:facts.segments.map(item=>({...item,sha256:range(item.fileOffset,item.fileSize)})),sections:facts.sections.map(item=>({...item,sha256:range(item.offset,item.size)}))});
	}
	const toolchainFile=path.join(directory,'../toolchain.json');if(!fs.existsSync(toolchainFile))throw new Error('toolchain.json is missing beside the readers; rebuild with npm run build:native');
	const toolchain=JSON.parse(fs.readFileSync(toolchainFile,'utf8')),stale=toolchainRecordProblem(toolchain,record);if(stale)throw new Error(stale);
	// The gate held both readers to native/hwmac/version.h and to this source id, so their own reports are the manifest's.
	const [first]=entries;
	return {schema:1,protocol:first.protocol,nativeVersion:first.nativeVersion,sourceId:record.sourceId,sourceFiles:record.sourceFiles,nodeHeaders:record.nodeHeaders,compiler:record.compiler,sdk:record.sdk,entries,
		napi:first.napi,deploymentTarget:record.deploymentTarget,headerArchiveSha256:record.headerArchiveSha256,toolchain};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
	const destination=process.argv[3]??'build/native-manifest.json';let output;
	try{output=describeNative(path.resolve(process.argv[2]??'build/native/production'));}catch(error){console.error(`native-manifest: ${String(error.message).split('\n')[0]}`);process.exit(1);}
	fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify({manifest:destination,entries:output.entries.length}));
}
