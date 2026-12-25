import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EN} from '../../src/i18n-catalog';
import {runtime} from '../../src/mac/runtime';

const WINDOWS_WORDS=/HWiNFO|REALiX|Gadget|Shared Memory|Windows|x64|this PC|hwsm/;
/**
 * Catalog sentences with a Windows word that a Mac never draws, and why. Status faces and sentences come from the Mac status
 * module (#platform/status, src/mac/state-screens.ts), never from src/ui/state-screens.ts; the Gadget statistics line needs a
 * Gadget source, and a Mac has only its own.
 */
const UNREACHABLE_ON_A_MAC:Readonly<Record<string,string>>={
	face:'key status faces come from src/mac/state-screens.ts',
	dial:'dial status faces come from src/mac/state-screens.ts',
	sentence:'status sentences come from src/mac/state-screens.ts',
	'preview.statsGadget':'shown only for a Gadget source'
};
function leaves(node:unknown,path:string):[string,string][] {
	if(typeof node==='string')return [[path,node]];
	if(node===null||typeof node!=='object')return [];
	return Object.entries(node).flatMap(([key,value])=>leaves(value,path?`${path}.${key}`:key));
}
const unreachable=(key:string)=>Object.keys(UNREACHABLE_ON_A_MAC).some(prefix=>key===prefix||key.startsWith(prefix+'.'));

test('every catalog sentence with a Windows word is worded for the Mac or never reached on one',()=>{
	const windows=leaves(EN,'').filter(([,text])=>WINDOWS_WORDS.test(text));
	// 26 at the pinned 1.8 commit (9d2d471e): a smaller count means this check stopped seeing them, not that they went away.
	assert.ok(windows.length>=26,`expected the Windows sentences of the 1.8 catalog, found ${windows.length}`);
	assert.deepEqual(windows.filter(([key])=>runtime.words[key]===undefined&&!unreachable(key)).map(([key])=>key),[],'decide each: a Mac sentence in runtime.words, or a reason in UNREACHABLE_ON_A_MAC');
});
test('each Mac sentence replaces a real catalog key and names no Windows place',()=>{
	const keys=new Set(leaves(EN,'').map(([key])=>key));
	for(const [key,text] of Object.entries(runtime.words)){
		assert.ok(keys.has(key),`${key} is not a catalog key`);
		assert.doesNotMatch(text,WINDOWS_WORDS,key);
	}
});
