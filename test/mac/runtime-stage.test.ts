import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
import {parseAst} from 'rollup/parseAst';
import {BUNDLE_FORBIDDEN, runtimeStageRules, stageRuntimeText, windowsNamesIn} from '../../scripts/lib/runtime-stage.mjs';
import {EN, PANEL} from '../../src/i18n-catalog';
import {statusDialText, statusScreen, statusSentence} from '../../src/mac/state-screens';
import type {PollerStatus} from '../../src/poller';

const WINDOWS_WORDS=/HWiNFO|REALiX|HWINFO_|Gadget|Shared Memory|Windows|x64|this PC|hwsm/;
const rules=runtimeStageRules();

/** The catalog module as the bundle compiles it: TypeScript's own emit, the text the rollup step stages. */
function compiled(file:string):string {
	return ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
}
function leaves(node:unknown,path=''):[string,string][] {
	if(typeof node==='string')return [[path,node]];
	if(node===null||typeof node!=='object')return [];
	return Object.entries(node).flatMap(([key,value])=>leaves(value,path?`${path}.${key}`:key));
}
async function stagedCatalog():Promise<{EN:typeof EN;PANEL:typeof PANEL}> {
	const text=stageRuntimeText('src/i18n-catalog.ts',compiled('src/i18n-catalog.ts'),rules['src/i18n-catalog.ts']!);
	return import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`) as Promise<{EN:typeof EN;PANEL:typeof PANEL}>;
}
const unavailable=(reason:string)=>({state:'unavailable',reason} as unknown as PollerStatus);

test('every runtime text rule names a copied module and matches its count in the compiled text',()=>{
	assert.deepEqual(Object.keys(rules),['src/i18n-catalog.ts']);
	for(const [file,list] of Object.entries(rules))assert.doesNotThrow(()=>stageRuntimeText(file,compiled(file),list));
});

test('the staged catalog keeps every key and carries no Windows word',async()=>{
	const staged=await stagedCatalog();
	for(const [name,before,after] of [['EN',EN,staged.EN],['PANEL',PANEL,staged.PANEL]] as const){
		assert.deepEqual(leaves(after).map(([key])=>key),leaves(before).map(([key])=>key),`${name} keys`);
		assert.deepEqual(leaves(after).filter(([,text])=>WINDOWS_WORDS.test(text)),[],name);
	}
	assert.equal(BUNDLE_FORBIDDEN.test(JSON.stringify(staged)),false);
});

test('each Windows status entry reads as the Mac draws the state a Mac shows instead',async()=>{
	const {EN:staged}=await stagedCatalog();
	const key=(reason:string)=>{const lines=statusScreen(unavailable(reason))!.lines;return {title:lines[0],hint:lines[1]};};
	const dial=(reason:string)=>{const text=statusDialText(unavailable(reason))!;return {title:text.title,value:text.value};};
	// A Mac source never reports these Windows states; its status module draws any state it does not name as a source error.
	for(const state of ['notRunning','disabled'] as const){
		assert.deepEqual(staged.face[state],key('source-error'),state);
		assert.deepEqual(staged.dial[state],dial('source-error'),state);
		assert.equal(staged.sentence[state],statusSentence(unavailable('source-error')),state);
	}
	assert.deepEqual(staged.face.gadgetEmpty,key('no-readable-sensors'));
	assert.deepEqual(staged.dial.gadgetEmpty,dial('no-readable-sensors'));
	assert.equal(staged.sentence.gadgetEmpty,statusSentence(unavailable('no-readable-sensors')));
	assert.deepEqual(staged.face.unsupported,key('unsupported-platform'));
	assert.equal(staged.dial.unsupported.title,dial('unsupported-platform').title);
	assert.equal(staged.sentence.unsupported,statusSentence(unavailable('unsupported-platform')));
	assert.equal(staged.sentence.accessDenied,statusSentence(unavailable('access-denied')));
	assert.equal(staged.sentence.bridgeFailed,statusSentence(unavailable('bridge-failed')));
	const stale=statusSentence({state:'stale'} as unknown as PollerStatus);
	assert.equal(staged.sentence.sharedStale,stale);
	assert.equal(staged.sentence.gadgetStale,stale);
});

test('a moved anchor stops staging instead of shipping unstaged text',()=>{
	const list=rules['src/i18n-catalog.ts']!;
	assert.throws(()=>stageRuntimeText('src/i18n-catalog.ts',compiled('src/i18n-catalog.ts').replace(list[0]!.before,''),list),/anchor changed \(0\/1\)/);
});

test('the bundle check reads strings, template parts and names, never comments',()=>{
	const code='/** HWiNFO in a comment */\nconst a="Start HWiNFO";const b=`x ${a} REALiX`;process.env.HWINFO_BG_ALIGNMENT;const c="Mac Sensors";';
	assert.deepEqual(windowsNamesIn(parseAst(code)),['Start HWiNFO',' REALiX','HWINFO_BG_ALIGNMENT']);
	assert.deepEqual(windowsNamesIn(parseAst('/* HWiNFO */ const ok="Source error";')),[]);
});
