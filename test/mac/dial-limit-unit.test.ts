import assert from 'node:assert/strict';
import {mock,test} from 'node:test';
import {SensorDialAction,type DialSettings,type InstanceState} from '../../src/actions/sensor-dial';
import {resolveDetailGroup} from '../../src/detail/detail-group';
import {DetailNavigator} from '../../src/detail/navigation';
import {IDLE_GESTURE} from '../../src/gestures';
import {SensorType,type Reading,type SensorSnapshot} from '../../src/hwinfo/types';
import type {PollerStatus} from '../../src/poller';
import {poller} from '../../src/mac/poller';
import {SessionStatsStore} from '../../src/stats';

const ROWS=[['charge','Battery charge','%',25],['empty','Time to empty','min',20],['core','Perf core 1','°C',55],['ram','RAM used','B',18*1024**3]] as const;
const SET=ROWS.map(([key])=>key);
/** The four readings, less those at rest (no value now, unit known) and those still on their way. */
function snap(resting:string[]=[],awaiting:string[]=[]):SensorSnapshot {
	const readings=ROWS.filter(([key])=>!resting.includes(key)&&!awaiting.includes(key)).map(([key,label,unit,value],id):Reading=>({key,label,unit,value,type:SensorType.Other,sensorIndex:0,id,valueMin:value,valueMax:value,valueAvg:value}));
	return {pollTime:1,version:1,revision:1,sensors:[{index:0,id:0,instance:0,name:'Battery'}],readings,byKey:new Map(readings.map(row=>[row.key,row])),resting:new Map(ROWS.filter(([key])=>resting.includes(key)).map(([key,name,unit],at)=>[key,{name,unit,sensorIndex:0,at}])),...(awaiting.length?{awaiting}:{})};
}
interface Rig { state:InstanceState; edit:(change:Partial<DialSettings>)=>DialSettings; show:(key:string)=>void; tick:(snapshot:SensorSnapshot)=>DialSettings; }
/** One dial whose panel edits and poll ticks run through the real action. */
async function dial(settings:DialSettings,first:SensorSnapshot,run:(rig:Rig)=>void):Promise<void> {
	let now=1000,current={state:'ok',source:'mac',snapshot:first} as PollerStatus;
	const state={settings,stats:new SessionStatsStore(),statMode:'current',lastFeedback:'',nextCycleAt:null,cyclePaused:false,pinned:false,gesture:IDLE_GESTURE,overlay:null,overlayTimer:null,deviceId:'fixture',pendingAlertUnitStamp:false} as InstanceState;
	const action=Object.create(SensorDialAction.prototype) as unknown as Record<string,unknown>&{settingsArrived(handle:unknown,next:DialSettings):void;onPollerTick(status:PollerStatus):void};
	action.instances=new Map([['d',state]]);action.hidden=new Map();
	Object.defineProperty(action,'strip',{value:{claims:()=>false,settingsChanged:()=>{},tick:()=>{},liveConfigs:()=>[]}});
	action.renderAll=action.pushPanelPreview=action.pushTriggerDescriptions=action.traceGesture=()=>{};
	const handle={id:'d',device:{id:'fixture',name:'Fixture'},coordinates:{column:0,row:0},isDial:()=>true,setFeedback:async()=>{},setSettings:async()=>{}};
	Object.defineProperty(action,'actions',{get:()=>[handle]});
	const mocks=[mock.method(poller,'getStatus',()=>current),mock.method(performance,'now',()=>now)];
	const saved=():DialSettings=>JSON.parse(JSON.stringify(state.settings)) as DialSettings;
	try {
		run({state,edit:change=>{action.settingsArrived(handle,{...state.settings,...change});return saved();},show:key=>{state.settings={...state.settings,readingKey:key};},tick:snapshot=>{current={state:'ok',source:'mac',snapshot} as PollerStatus;now+=1000;action.onPollerTick(current);return saved();}});
	} finally {for(const item of mocks)item.mock.restore();}
}
test('a limit typed while the reading has no value is saved in that reading\'s unit, not the next one\'s',async()=>{
	await dial({readingKey:'empty',rotationKeys:SET},snap(['empty']),rig=>{
		assert.equal(rig.edit({warnValue:'30',alertBelow:true}).alertUnit,'min');
		rig.show('charge');assert.equal(rig.tick(snap(['empty'])).alertUnit,'min');
	});
	// Still on its way: its unit is not known yet, and the stamp waits for it.
	await dial({readingKey:'empty',rotationKeys:SET},snap([],['empty']),rig=>{
		assert.equal(rig.edit({warnValue:'30'}).alertUnit,undefined);
		rig.show('charge');assert.equal(rig.tick(snap([],['empty'])).alertUnit,undefined);assert.equal(rig.tick(snap()).alertUnit,'min');
	});
});
test('a limit typed for a reading in another unit clears the ones it leaves alone',async()=>{
	const hot:DialSettings={readingKey:'ram',rotationKeys:SET,warnValue:'80',critValue:'95',barMax:'110',alertHysteresis:'5',alertUnit:'°C'};
	await dial(hot,snap(),rig=>assert.deepEqual(rig.edit({warnValue:'21474836480'}),{readingKey:'ram',rotationKeys:SET,warnValue:'21474836480',alertUnit:'B'}));
	await dial({...hot,readingKey:'core'},snap(),rig=>{const next=rig.edit({warnValue:'75'});assert.deepEqual([next.warnValue,next.critValue,next.barMax,next.alertHysteresis,next.alertUnit],['75','95','110','5','°C'],'the same unit keeps them');});
	await dial({...hot,alertUnit:undefined},snap(),rig=>{const next=rig.edit({warnValue:'21474836480'});assert.deepEqual([next.critValue,next.alertUnit],['95','B'],'limits saved before units were are kept, as before');});
	// Two edits before the unit is known: both are the new reading's.
	await dial({...hot,readingKey:'empty'},snap([],['empty']),rig=>{
		rig.edit({warnValue:'30'});rig.edit({critValue:'10'});const next=rig.tick(snap());
		assert.deepEqual([next.warnValue,next.critValue,next.barMax,next.alertHysteresis,next.alertUnit],['30','10',undefined,undefined,'min']);
	});
});
test('a limit typed for a reading this Mac turns out not to have takes the unit of the next reading chosen',async()=>{
	await dial({readingKey:'gone',rotationKeys:SET},snap([],['gone']),rig=>{
		assert.equal(rig.edit({warnValue:'80'}).alertUnit,undefined);
		rig.show('core');assert.equal(rig.tick(snap()).alertUnit,'°C');
	});
});
test('a Clear by typed after the old limits were emptied is kept',async()=>{
	await dial({readingKey:'ram',rotationKeys:SET,warnValue:'80',alertHysteresis:'5',alertUnit:'°C'},snap(),rig=>{
		rig.edit({warnValue:''});rig.edit({alertHysteresis:'3'});const next=rig.edit({warnValue:'21474836480'});
		assert.deepEqual([next.warnValue,next.alertHysteresis,next.alertUnit],['21474836480','3','B']);
	});
});
test('emptying one limit leaves the other in its own unit',async()=>{
	await dial({readingKey:'ram',rotationKeys:SET,warnValue:'80',critValue:'95',alertUnit:'°C'},snap(),rig=>{
		const next=rig.edit({warnValue:''});assert.deepEqual([next.critValue,next.alertUnit],['95','°C']);
		assert.equal(rig.edit({critValue:''}).alertUnit,undefined,'nothing left to anchor');
	});
});
test('the °C or °F a limit was typed in still counts after the others go',async()=>{
	await dial({readingKey:'core',rotationKeys:SET,warnValue:'20',critValue:'10',alertUnit:'min'},snap(),rig=>{
		const next=rig.edit({warnValue:'80',alertDisplayUnit:'°C',alertDisplayUnitFor:{warn:'80',crit:'10'}});
		assert.deepEqual([next.warnValue,next.critValue,next.alertUnit,next.alertDisplayUnitFor],['80',undefined,'°C',{warn:'80'}]);
	});
});
test('details open from a key whose reading has no value right now',()=>{
	const group=resolveDetailGroup(snap(['empty']),{readingKey:'empty'} as never);
	assert.deepEqual([group?.title,group?.keys],['Battery',['charge','core','ram']]);
	const alone={...snap(['empty']),resting:new Map([['empty',{name:'Time to empty',unit:'min',sensorIndex:-1,at:0}]])};
	assert.deepEqual(resolveDetailGroup(alone,{readingKey:'empty'} as never),{mode:'source',primaryKey:'empty',title:'Time to empty',keys:[]},'nothing of its sensor has a value');
	assert.equal(resolveDetailGroup(snap(),{readingKey:'gone'} as never),null);
});
test('an open details view keeps its tiles while its whole sensor has no value',async()=>{
	const nav=new DetailNavigator({switchProfile:async()=>{},setTimer:()=>0 as unknown as ReturnType<typeof setTimeout>,clearTimer:()=>{},now:()=>1_000_000});
	assert.equal(await nav.enter({deviceId:'deck',deviceType:0,settings:{readingKey:'empty'},snapshot:snap()}),'entered');
	const keys=():readonly string[]|undefined=>nav.stateFor('deck')?.group.keys;
	assert.deepEqual(keys(),['charge','core','ram']);
	const none={...snap(SET),sensors:[],resting:new Map(SET.map((key,at)=>[key,{name:key,sensorIndex:-1,at}]))};
	nav.refresh('deck',none);assert.deepEqual(keys(),['charge','core','ram']);
	nav.refresh('deck',snap(['ram']));assert.deepEqual(keys(),['charge','core'],'and follows the list again after');
});
