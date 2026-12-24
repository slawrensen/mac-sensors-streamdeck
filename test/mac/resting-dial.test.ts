// A dial never gets stuck on a resting reading (SensorSnapshot.resting): turns, jumps and auto cycle move off it from its own
// place, while a missing one still holds. The real SensorDialAction over a fake host, and the real multi-row faces.
import assert from 'node:assert/strict';
import {mock,test} from 'node:test';
import {composeDialSvg,SensorDialAction,type DialSettings,type InstanceState} from '../../src/actions/sensor-dial';
import {IDLE_GESTURE} from '../../src/gestures';
import {SensorType,type Reading,type SensorSnapshot} from '../../src/hwinfo/types';
import {buildPreview} from '../../src/pi-protocol';
import type {PollerStatus} from '../../src/poller';
import {poller} from '../../src/mac/poller';
import {SessionStatsStore} from '../../src/stats';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
applyGlobalThemeSettings({theme:'void',typeAccents:'off'});
/** The list as this Mac has it, group by group; the ones named in `away` give no value. */
const LIST:[key:string,label:string,sensor:string,value:number][]=[['cpu','CPU usage','CPU',21],['core','Perf core 3','CPU',45],['ram','RAM used','Memory',18],['charge','Battery charge','Battery',76],['empty','Time to empty','Battery',116],['full','Time to full','Battery',42],['fan','Fan 1','Fans',2300]];
function snapshotOf(resting:readonly string[],missing:readonly string[]=[]):SensorSnapshot {
	const live=LIST.filter(([key])=>!resting.includes(key)&&!missing.includes(key)),names=[...new Set(live.map(([,,sensor])=>sensor))];
	const readings=live.map(([key,label,sensor,value],id):Reading=>({key,label,unit:'%',value,type:SensorType.Usage,sensorIndex:names.indexOf(sensor),id,valueMin:value,valueMax:value,valueAvg:value}));
	const place=(key:string)=>{const [,name,sensor]=LIST.find(item=>item[0]===key)!,before=LIST.slice(0,LIST.findIndex(item=>item[0]===key));return {name,sensorIndex:names.indexOf(sensor),at:before.filter(([other])=>readings.some(reading=>reading.key===other)).length};};
	return {pollTime:1,version:1,revision:1,sensors:names.map((name,index)=>({index,id:index,instance:0,name})),readings,byKey:new Map(readings.map(reading=>[reading.key,reading])),resting:new Map(resting.map(key=>[key,place(key)]))};
}
const ok=(resting:readonly string[],missing:readonly string[]=[]):Extract<PollerStatus,{state:'ok'}>=>({state:'ok',source:'mac',snapshot:snapshotOf(resting,missing)});
interface Boundary {
	instances:Map<string,InstanceState>;hidden:Map<string,unknown>;
	renderAll():void;pushPanelPreview():void;pushTriggerDescriptions():void;traceGesture():void;
	executeCommand(action:unknown,state:InstanceState,command:string,ticks:number):Promise<void>;
	onDialRotate(event:unknown):Promise<void>;onTouchTap(event:unknown):Promise<void>;onPollerTick(status:PollerStatus):void;
}
async function dial(settings:DialSettings,status:PollerStatus,run:(f:{state:InstanceState;writes:DialSettings[];step(ticks:number,command?:string):Promise<string|undefined>;turn(ticks:number,pressed?:boolean):Promise<string|undefined>;tap(x:number):Promise<string|undefined>;tick(at:number,next?:PollerStatus):string|undefined})=>Promise<void>):Promise<void> {
	let now=1000,current=status;
	const state:InstanceState={settings,stats:new SessionStatsStore(),statMode:'current',lastFeedback:'',nextCycleAt:null,cyclePaused:false,pinned:false,gesture:IDLE_GESTURE,overlay:null,overlayTimer:null,deviceId:'fixture',pendingAlertUnitStamp:false};
	const action=Object.create(SensorDialAction.prototype) as Boundary,writes:DialSettings[]=[];
	action.instances=new Map([['d',state]]);action.hidden=new Map();Object.defineProperty(action,'strip',{value:{claims:()=>false}});
	action.renderAll=action.pushPanelPreview=action.pushTriggerDescriptions=action.traceGesture=()=>{};
	const handle={id:'d',device:{id:'fixture',name:'Fixture'},coordinates:{column:0,row:0},isDial:()=>true,setFeedback:async()=>{},setSettings:async(next:DialSettings)=>void writes.push({...next})};
	Object.defineProperty(action,'actions',{get:()=>[handle]});
	const mocks=[mock.method(poller,'getStatus',()=>current),mock.method(performance,'now',()=>now)],on=()=>state.settings.readingKey;
	try {
		await run({state,writes,
			step:async(ticks,command='step')=>{await action.executeCommand(handle,state,command,ticks);return on();},
			turn:async(ticks,pressed=false)=>{now+=50;await action.onDialRotate({action:handle,payload:{ticks,pressed,coordinates:{column:0,row:0}}});return on();},
			tap:async(x)=>{now+=50;await action.onTouchTap({action:handle,payload:{hold:false,tapPos:[x,50],coordinates:{column:0,row:0}}});return on();},
			tick:(at,next)=>{now=at;if(next)current=next;action.onPollerTick(current);return on();}
		});
	} finally {if(state.overlayTimer!==null)clearTimeout(state.overlayTimer);for(const item of mocks)item.mock.restore();}
}
/** Where one step lands from `settings`, and how often it wrote. */
async function lands(settings:DialSettings,ticks:number,status:PollerStatus,command='step'):Promise<string|undefined> {
	let on:string|undefined;await dial(settings,status,async f=>{const before=f.state.settings.readingKey;on=await f.step(ticks,command);assert.equal(f.writes.length,on===before?0:1);assert.equal(f.writes[0]?.readingKey,on===before?undefined:on);});return on;
}
const SET=['cpu','empty','ram'],groups=(...keys:string[][])=>({rotationGroups:keys.map((list,i)=>({name:`G${i+1}`,keys:list})),rotationKeys:keys.flat(),controlPreset:'elite'}) as DialSettings;

