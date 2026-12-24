import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {test} from 'node:test';
import {nativeExpectationsFromManifest,validatePack,payloadOf} from '../../scripts/lib/pack-validation.mjs';
import {writeZip} from '../../scripts/lib/zip.mjs';
import {NATIVE_MEMBERS,PANEL_MEMBERS,PLUGIN_ROOT,SHIPPED_MEMBERS} from '../../scripts/lib/pack-contract.mjs';
// The real archive exists after npm run pack; the qualify archive stage validates it and then runs this file. Without it, only the
// archive-independent checks below run.
const RELEASE='release/com.lawrensen.mac.streamDeckPlugin',bytes=fs.existsSync(RELEASE)?fs.readFileSync(RELEASE):null,payload=bytes&&payloadOf(bytes);
const real={skip:bytes===null&&`no ${RELEASE}; npm run pack writes it`};
const version=JSON.parse(fs.readFileSync('package.json')).version,record=JSON.parse(fs.readFileSync('build/native/build-record.json'));
const entries=()=>[...payload].map(([name,data])=>({name:PLUGIN_ROOT+'/'+name,data}));
const validate=archiveBytes=>validatePack({archiveBytes,packageVersion:version,sourceId:record.sourceId});
test('actual CLI archive validates and each extracted member is present',real,()=>{assert.equal(validate(bytes).members,payload.size);});
test('duplicate, traversal, missing and unexpected archive members fail',real,()=>{
	const base=entries();assert.throws(()=>validate(writeZip([...base,base[0]])),/Duplicate/);
	assert.throws(()=>validate(writeZip([...base,{name:PLUGIN_ROOT+'/../outside',data:Buffer.from('x')}])),/Unsafe/);
	assert.throws(()=>validate(writeZip(base.slice(1))),/Missing/);
	assert.throws(()=>validate(writeZip([...base,{name:PLUGIN_ROOT+'/debug.log',data:Buffer.from('x')}])),/Unknown/);
});
test('renamed test addon and a test-policy bundle are refused inside an otherwise valid archive',real,()=>{
	let changed=entries().map(entry=>entry.name.endsWith('/hwmac-arm64.node')?{...entry,data:fs.readFileSync('build/native/test/hwmac-arm64.node')}:entry);
	assert.throws(()=>validate(writeZip(changed)),/Test native/);
	changed=entries().map(entry=>entry.name.endsWith('/plugin.js')?{...entry,data:Buffer.concat([entry.data,Buffer.from('\nglobalThis.__MAC_SENSORS_TEST_BUILD__=true;')])}:entry);
	assert.throws(()=>validate(writeZip(changed)),/Platform name/);
});
test('wrong version and leaked private paths cannot pass the archive gate',real,()=>{
	let changed=entries().map(entry=>entry.name.endsWith('/manifest.json')?{...entry,data:Buffer.from(JSON.stringify({...JSON.parse(entry.data),Version:'9.9.9.0'}))}:entry);assert.throws(()=>validate(writeZip(changed)),/version/);
	changed=entries().map(entry=>entry.name.endsWith('/plugin.js')?{...entry,data:Buffer.concat([entry.data,Buffer.from('\n// /Users/private-person/secret')])}:entry);assert.throws(()=>validate(writeZip(changed)),/Private material/);
});
test('the actual archive matches a native manifest of its own readers and refuses one of other bytes',real,()=>{
	const own=new Map(NATIVE_MEMBERS.map(member=>[member,validate(bytes).payload[member]]));
	assert.equal(validatePack({archiveBytes:bytes,packageVersion:version,sourceId:record.sourceId,expectedNative:own}).nativeManifest,true);
	assert.throws(()=>validatePack({archiveBytes:bytes,packageVersion:version,sourceId:record.sourceId,expectedNative:new Map([...own,[NATIVE_MEMBERS[0],'0'.repeat(64)]])}),/is not the reader the native manifest records \(000000000000\)/);
});
test('the pack contract ships every settings panel file the build stages, and no other',()=>{
	// scripts/stage-panels.mjs stages each file of the panel source folder, so the contract follows that folder: 1.8 added
	// pi-calc.js, pi-client.js, pi-links.js, pi-strings.js, pi-strip-model.js and pi-strip.js and removed sdpi-components.js.
	assert.deepEqual([...PANEL_MEMBERS].sort(),fs.readdirSync(PLUGIN_ROOT+'/ui').map(file=>'ui/'+file).sort());
	assert.ok(PANEL_MEMBERS.every(member=>SHIPPED_MEMBERS.includes(member))&&NATIVE_MEMBERS.every(member=>SHIPPED_MEMBERS.includes(member)));
	assert.equal(new Set(SHIPPED_MEMBERS).size,SHIPPED_MEMBERS.length);
});
test('every script and stylesheet a settings panel loads is in the package',()=>{
	// A new upstream panel script passes the member checks until its page asks for it, so read the pages themselves.
	let references=0;
	for(const page of PANEL_MEMBERS.filter(member=>member.endsWith('.html')))for(const [,url] of fs.readFileSync(PLUGIN_ROOT+'/'+page,'utf8').matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) {
		if(/^[a-z]+:/.test(url))continue;
		references++;assert.ok(SHIPPED_MEMBERS.includes(new URL(url,'file:///'+page).pathname.slice(1)),`${page} loads ${url}, which does not ship`);
	}
	assert.ok(references>=8,`only ${references} references found`);
});
test('a native manifest holds the packed readers to the hashes it records, before anything is extracted',()=>{
	// Every contract member present, so only the native-manifest check and then the manifest version can stop it.
	const archive=writeZip(SHIPPED_MEMBERS.map(member=>({name:PLUGIN_ROOT+'/'+member,data:Buffer.from(member==='manifest.json'?'{"Version":"0.0.0.0"}':member)})));
	const members=payloadOf(archive),own=new Map(NATIVE_MEMBERS.map(member=>[member,createHash('sha256').update(members.get(member)).digest('hex')])),check=expectedNative=>()=>validatePack({archiveBytes:archive,packageVersion:version,sourceId:record.sourceId,expectedNative});
	assert.throws(check(own),/Package version mismatch/,'the readers match, so the next check is the one that fails');
	assert.throws(check(new Map([...own,[NATIVE_MEMBERS[1],'1'.repeat(64)]])),new RegExp(`^Error: ${NATIVE_MEMBERS[1]} in the archive \\([0-9a-f]{12}\\) is not the reader the native manifest records \\(111111111111\\)$`));
	assert.throws(check(new Map([[NATIVE_MEMBERS[0],own.get(NATIVE_MEMBERS[0])]])),new RegExp(`The native manifest does not describe ${NATIVE_MEMBERS[1]}`));
	assert.throws(check(new Map([...own,['bin/other.node','2'.repeat(64)]])),/The native manifest describes bin\/other\.node, which the archive does not carry/);
});
test('native expectations come from the entries scripts/native-manifest.mjs writes',()=>{
	const manifest={schema:1,sourceId:'a'.repeat(64),entries:[{file:'hwmac-arm64.node',architecture:'arm64',sha256:'1'.repeat(64)},{file:'hwmac-x86_64.node',architecture:'x86_64',sha256:'2'.repeat(64)}]};
	assert.deepEqual([...nativeExpectationsFromManifest(manifest)],[['bin/hwmac-arm64.node','1'.repeat(64)],['bin/hwmac-x86_64.node','2'.repeat(64)]]);
	assert.deepEqual([...nativeExpectationsFromManifest({entries:[{file:'hwmac-arm64.node',sha256:'not a hash'}]})],[]);
	for(const wrong of [{},{entries:{}},null])assert.throws(()=>nativeExpectationsFromManifest(wrong),/no entries list/);
});
