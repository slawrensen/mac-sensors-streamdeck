// The Mac words and units of the staged panels, proven against the readings a Mac lists (sensor-list.ts).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stagedModels} from './sensor-list';

type Model={isDeleteKey:(ev:unknown)=>boolean};
const model=stagedModels().hwModel as Model;

test('the key a Mac prints as delete removes, and its shortcuts do not',()=>{
	const press=(key:string,held:object={})=>model.isDeleteKey({key,metaKey:false,altKey:false,ctrlKey:false,...held});
	assert.equal(press('Backspace'),true);assert.equal(press('Delete'),true);
	for(const held of [{metaKey:true},{altKey:true},{ctrlKey:true}])assert.equal(press('Backspace',held),false);
	for(const key of ['F2','Home','Enter','d'])assert.equal(press(key),false);
});