test('a turn moves off a resting reading to its neighbor on that side, counted from its own place and wrapping',async()=>{
	const at=(key:string,keys:string[],ticks:number,resting=['empty'])=>lands({readingKey:key,rotationKeys:keys},ticks,ok(resting));
	assert.deepEqual([await at('empty',SET,1),await at('empty',SET,-1),await at('empty',SET,2),await at('empty',SET,-2)],['ram','cpu','cpu','ram']);
	assert.deepEqual([await at('empty',['cpu','ram','empty'],1),await at('empty',['cpu','ram','empty'],-1)],['cpu','ram'],'last in the set');
	assert.deepEqual([await at('empty',['empty','cpu','ram'],1),await at('empty',['empty','cpu','ram'],-1)],['cpu','ram'],'first in the set');
	assert.deepEqual([await at('empty',['cpu','full','empty','core','ram'],1,['empty','full','core']),await at('empty',['cpu','full','empty','core','ram'],-1,['empty','full','core'])],['ram','cpu'],'over other resting members');
	for(const ticks of [1,-1,2,-2,3,-7])assert.equal(await at('empty',['empty','ram'],ticks),'ram',`the only live member, ${ticks}`);
	assert.equal(await at('empty',['cpu','ram'],-1),'cpu','a pick outside the set enters at its first entry, as a live one does');
	for(const ticks of [1,-1])assert.equal(await at('empty',['empty','full'],ticks,['empty','full']),'empty','all members rest: nothing to move to');
});
test('with no rotation set a turn stays in the reading\'s own sensor, or goes to its neighbor in the list when that sensor lists nothing',async()=>{
	const at=(ticks:number,resting:string[])=>lands({readingKey:'empty'},ticks,ok(resting));
	assert.deepEqual([await at(1,['empty']),await at(-1,['empty']),await at(2,['empty'])],['full','charge','charge']);
	assert.deepEqual([await at(1,['empty','full']),await at(-1,['empty','full'])],['charge','charge']);
	assert.deepEqual([await at(1,['charge','empty','full']),await at(-1,['charge','empty','full'])],['fan','ram']);
});
test('group and sensor jumps leave a resting reading in the direction turned',async()=>{
	const jump=(settings:DialSettings,ticks:number,resting:string[])=>lands(settings,ticks,ok(resting),'stepGroup');
	const three={...groups(['cpu','core'],['empty','full'],['ram','fan']),readingKey:'empty'};
	assert.deepEqual([await jump(three,1,['empty']),await jump(three,-1,['empty'])],['ram','cpu'],'its group still has a live member');
	assert.deepEqual([await jump(three,1,['empty','full']),await jump(three,-1,['empty','full']),await jump(three,2,['empty','full'])],['ram','cpu','cpu'],'its whole group rests');
	assert.deepEqual([await jump({...groups(['empty','full'],['cpu'],['ram']),readingKey:'empty'},-1,['empty','full']),await jump({...groups(['cpu'],['ram'],['empty','full']),readingKey:'empty'},1,['empty','full'])],['ram','cpu'],'wrapping');
	const lone={...groups(['charge','empty'],['full']),readingKey:'empty'};
	assert.equal(await jump(lone,1,['empty','full']),'charge','no other group has a value: it still leaves the resting reading');
	assert.equal(await jump({...groups(['empty'],['full']),readingKey:'empty'},1,['empty','full']),'empty');
	// Turns inside a group.
	const inside={...groups(['cpu','empty','ram'],['fan']),readingKey:'empty'};
	assert.deepEqual([await lands(inside,1,ok(['empty'])),await lands(inside,-1,ok(['empty'])),await lands(inside,2,ok(['empty']))],['ram','cpu','cpu']);
	assert.equal(await lands(three,1,ok(['empty','full'])),'empty','a turn never leaves its group, and this one has no value to show');
	// Without groups the jump is between sensors.
	assert.deepEqual([await jump({readingKey:'empty'},1,['empty']),await jump({readingKey:'empty'},-1,['empty'])],['fan','ram']);
	assert.deepEqual([await jump({readingKey:'empty'},1,['charge','empty','full']),await jump({readingKey:'empty'},-1,['charge','empty','full'])],['fan','ram']);
	assert.deepEqual([await jump({readingKey:'empty',rotationKeys:SET},1,['empty']),await jump({readingKey:'empty',rotationKeys:SET},-1,['empty'])],['ram','cpu']);
	assert.equal(await jump({readingKey:'empty',rotationKeys:['charge','empty']},1,['empty']),'charge','one sensor only');
});
test('the dial\'s own turns, pressed turns and taps go through it, and the move is written as any turn is',async()=>{
	await dial({readingKey:'empty',rotationKeys:SET,label:'Left',warnValue:'20'},ok(['empty']),async f=>{
		assert.equal(await f.turn(1),'ram');assert.deepEqual(f.writes,[{readingKey:'ram',rotationKeys:SET,label:undefined,warnValue:'20'}]);
		assert.equal(await f.turn(-1),'cpu','a resting member is skipped, as before');
	});
	await dial({readingKey:'empty',rotationKeys:SET,label:'Left',labelMode:'fixed'},ok(['empty']),async f=>{await f.turn(-1);assert.deepEqual([f.writes[0]?.readingKey,f.writes[0]?.label],['cpu','Left']);});
	await dial({...groups(['cpu'],['empty'],['ram']),readingKey:'empty'},ok(['empty']),async f=>{assert.equal(await f.turn(-1,true),'cpu');});
	await dial({readingKey:'empty',rotationKeys:SET,controlPreset:'custom',gestureTap:'step'} as DialSettings,ok(['empty']),async f=>{assert.equal(await f.tap(100),'ram');});
	await dial({readingKey:'empty',rotationKeys:SET},ok(['empty']),async f=>{f.state.pinned=true;assert.equal(await f.turn(1),'empty','pinned stays');assert.equal(await f.step(1),'empty');});
});
test('auto cycle leaves a resting reading after its normal interval, in order, and skips resting members',async()=>{
	const settings:DialSettings={readingKey:'cpu',rotationKeys:['cpu','empty','full','ram'],autoCycleMs:'5000'};
	await dial({...settings,readingKey:'empty'},ok([]),async f=>{
		assert.equal(f.tick(1000),'empty');assert.equal(f.tick(3000,ok(['empty','full'])),'empty','it came to rest in the interval');
		assert.equal(f.tick(5900),'empty');assert.equal(f.tick(6000),'ram');assert.equal(f.writes.length,1);
		f.tick(7000);assert.equal(f.tick(11900),'ram');assert.equal(f.tick(12000),'cpu');f.tick(13000);assert.equal(f.tick(18000),'ram','over both');
	});
	for(const [hold,name] of [[(s:InstanceState)=>{s.pinned=true;},'pinned'],[(s:InstanceState)=>{s.cyclePaused=true;},'paused']] as const)
		await dial({...settings,readingKey:'empty'},ok(['empty']),async f=>{hold(f.state);f.tick(1000);assert.equal(f.tick(60_000),'empty',name);});
	await dial({readingKey:'empty',rotationKeys:['empty','full'],autoCycleMs:'5000'},ok(['empty','full']),async f=>{
		f.tick(1000);assert.equal(f.tick(6000),'empty','all rest');assert.equal(f.tick(7000,ok(['empty'])),'empty');assert.equal(f.tick(11_000),'full','one is back');
	});
	await dial({...groups(['cpu','empty'],['ram']),readingKey:'empty',autoCycleMs:'5000'},ok(['empty']),async f=>{f.tick(1000);assert.equal(f.tick(6000),'cpu','inside its group');});
	await dial({readingKey:'empty',autoCycleMs:'5000'},ok(['empty']),async f=>{f.tick(1000);assert.equal(f.tick(6000),'full','no rotation set');});
	// A critical member still pulls the cycle; a limit the resting reading was over does not hold it there.
	await dial({readingKey:'empty',rotationKeys:['empty','cpu','ram','fan'],autoCycleMs:'5000',alertInterrupt:true,critValue:'100',alertUnit:'%'} as DialSettings,ok([]),async f=>{
		f.tick(1000);assert.equal(f.tick(6000),'empty','critical: held');assert.equal(f.tick(7000,ok(['empty'])),'empty');assert.equal(f.tick(11_000),'fan');
	});
});
test('a missing reading holds every turn, jump and cycle exactly as before',async()=>{
	for(const settings of [{readingKey:'empty',rotationKeys:SET},{readingKey:'empty'},{...groups(['cpu','empty'],['ram']),readingKey:'empty'}] as DialSettings[]) {
		for(const command of ['step','stepGroup'])for(const ticks of [1,-1,3])assert.equal(await lands(settings,ticks,ok(['full'],['empty']),command),'empty');
		await dial({...settings,autoCycleMs:'5000'},ok([],['empty']),async f=>{f.tick(1000);assert.equal(f.tick(6000),'empty');assert.equal(f.tick(90_000),'empty');assert.equal(f.writes.length,0);assert.equal(f.tick(91_000,ok([]))==='empty',false,'due at once when it is back');});
	}
});
test('a multi-row view keeps the resting selection in its row, and one that has nothing else to show says so',()=>{
	const face=(settings:DialSettings,status:PollerStatus,more:object={})=>composeDialSvg({settings,stats:new SessionStatsStore(),statMode:'current',overlay:null,pinned:false,cyclePaused:false,...more},status,()=>[1,2,3]);
	const words=(svg:string):string[]=>[...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(match=>match[1]!.replace(/<[^>]+>/g,'').trim().toLowerCase()).filter(word=>word!=='%');
	const DASH=String.fromCharCode(0x2014),rows={readingKey:'empty',rotationKeys:SET} as DialSettings;
	assert.deepEqual(words(face({...rows,dialView:'overview'},ok(['empty']))).sort(),['cpu usage','21.0','time to empty',DASH,'ram used','18.0','no value now'].sort());
	const two=words(face({...rows,dialView:'tworow'},ok(['empty'])));assert.ok(['time to empty',DASH,'ram used','18.0','no value now'].every(word=>two.includes(word)),two.join('|'));
	// The footer: the shown stat first, then the words, then the tag that says whether the dial moves on. Each fits whole.
	const cycling={...rows,autoCycleMs:'5000'} as DialSettings;
	for(const dialView of ['overview','tworow'])for(const [more,footer] of [[{pinned:true},'no value now · pinned'],[{cyclePaused:true},'no value now · cycle paused'],[{statMode:'min'},'min · no value now'],[{statMode:'avg',pinned:true},'avg · no value now · pinned'],[{statMode:'max',cyclePaused:true},'max · no value now · paused']] as const) {
		const said=words(face({...cycling,dialView},ok(['empty']),more));assert.ok(said.includes(footer),`${dialView}: ${footer} in ${said.join('|')}`);
	}
	// The words the names share would only be said by the footer, so while the selection rests every row keeps its whole name.
	const times=ok(['empty']),shared={readingKey:'empty',rotationKeys:['empty','full'],dialView:'tworow'} as DialSettings;
	assert.ok(['time to empty','time to full'].every(name=>words(face(shared,times)).includes(name)),words(face(shared,times)).join('|'));
	assert.ok(words(face({...shared,readingKey:'full'},ok([]))).includes('full'),'shortened again once it is live');
	for(const dialView of ['overview','tworow']) {
		assert.deepEqual(words(face({readingKey:'empty',rotationKeys:['empty','full'],dialView},ok(['empty','full']))),['time to empty','no value now','waiting for a value'],dialView);
		assert.deepEqual(words(face({...rows,dialView},ok([],['empty']))),['sensor missing','waiting','reselect in settings'],dialView);
		assert.match(buildPreview(ok(['empty']),{...rows,dialView} as never,false,{kind:'dial'}).resting!.hint,/^The dial shows a dash for Time to empty\. /);
	}
	assert.match(buildPreview(ok(['empty','full']),{readingKey:'empty',rotationKeys:['empty','full'],dialView:'overview'} as never,false,{kind:'dial'}).resting!.hint,/^The dial shows "No value now"\. /);
});
