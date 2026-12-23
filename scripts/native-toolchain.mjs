// Records the exact tools behind the native readers just built: build-record.json names the compiler banner and SDK version, which
// can stay the same while the linker, strip or codesign beneath them moves. npm run build:native runs this straight after the build;
// the native manifest publishes it and scripts/native-drift.mjs names what moved since the last release. No path is recorded.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
/** An Apple build number, as 26C57; a missing one reads "undefined" and fails on its first letter. */
const BUILD=/^\d+[A-Z]\w+$/;
export const TOOLS=['compiler','linker','strip','codesign'];
const sha256=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/** The first line a tool prints on either stream (ld reports its version on stderr); a tool that cannot answer is refused, never recorded as unknown. */
function line(command,...args) {
	const result=spawnSync(command,args,{encoding:'utf8'}),text=((result.stdout??'')+(result.stderr??'')).trim().split('\n')[0];
	if(result.status!==0||!text)throw new Error(`${path.basename(command)} ${args.join(' ')} failed${result.error?`: ${result.error.message}`:''}`);
	return text;
}
/** The production reader hashes tie the record to one build, so a record left by an older build cannot describe new readers. */
export const readerHashes=record=>Object.fromEntries((record.records??[]).filter(item=>item.kind==='production').map(item=>[item.architecture,item.sha256]).sort());
export function collectToolchain(record) {
	const compiler=line('xcrun','--find','clang'),linker=line(compiler,'-print-prog-name=ld'),strip=line('xcrun','--find','strip'),codesign='/usr/bin/codesign';
	return {schema:1,readers:readerHashes(record),
		compiler:{version:line(compiler,'--version'),sha256:sha256(compiler)},
		linker:{version:line(linker,'-v'),sha256:sha256(linker)},
		strip:{sha256:sha256(strip)},
		// codesign has no version of its own; it ships with macOS.
		codesign:{sha256:sha256(codesign)},
		sdk:{version:line('xcrun','--sdk','macosx','--show-sdk-version'),build:line('xcrun','--sdk','macosx','--show-sdk-build-version')},
		macOSBuild:line('sw_vers','-buildVersion')};
}
/** Why a toolchain record cannot describe the build record's readers, or null. */
export function toolchainRecordProblem(toolchain,record) {
	const wrong=[];
	for(const tool of TOOLS)if(!/^[0-9a-f]{64}$/.test(String(toolchain?.[tool]?.sha256)))wrong.push(tool);
	if(toolchain?.compiler?.version!==record.compiler)wrong.push('compiler version');
	if(toolchain?.sdk?.version!==record.sdk||!BUILD.test(toolchain?.sdk?.build))wrong.push('sdk');
	if(!/PROJECT:ld\S*-[\d.]+/.test(String(toolchain?.linker?.version)))wrong.push('linker version');
	if(!BUILD.test(toolchain?.macOSBuild))wrong.push('macOS build');
	if(JSON.stringify(toolchain?.readers)!==JSON.stringify(readerHashes(record)))wrong.push('readers');
	return wrong.length?`toolchain.json does not describe this build (${wrong.join(', ')}); rebuild with npm run build:native`:null;
}
/** The tools and SDK that differ between two manifests, or null when either release did not record them (1.0.x). */
export function movedToolchain(current,previous) {
	if(!current||!previous)return null;
	return [...TOOLS,'sdk','macOSBuild'].filter(name=>JSON.stringify(current[name])!==JSON.stringify(previous[name]));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
	const directory=process.argv[2]??'build/native',record=JSON.parse(fs.readFileSync(path.join(directory,'build-record.json'),'utf8'));
	const toolchain=collectToolchain(record),problem=toolchainRecordProblem(toolchain,record);if(problem)throw new Error(problem);
	fs.writeFileSync(path.join(directory,'toolchain.json'),JSON.stringify(toolchain,null,2)+'\n');
	console.log(JSON.stringify({linker:toolchain.linker.version,sdk:toolchain.sdk,macOSBuild:toolchain.macOSBuild}));
}
