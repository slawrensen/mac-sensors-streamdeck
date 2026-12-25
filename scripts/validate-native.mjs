// Reject unsupported or test artifacts before they can enter a release archive.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {verifyNativeSources} from './native-source-id.mjs';
import {readMachO,versionText} from './lib/macho.mjs';
// A build directory or home folder inside a reader would differ per checkout and name the builder; -ffile-prefix-map and strip keep them
// out (scripts/build-native.mjs). Checkouts and runners sit under /Users, temporary build roots under /var/folders.
const MACHINE_PATH=/\/Users\/|\/Volumes\/|\/var\/folders\//;
/** The gate follows the protocol, Node-API level and version native/hwmac/version.h compiles in, never a copy of them. */
export function readNativeContract(header=fs.readFileSync('native/hwmac/version.h','utf8')) {
	const protocol=/^#define HWMAC_PROTOCOL_VERSION ([0-9]+)$/m.exec(header)?.[1],napi=/^#define HWMAC_NAPI_VERSION ([0-9]+)$/m.exec(header)?.[1],version=/^#define HWMAC_NATIVE_VERSION "([0-9]+\.[0-9]+\.[0-9]+)"$/m.exec(header)?.[1];
	if(!protocol||!napi||!version)throw new Error('native/hwmac/version.h lacks HWMAC_PROTOCOL_VERSION, HWMAC_NAPI_VERSION or HWMAC_NATIVE_VERSION');
	return {protocol:Number(protocol),napi:Number(napi),version};
}
/** The loader refuses a reader whose report differs from src/mac/native-contract.ts, so a contract that disagrees with the header or the build would ship a reader that never loads. */
export function verifyLoaderContract(sourceId,contract=readNativeContract(),text=fs.readFileSync('src/mac/native-contract.ts','utf8')) {
	const protocol=Number(/^export const NATIVE_PROTOCOL = ([0-9]+);$/m.exec(text)?.[1]),version=/^export const NATIVE_VERSION = '([^']+)';$/m.exec(text)?.[1],loaderSource=/^export const NATIVE_SOURCE_ID = '([0-9a-f]{64})';$/m.exec(text)?.[1];
	if(protocol!==contract.protocol||version!==contract.version||loaderSource!==sourceId)throw new Error(`src/mac/native-contract.ts says protocol ${protocol}, version ${version}, source ${String(loaderSource).slice(0,12)}; native/hwmac/version.h and the build say protocol ${contract.protocol}, version ${contract.version}, source ${sourceId.slice(0,12)}. Run npm run build:native.`);
	return {protocol,version,sourceId:loaderSource};
}
export function validateNativeFiles(directory,sourceId,{bin=false,contract=readNativeContract()}={}) {
	const allowed=new Set(['hwmac-arm64.node','hwmac-x86_64.node',...(bin?['plugin.js','package.json','native-artifacts.json']:[])]);
	for(const name of fs.readdirSync(directory))if(!allowed.has(name)||!fs.lstatSync(path.join(directory,name)).isFile())throw new Error(`Unexpected native file: ${name}`);
	const results=[];
	for(const [filename,architecture] of [['hwmac-arm64.node','arm64'],['hwmac-x86_64.node','x64']]) {
		const file=path.join(directory,filename);
		const stat=fs.lstatSync(file,{throwIfNoEntry:false});
		if(!stat)throw new Error(`${filename} is missing; run npm run build:native`);
		if(stat.isSymbolicLink())throw new Error('Native symlinks are not allowed');
		let facts;try{facts=readMachO(file);}catch(error){throw new Error(`${filename}: ${error.message}`,{cause:error});}
		const info=facts.metadata;
		if(facts.architecture!==architecture||info.arch!==architecture)throw new Error('Wrong native architecture');
		if(info.testHooks!==0)throw new Error('Test native artifacts cannot ship');
		if(info.protocol!==contract.protocol)throw new Error(`Native protocol ${info.protocol} in ${filename} is not ${contract.protocol} from native/hwmac/version.h`);
		if(info.version!==contract.version)throw new Error(`${filename} reports native version ${info.version}; native/hwmac/version.h says ${contract.version}`);
		if(info.napi!==contract.napi||info.platform!=='darwin'||info.sourceId!==sourceId)throw new Error(`${filename} reports Node-API ${info.napi}, platform ${info.platform}, source ${String(info.sourceId).slice(0,12)}; this build is Node-API ${contract.napi}, darwin, source ${sourceId.slice(0,12)}`);
		if(facts.minimumOS>((13<<16)|(5<<8)))throw new Error('Native deployment minimum exceeds macOS13.5');
		// Only the matched prefix is named: the rest of a leaked path is the builder's.
		const leak=MACHINE_PATH.exec(facts.bytes.toString('latin1'))?.[0];
		if(leak)throw new Error(`${filename} carries a machine path (${leak}); the build must keep source and build directories out of the reader`);
		// --strict also refuses bytes after the signed image.
		execFileSync('codesign',['--verify','--strict',file],{stdio:['ignore','pipe','pipe']});
		results.push({file:filename,architecture,minimumMacOS:versionText(facts.minimumOS),sdk:versionText(facts.sdk),uuid:facts.uuid,sha256:createHash('sha256').update(facts.bytes).digest('hex'),metadata:info});
	}
	// The loader refuses a reader whose SHA-256 differs from this list (src/mac/bridge.ts), so a pack whose list is stale would never load.
	if(bin) {
		let listed;try{listed=JSON.parse(fs.readFileSync(path.join(directory,'native-artifacts.json'),'utf8'));}catch{throw new Error('native-artifacts.json is missing or unreadable; the loader refuses every reader without it');}
		const shipped=Object.fromEntries(results.map(result=>[result.architecture==='x64'?'x86_64':result.architecture,result.sha256]));
		if(!listed||typeof listed!=='object'||Array.isArray(listed)||JSON.stringify(Object.keys(listed).sort())!==JSON.stringify(Object.keys(shipped).sort())||Object.entries(shipped).some(([name,hash])=>listed[name]!==hash))throw new Error('native-artifacts.json does not list exactly the SHA-256 of the shipped readers; the loader would refuse them');
	}
	return results;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
	const directory=process.argv[2]??'build/native/production';
	const record=JSON.parse(fs.readFileSync('build/native/build-record.json','utf8'));
	verifyNativeSources(record);verifyLoaderContract(record.sourceId);
	console.log(JSON.stringify(validateNativeFiles(directory,record.sourceId,{bin:process.argv.includes('--bin')}),null,2));
}
