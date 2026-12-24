// A person's own calculated reading while only inputs at rest (SensorSnapshot.resting) keep it from a value: it rests with them
// and names them, where one with an input that is truly missing says so as before.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {CalcEditor,calcStateText} from '../../src/editors/calc-editor';
import {calculatedExpressionOf,calculatedInfoOf,parseCalculatedReadings,withCalculatedReadings} from '../../src/hwinfo/calculated';
import {SensorType,type Reading,type SensorSnapshot} from '../../src/hwinfo/types';
import {buildPreview} from '../../src/pi-protocol';
import {rotationReadings,withRestingPlace} from '../../src/rotation';
import {drawStrip} from '../../scripts/lib/strip-rig';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
applyGlobalThemeSettings({theme:'void',typeAccents:'off'});
const LIVE='mac:v1:smc:Mac16%2C8:54703031:temp.v1',PARKED='mac:v1:smc:Mac16%2C8:54703061:temp.v1',GONE='mac:v1:smc:Mac14%2C2:54703061:temp.v1',WATTS='mac:v1:smc:Mac16%2C8:50535452:power.v1';
const id=(letter:string):string=>`calc:${letter.repeat(22)}`,A=id('A'),B=id('B'),C=id('C');
const row=(key:string,inputs:string[],more:object={}):object=>({id:key,op:'avg',inputs,unit:'°C',sensorType:SensorType.Temperature,...more});
const reading=(key:string,label:string,value:number,unit='°C',type=SensorType.Temperature):Reading=>({key,label,unit,value,type,sensorIndex:0,id:0,valueMin:value,valueMax:value,valueAvg:value});
const live=[reading(LIVE,'Perf core 1',50),reading(WATTS,'System power',20,'W',SensorType.Power)];
const base=(parked=true):SensorSnapshot=>{const readings=parked?live:[...live,reading(PARKED,'Perf core 3',40)];return {pollTime:1,version:1,revision:1,sensors:[{index:0,id:1,instance:0,name:'CPU'}],readings,byKey:new Map(readings.map(item=>[item.key,item])),resting:new Map(parked?[[PARKED,{name:'Perf core 3',sensorIndex:0,at:1}]]:[])} as SensorSnapshot;};
const withRows=(rows:object[],parked=true):SensorSnapshot=>withCalculatedReadings(base(parked),parseCalculatedReadings(rows));
const words=(svg:string):string[]=>[...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(match=>match[1]!.replace(/<[^>]+>/g,'').trim());
const state=(snapshot:SensorSnapshot,key:string)=>{const found=snapshot.byKey.get(key)??snapshot.resting?.get(key)?.reading;return found===undefined?undefined:calculatedInfoOf(found)?.state;};

test('it rests under its own name, or a generated one that names the resting input, and is live again with it',()=>{
	const rows=[row(A,[LIVE,PARKED]),row(B,[LIVE,PARKED],{label:'My cores'})],snapshot=withRows(rows),up=withRows(rows,false);
	assert.deepEqual([A,B].map(key=>[snapshot.byKey.has(key),snapshot.resting?.get(key)?.name]),[[false,up.byKey.get(A)!.label],[false,'My cores']]);
	assert.match(snapshot.resting!.get(A)!.name,/Perf core 3/);assert.doesNotMatch(snapshot.resting!.get(A)!.name,/missing/);
	assert.ok(!snapshot.readings.some(item=>item.key===A));assert.equal(state(snapshot,A),'input-resting');
	assert.deepEqual([up.byKey.get(A)?.value,up.resting?.has(A)],[45,false]);assert.ok(snapshot.resting!.has(PARKED),'the provider\'s own stay listed');
	assert.deepEqual(words(compose({readingKey:B} as ReadingSettings,{state:'ok',source:'mac',snapshot},false)),['My cores','No value now']);
	assert.equal(buildPreview({state:'ok',source:'mac',snapshot},{readingKey:B} as never,true,{kind:'key'}).resting?.hint,'The key shows "No value now". Mac Sensors works it out from other readings, and at least one of them has no usable value to give right now. It shows again as soon as there is one; you don\'t need to change anything.');
});
test('one on a resting calculated reading rests too, and any other fault still wins',()=>{
	const snapshot=withRows([row(A,[LIVE,PARKED]),row(B,[A,LIVE]),row(C,[LIVE,PARKED,GONE])]);
	assert.deepEqual([state(snapshot,A),state(snapshot,B),snapshot.byKey.has(B)],['input-resting','input-resting',false]);assert.match(snapshot.resting!.get(B)!.name,/\(.*Perf core 3.*\)/,'in parentheses, as when it is live');
	assert.deepEqual([state(snapshot,C),calculatedInfoOf(snapshot.byKey.get(C)!)?.failedInput,snapshot.resting!.has(C)],['input-missing',GONE,false]);
	assert.match(snapshot.byKey.get(C)!.label,/Perf core 3.*missing reading/,'only the missing one is called missing');
	for(const inputs of [[PARKED,WATTS],[WATTS,PARKED]])assert.equal(state(withRows([row(A,inputs)]),A),'unit-mismatch');
	const before=base();assert.equal(before.resting!.size,1);withCalculatedReadings(before,parseCalculatedReadings([row(A,[LIVE,PARKED])]));assert.equal(before.resting!.size,1,'the provider\'s snapshot is never changed');
	const idle=base(false);assert.equal(withCalculatedReadings(idle,parseCalculatedReadings([row(A,[LIVE,PARKED])])).resting,idle.resting,'nothing copied when nothing new rests');
});
test('one whose inputs are still on their way waits with them, and so does one on it, but not one with a missing input',()=>{
	const awaited=(rows:object[]):SensorSnapshot=>withCalculatedReadings({...base(),resting:new Map(),awaiting:[PARKED.slice(0,11)]},parseCalculatedReadings(rows));
	const snapshot=awaited([row(A,[LIVE,PARKED]),row(B,[A,LIVE]),row(C,[LIVE,PARKED,'mac:v1:health:gone'])]);
	assert.deepEqual([snapshot.awaiting,[A,B].map(key=>snapshot.byKey.has(key)||snapshot.resting?.has(key)===true)],[[PARKED.slice(0,11),A,B],[false,false]]);
	for(const key of [A,B]) {
		const settings={readingKey:key};
		assert.deepEqual(words(compose(settings as ReadingSettings,{state:'ok',source:'mac',snapshot},false)),['Reading sensors','please wait']);
		const strip=drawStrip([{key:LIVE,label:'Perf core 1',unit:'°C',value:50}],{style:'trend',series:[{key},{key:LIVE}]},4,snapshot).words.join('|');
		assert.match(strip,/Calculated reading please wait/);assert.doesNotMatch(strip,/calc:|missing|not found/);
	}
	assert.deepEqual([state(snapshot,C),calculatedInfoOf(snapshot.byKey.get(C)!)?.failedInput],['input-missing','mac:v1:health:gone']);
	const still=base();assert.equal(withCalculatedReadings({...still,awaiting:['mac:v1:health:']},parseCalculatedReadings([row(A,[LIVE,WATTS],{op:'max'})])).awaiting?.length,1,'nothing added when nothing new waits');
});
test('it knows its own place, and a dial on the only one moves through the whole list',()=>{
	const mixed=withRows([row(A,[LIVE,WATTS],{op:'max'}),row(B,[LIVE,PARKED]),row(C,[LIVE,LIVE+'x'])]),place=mixed.resting!.get(B)!;
	assert.equal(mixed.sensors[place.sensorIndex]?.name,mixed.sensors.at(-1)?.name);assert.equal(place.at,mixed.readings.length-1);
	const lone=withRows([row(A,[LIVE,PARKED])]);assert.equal(lone.resting!.get(A)!.sensorIndex,-1);
	assert.deepEqual(rotationReadings(undefined,A,withRestingPlace(lone,A)).map(item=>item.key),[LIVE,WATTS,A]);
});
test('Calculated readings in the panel names the resting input and says why there is no value',()=>{
	const rows=[row(A,[LIVE,PARKED]),row(B,[LIVE,GONE])],snapshot=withRows(rows);
	const editor=new CalcEditor({status:()=>({state:'ok',source:'mac',snapshot}),linked:()=>base(),globals:()=>({calculatedReadings:rows as never}),dataUnits:()=>'decimal',mintId:()=>C});
	const [resting,missing]=editor.workspace().rows;
	assert.equal(resting?.stateText,'Perf core 3 has no value now.');assert.equal(resting?.label,snapshot.resting!.get(A)!.name);
	assert.deepEqual(resting?.inputs.map(input=>[input.label,input.source,input.present]),[['Perf core 1','CPU',true],['Perf core 3','no value right now',true]]);
	assert.match(resting?.expression??'',/Perf core 3/);assert.doesNotMatch(resting?.expression??'',/missing/);
	assert.match(missing?.stateText??'',/^No value: an input is missing/);assert.deepEqual(missing?.inputs[1],{key:GONE,label:'Missing reading',source:'',present:false});
	// An edit that keeps the inputs previews by the same name and can be saved.
	const draft={op:'max' as const,inputs:[LIVE,PARKED],percent:false,label:''},preview=editor.preview(draft,A);
	assert.deepEqual([preview.ok,preview.stateText],[true,'Perf core 3 has no value now.']);assert.match(preview.generatedLabel,/Perf core 3/);
	assert.equal(editor.plan(rows,{op:'update',id:A,draft}).ok,true);
	assert.match(calculatedExpressionOf(A,parseCalculatedReadings(rows),snapshot)??'',/Perf core 3/);
});
test('the reason leads with the resting input, and a refused delete names the resting reading that uses it',()=>{
	assert.deepEqual([calcStateText('input-resting','Time to full'),calcStateText('input-resting')],['Time to full has no value now.','An input has no value now.']);
	const rows=[row(A,[LIVE,PARKED]),row(B,[A,LIVE],{label:'Nested'})];
	for(const parked of [true,false]) {
		const snapshot=withRows(rows,parked),editor=new CalcEditor({status:()=>({state:'ok',source:'mac',snapshot}),linked:()=>base(parked),globals:()=>({calculatedReadings:rows as never}),dataUnits:()=>'decimal',mintId:()=>C});
		assert.equal(snapshot.byKey.has(B),!parked);assert.deepEqual([editor.labelOf(B),editor.labelOf(C),editor.labelOf(undefined)],['Nested',undefined,undefined]);
	}
});
