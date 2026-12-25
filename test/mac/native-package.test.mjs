import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {validateNativeFiles,readNativeContract,verifyLoaderContract} from '../../scripts/validate-native.mjs';
import {toolchainProblem} from '../../scripts/native-manifest.mjs';
import {movedToolchain,toolchainRecordProblem} from '../../scripts/native-toolchain.mjs';
import {readMachO} from '../../scripts/lib/macho.mjs';
const record=JSON.parse(fs.readFileSync('build/native/build-record.json','utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(action) {const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mac-native-gate-'));try{for(const name of ['hwmac-arm64.node','hwmac-x86_64.node'])fs.copyFileSync(path.join('build/native/production',name),path.join(temp,name));action(temp);}finally{fs.rmSync(temp,{recursive:true,force:true});}}
/** Overwrites the first `from` with `to` padded to the same length, so every load command and offset stays where it was. */
const patch=(file,from,to)=>{const bytes=fs.readFileSync(file),at=bytes.indexOf(from);assert.ok(at>0&&to.length<=from.length,`${file} holds ${from}, or this proves nothing`);bytes.write(to.padEnd(from.length,' '),at,'latin1');fs.writeFileSync(file,bytes);};
/** Runs the real manifest command on a copy of the production readers and their build record, which `edit` may change first. */
function manifestRun(edit) {
	const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mac-native-manifest-'));
	try {
		fs.cpSync('build/native/production',path.join(temp,'production'),{recursive:true});for(const name of ['build-record.json','toolchain.json'])fs.copyFileSync('build/native/'+name,path.join(temp,name));edit?.(temp);
		const out=path.join(temp,'manifest.json'),result=spawnSync(process.execPath,['scripts/native-manifest.mjs',path.join(temp,'production'),out],{encoding:'utf8'});
		return {...result,manifest:fs.existsSync(out)?fs.readFileSync(out,'utf8'):null};
	}finally{fs.rmSync(temp,{recursive:true,force:true});}
}
test('both production architectures pass independent metadata and signature inspection',()=>{
	const files=validateNativeFiles('build/native/production',record.sourceId);assert.equal(files.length,2);assert.ok(files.every(file=>file.metadata.testHooks===0));
});
test('test artifacts disguised under each production name are rejected without loading them',()=>{
	for(const kind of ['test','wrong-protocol'])for(const arch of ['arm64','x86_64'])fixture(temp=>{
		const name=`hwmac-${arch}.node`;fs.copyFileSync(path.join('build/native',kind,name),path.join(temp,name));assert.throws(()=>validateNativeFiles(temp,record.sourceId),kind==='test'?/Test native/:/protocol/);
	});
});
test('wrong slices, higher deployment floor, unknown members and symlinks are rejected',()=>{
	fixture(temp=>{fs.copyFileSync(path.join(temp,'hwmac-x86_64.node'),path.join(temp,'hwmac-arm64.node'));assert.throws(()=>validateNativeFiles(temp,record.sourceId),/architecture/);});
	fixture(temp=>{const file=path.join(temp,'hwmac-arm64.node'),bytes=fs.readFileSync(file);let offset=32;for(let i=0;i<bytes.readUInt32LE(16);i++){if(bytes.readUInt32LE(offset)===0x32)bytes.writeUInt32LE(14<<16,offset+12);offset+=bytes.readUInt32LE(offset+4);}fs.writeFileSync(file,bytes);assert.throws(()=>validateNativeFiles(temp,record.sourceId),/deployment/);});
	fixture(temp=>{fs.writeFileSync(path.join(temp,'debug.txt'),'fixture');assert.throws(()=>validateNativeFiles(temp,record.sourceId),/Unexpected/);});
	fixture(temp=>{const target=path.join(temp,'hwmac-arm64.node');fs.renameSync(target,target+'.saved');fs.symlinkSync(target+'.saved',target);assert.throws(()=>validateNativeFiles(temp,record.sourceId),/Unexpected|symlink/);});
});
test('truncated or foreign-format binaries cannot masquerade as native metadata',()=>{
	const temp=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'mac-macho-')),'bad.node');try{for(const bytes of [Buffer.alloc(0),Buffer.from('test'),Buffer.alloc(32)]){fs.writeFileSync(temp,bytes);assert.throws(()=>readMachO(temp),/Mach-O/);}}finally{fs.rmSync(path.dirname(temp),{recursive:true,force:true});}
});
test('the gate holds each reader to the protocol, Node-API level and version native/hwmac/version.h states',()=>{
	const contract=readNativeContract(),[arm]=validateNativeFiles('build/native/production',record.sourceId);
	assert.deepEqual([arm.metadata.protocol,arm.metadata.napi,arm.metadata.version],[contract.protocol,contract.napi,contract.version]);
	assert.throws(()=>validateNativeFiles('build/native/production',record.sourceId,{contract:{...contract,version:'9.9.9'}}),new RegExp(`hwmac-arm64\\.node reports native version ${contract.version.replaceAll('.','\\.')}; native/hwmac/version\\.h says 9\\.9\\.9`));
	assert.throws(()=>validateNativeFiles('build/native/production',record.sourceId,{contract:{...contract,protocol:contract.protocol+1}}),/Native protocol/);
	assert.throws(()=>validateNativeFiles('build/native/production',record.sourceId,{contract:{...contract,napi:9}}),/Node-API/);
	assert.throws(()=>validateNativeFiles('build/native/production','0'.repeat(64)),/source/);
	const header=fs.readFileSync('native/hwmac/version.h','utf8');
	assert.deepEqual(readNativeContract(header.replace(/"[0-9.]+"/,'"2.0.0"')),{...contract,version:'2.0.0'});
	for(const name of ['HWMAC_PROTOCOL_VERSION','HWMAC_NAPI_VERSION','HWMAC_NATIVE_VERSION'])assert.throws(()=>readNativeContract(header.replace(`#define ${name} `,'#define OTHER ')),/version\.h lacks/,name);
});
test('the loader contract must agree with the header and the build, or the shipped reader would never load',()=>{
	const text=fs.readFileSync('src/mac/native-contract.ts','utf8');
	assert.deepEqual(verifyLoaderContract(record.sourceId),{...(({protocol,version})=>({protocol,version}))(readNativeContract()),sourceId:record.sourceId});
	assert.throws(()=>verifyLoaderContract(record.sourceId,readNativeContract(),text.replace(/NATIVE_PROTOCOL = \d+/,'NATIVE_PROTOCOL = 2')),/native-contract\.ts says protocol 2/);
	assert.throws(()=>verifyLoaderContract(record.sourceId,readNativeContract(),text.replace(/NATIVE_VERSION = '[^']+'/,"NATIVE_VERSION = '9.9.9'")),/version 9\.9\.9/);
	assert.throws(()=>verifyLoaderContract('f'.repeat(64)),/Run npm run build:native/);
});
test('a missing reader is named, and bytes after the signed image or a machine path refuse the reader',()=>{
	fixture(temp=>{fs.rmSync(path.join(temp,'hwmac-x86_64.node'));assert.throws(()=>validateNativeFiles(temp,record.sourceId),/hwmac-x86_64\.node is missing/);});
	fixture(temp=>{fs.appendFileSync(path.join(temp,'hwmac-arm64.node'),'bad');assert.throws(()=>validateNativeFiles(temp,record.sourceId),/codesign/);});
	for(const [name,leak,named] of [['hwmac-arm64.node','/Users/a/addon.c','/Users/'],['hwmac-x86_64.node','/Volumes/b/addon.c','/Volumes/'],['hwmac-arm64.node','/private/var/folders/x/a.c','/var/folders/']])
		fixture(temp=>{patch(path.join(temp,name),'Native allocation failed.',leak.slice(0,25));assert.throws(()=>validateNativeFiles(temp,record.sourceId),new RegExp(`${name.replaceAll('.','\\.')} carries a machine path \\(${named.replaceAll('/','\\/')}\\); `),leak);});
	for(const name of ['hwmac-arm64.node','hwmac-x86_64.node'])assert.equal(/\/Users\/|\/Volumes\/|\/var\/folders\//.test(fs.readFileSync(path.join('build/native/production',name)).toString('latin1')),false,name);
});
test('a package bin is refused unless native-artifacts.json lists exactly the shipped readers the loader will hash',()=>{
	const hashes=Object.fromEntries(['arm64','x86_64'].map(arch=>[arch,sha(fs.readFileSync(`build/native/production/hwmac-${arch}.node`))]));
	fixture(temp=>{fs.writeFileSync(path.join(temp,'native-artifacts.json'),JSON.stringify(hashes));assert.equal(validateNativeFiles(temp,record.sourceId,{bin:true}).length,2);});
	fixture(temp=>{assert.throws(()=>validateNativeFiles(temp,record.sourceId,{bin:true}),/native-artifacts\.json is missing/);});
	for(const listed of [{...hashes,arm64:'0'.repeat(64)},{arm64:hashes.arm64},{...hashes,universal:hashes.arm64},[hashes.arm64,hashes.x86_64],null])
		fixture(temp=>{fs.writeFileSync(path.join(temp,'native-artifacts.json'),JSON.stringify(listed));assert.throws(()=>validateNativeFiles(temp,record.sourceId,{bin:true}),/does not list exactly/,JSON.stringify(listed));});
});
test('readers expose every segment and every file-backed section, which together end where the file ends',()=>{
	for(const name of ['hwmac-arm64.node','hwmac-x86_64.node']) {
		const facts=readMachO(path.join('build/native/production',name));
		assert.deepEqual(facts.segments.map(segment=>segment.name),['__TEXT','__DATA_CONST','__DATA','__LINKEDIT'],name);
		assert.equal(Math.max(...facts.segments.map(segment=>segment.fileOffset+segment.fileSize)),facts.bytes.length,name);
		assert.ok(facts.sections.some(section=>section.segment==='__TEXT'&&section.name==='__text')&&facts.sections.some(section=>section.name==='__hwmac_meta'),name);
		assert.ok(facts.sections.every(section=>section.offset>0&&section.offset+section.size<=facts.bytes.length),name);
	}
});
test('the native manifest keeps its published fields and records each reader from its own bytes, with no machine path',()=>{
	const run=manifestRun();assert.equal(run.status,0,run.stderr);
	const manifest=JSON.parse(run.manifest),contract=readNativeContract();
	assert.deepEqual(Object.keys(manifest),['schema','protocol','nativeVersion','sourceId','sourceFiles','nodeHeaders','compiler','sdk','entries','napi','deploymentTarget','headerArchiveSha256','toolchain']);
	assert.deepEqual([manifest.schema,manifest.protocol,manifest.nativeVersion,manifest.napi,manifest.sourceId,manifest.compiler,manifest.sdk],[1,contract.protocol,contract.version,contract.napi,record.sourceId,record.compiler,record.sdk]);
	for(const entry of manifest.entries) {
		const bytes=fs.readFileSync(path.join('build/native/production',entry.file)),built=record.records.find(item=>item.kind==='production'&&item.architecture===entry.architecture);
		assert.deepEqual(Object.keys(entry).slice(0,13),['file','architecture','slices','minimumMacOS','sdk','uuid','linked','signature','hardenedRuntime','cdHash','sha256','sliceSha256','bytes'],entry.file);
		assert.deepEqual([entry.sha256,entry.bytes,entry.unsignedSha256,entry.identifier,entry.signature,entry.sourceId],[sha(bytes),bytes.length,built.unsignedSha256,`com.lawrensen.mac.hwmac.production.${entry.architecture}`,'ad-hoc',record.sourceId]);
		for(const part of [...entry.segments,...entry.sections])assert.equal(part.sha256,sha(bytes.subarray(part.fileOffset??part.offset,(part.fileOffset??part.offset)+(part.fileSize??part.size))),`${entry.file} ${part.segment??''}${part.name}`);
	}
	for(const leak of [process.cwd(),os.homedir(),'/Users/'])assert.equal(run.manifest.includes(leak),false,leak);
});
test('the native manifest refuses a reader or build record it cannot vouch for, in one line, and writes nothing',()=>{
	const cases={
		'not a Mach-O':[temp=>fs.writeFileSync(path.join(temp,'production/hwmac-arm64.node'),'not a native module at all'),/hwmac-arm64\.node: Expected one thin 64-bit Mach-O/],
		'a test build':[temp=>fs.copyFileSync('build/native/test/hwmac-x86_64.node',path.join(temp,'production/hwmac-x86_64.node')),/Test native/],
		'appended bytes':[temp=>fs.appendFileSync(path.join(temp,'production/hwmac-arm64.node'),'appended'),/codesign/],
		'a record of other bytes':[temp=>{const file=path.join(temp,'build-record.json'),data=JSON.parse(fs.readFileSync(file));data.records.find(item=>item.kind==='production'&&item.architecture==='arm64').sha256='0'.repeat(64);fs.writeFileSync(file,JSON.stringify(data));},/build-record\.json does not describe hwmac-arm64\.node/],
		'a compiler that is not a version':[temp=>{const file=path.join(temp,'build-record.json');fs.writeFileSync(file,JSON.stringify({...JSON.parse(fs.readFileSync(file)),compiler:'usage: clang [options] file...'}));},/compiler "usage: clang \[options\] file\.\.\." is not a version/],
		'no toolchain record':[temp=>fs.rmSync(path.join(temp,'toolchain.json')),/toolchain\.json is missing beside the readers/],
		'a toolchain record of an older build':[temp=>{const file=path.join(temp,'toolchain.json'),data=JSON.parse(fs.readFileSync(file));data.readers.arm64='0'.repeat(64);fs.writeFileSync(file,JSON.stringify(data));},/toolchain\.json does not describe this build \(readers\); rebuild with npm run build:native/],
	};
	for(const [name,[edit,message]] of Object.entries(cases)) {
		const run=manifestRun(edit);
		assert.equal(run.status,1,name);assert.match(run.stderr,message,name);assert.match(run.stderr,/^native-manifest: [^\n]+\n$/,name);
		assert.doesNotMatch(run.stderr,/RangeError|ERR_OUT_OF_RANGE|at file:/,name);assert.equal(run.manifest,null,name);
	}
	assert.equal(toolchainProblem(record),null);
	for(const [field,value] of [['sdk','unknown'],['deploymentTarget',undefined],['nodeHeaders','v24'],['headerArchiveSha256','abc'],['sourceId','unset']])assert.match(toolchainProblem({...record,[field]:value})??'',new RegExp(`^build-record\\.json ${field} `),field);
});
test('the toolchain record names the compiler, linker, strip, codesign, SDK and macOS build of these readers, and a move is named by tool',()=>{
	const toolchain=JSON.parse(fs.readFileSync('build/native/toolchain.json','utf8'));
	assert.equal(toolchainRecordProblem(toolchain,record),null);
	assert.deepEqual([toolchain.compiler.version,toolchain.sdk.version],[record.compiler,record.sdk]);
	assert.equal(toolchain.codesign.sha256,sha(fs.readFileSync('/usr/bin/codesign')));
	for(const [change,named] of [[{linker:{version:'unknown',sha256:toolchain.linker.sha256}},'linker version'],[{codesign:{}},'codesign'],[{sdk:{version:toolchain.sdk.version}},'sdk'],[{macOSBuild:''},'macOS build'],[{compiler:{...toolchain.compiler,version:'other'}},'compiler version']])
		assert.match(toolchainRecordProblem({...toolchain,...change},record)??'',new RegExp(`\\(${named}\\)`),named);
	assert.deepEqual(movedToolchain(toolchain,toolchain),[]);
	// The same version banner with another binary is still a move.
	assert.deepEqual(movedToolchain({...toolchain,linker:{...toolchain.linker,sha256:'0'.repeat(64)},macOSBuild:'99Z9'},toolchain),['linker','macOSBuild']);
	assert.equal(movedToolchain(toolchain,undefined),null,'1.0.x manifests hold no toolchain record');
});
