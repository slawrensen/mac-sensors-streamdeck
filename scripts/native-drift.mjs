import fs from 'node:fs';
import {movedToolchain} from './native-toolchain.mjs';
const current=JSON.parse(fs.readFileSync(process.argv[2]??'build/native-manifest.json','utf8'));
if(!process.argv[3]){console.log('No previous native manifest; this release establishes the baseline');process.exit(0);}
const previous=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const moved=current.entries.filter(entry=>previous.entries.find(old=>old.architecture===entry.architecture)?.sha256!==entry.sha256).map(entry=>entry.architecture);
const sourceChanged=current.sourceId!==previous.sourceId,toolchainChanged=current.compiler!==previous.compiler||current.sdk!==previous.sdk,tools=movedToolchain(current.toolchain,previous.toolchain);
console.log(JSON.stringify({moved,sourceChanged,toolchainChanged,tools,current:{compiler:current.compiler,sdk:current.sdk},previous:{compiler:previous.compiler,sdk:previous.sdk}}));
// Only a native source change explains new addon bytes; a compiler or SDK move alone must not pass silently. The previous readers are
// not carried forward: raising HWMAC_NATIVE_VERSION in native/hwmac/version.h owns the new bytes, and the release then qualifies them.
if(moved.length&&!sourceChanged)throw new Error(`Unexplained native byte drift for ${moved.join(', ')}: native sources unchanged, toolchainChanged ${toolchainChanged}, tools moved ${tools===null?'not recorded by both releases':tools.join(', ')||'none'}. Restore the toolchain, or raise HWMAC_NATIVE_VERSION in native/hwmac/version.h to release and qualify the new bytes.`);
