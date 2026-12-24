// A reading this Mac has but which gives no value right now (SensorSnapshot.resting) on every surface: it asks for no repair,
// keeps its own name, and a reading that is truly missing draws exactly what it drew before.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {composeDialSvg,type DialSettings} from '../../src/actions/sensor-dial';
import {composeBackFace,composeChunkFace,type DetailFaceContext} from '../../src/detail/detail-faces';
import type {DeviceDetailState} from '../../src/detail/navigation';
import {SensorType,type Reading,type RestingPlace,type SensorSnapshot} from '../../src/hwinfo/types';
import {missingReadingScreen,missingRowLabel,restingReading} from '../../src/mac/state-screens';
import {buildPreview,buildSensorTree} from '../../src/pi-protocol';
import type {PollerStatus} from '../../src/poller';
import {SessionStatsStore} from '../../src/stats';
import {frameInput,freshView,groupFrameOf,paneSeriesInputs} from '../../src/strip/frame';
import {buildStripScene,renderLogical} from '../../src/strip/scene';
import {stripConfigOf} from '../../src/strip/settings';
import {effectiveTextSettings,parseTextSettings} from '../../src/ui/text-colors';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
import {loadThemes} from '../../src/ui/themes';
applyGlobalThemeSettings({theme:'void',typeAccents:'off'});
const EMPTY='mac:v1:health:battery-time-to-empty:minutes.v1',FULL='mac:v1:health:battery-time-to-full:minutes.v1',CORE='mac:v1:smc:Mac16%2C8:54703061:temp.v1',LIVE='mac:v1:health:battery-charge:percent.v1',GONE='mac:v1:smc:Mac14%2C2:54703061:temp.v1',AVERAGE='mac:v1:computed:Mac16%2C8:cpu-average:temp.v1';
const charge:Reading={key:LIVE,label:'Battery charge',unit:'%',value:76,type:SensorType.Other,sensorIndex:0,id:0,valueMin:70,valueMax:80,valueAvg:75};
const NAMES=new Map([[EMPTY,'Time to empty'],[FULL,'Time to full'],[CORE,'Perf core 3'],[AVERAGE,'CPU average']].map(([saved,name])=>[saved!,{name:name!,sensorIndex:0,at:1}]));
const statusWith=(resting:ReadonlyMap<string,RestingPlace>|undefined):Extract<PollerStatus,{state:'ok'}>=>({state:'ok',source:'mac',snapshot:{pollTime:1,version:1,revision:1,sensors:[{index:0,id:6,instance:0,name:'Battery'}],readings:[charge],byKey:new Map([[LIVE,charge]]),...(resting?{resting}:{})} as SensorSnapshot});
const rest=statusWith(NAMES),none=statusWith(undefined);
const words=(svg:string):string[]=>[...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(match=>match[1]!.replace(/<[^>]+>/g,'').trim());
const key=(settings:object,status:PollerStatus=rest,back=false):string=>compose(settings as ReadingSettings,status,back);
const dial=(settings:object,status:PollerStatus=rest):string=>composeDialSvg({settings:settings as DialSettings,stats:new SessionStatsStore(),statMode:'current',overlay:null,pinned:false,cyclePaused:false},status,()=>[]);
const DASH=String.fromCharCode(0x2014),CALM='#4cc2ff',AMBER='#f5a623';
const ESTIMATE=['No estimate','back by itself'],VALUE=['No value now','back by itself'],MISSING=['Sensor missing','pick again'];

test('a key on one resting reading shows a calm face whose words fit whole, the Back key too',()=>{
	for(const [saved,lines] of [[EMPTY,ESTIMATE],[FULL,ESTIMATE],[CORE,VALUE]] as const)for(const back of [false,true]) {
		const svg=key({readingKey:saved},rest,back);
		assert.deepEqual(words(svg),lines,`${saved}, whole and in this order`);assert.ok(svg.includes(CALM)&&!svg.includes(AMBER));
	}
	assert.equal(missingReadingScreen(rest.snapshot,[EMPTY]).icon,'clock');
});
test('a key with several readings keeps a resting row under its own name, and shows the calm face only when all rest',()=>{
	assert.deepEqual(words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,keyLayout:'dual'})).slice(-2),['Time to empty',DASH]);
	assert.deepEqual(words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,secondaryLabel:'Left',keyLayout:'dual'})).slice(-2),['Left',DASH],'a label of its own still wins');
	const triple=words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,quadReadingKey3:CORE,keyLayout:'triple'}));for(const name of ['Time to empty','Perf core 3'])assert.ok(triple.includes(name),triple.join());
	const quad=words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,quadReadingKey3:CORE,keyLayout:'quad',quadLabels:true}));for(const name of ['TIME','PERF'])assert.ok(quad.includes(name),quad.join());
	assert.deepEqual(words(key({readingKey:EMPTY,secondaryReadingKey:FULL,keyLayout:'dual'})),ESTIMATE);
	assert.deepEqual(words(key({readingKey:EMPTY,secondaryReadingKey:FULL,quadReadingKey3:CORE,keyLayout:'triple'})),VALUE,'not all of them are estimates');
	assert.deepEqual(words(key({readingKey:CORE,quadReadingKey4:EMPTY,keyLayout:'quad'})),VALUE,'empty cells do not count');
	assert.deepEqual(words(key({readingKey:EMPTY,secondaryReadingKey:GONE,keyLayout:'dual'})),['Time to empty',DASH,'Sensor missing',DASH],'each row says which of the two it is');
});
test('a detail tile and its Back tile follow the key',()=>{
	const state={deviceId:'d',pageSize:11,density:1,tilePlan:[],primaryKey:EMPTY,groupSettings:{readingKey:EMPTY},presentation:{},group:{mode:'custom',primaryKey:EMPTY,title:'t',keys:[]},offset:0,statModes:new Map(),surfaceCount:1,pending:false,dispatchedAt:0,openerCell:null,mirrorSlotIndex:null} as unknown as DeviceDetailState;
	const ctx:DetailFaceContext={config:loadThemes(),deckThemeId:'void',typeAccents:false,measure:{decimals:'auto',fahrenheit:false,dataUnits:'decimal'},text:effectiveTextSettings(parseTextSettings({}),null)};
	const tile=(keys:string[],status:PollerStatus=rest):string=>composeChunkFace(state,keys,'current',status,ctx);
	assert.deepEqual([words(tile([EMPTY])),words(tile([CORE])),words(tile([EMPTY,FULL])),words(composeBackFace(state,rest,ctx))],[ESTIMATE,VALUE,ESTIMATE,ESTIMATE]);
	assert.deepEqual(words(tile([LIVE,EMPTY])).slice(-2),['Time to empty',DASH]);assert.ok(words(tile([LIVE,EMPTY,CORE])).includes('Perf core 3'));
	const quad=words(tile([LIVE,EMPTY,FULL,CORE]));for(const name of ['TIME','PERF'])assert.ok(quad.includes(name),quad.join());
	assert.deepEqual(words(tile([GONE])),['Sensor missing',DASH]);
	for(const keys of [[GONE],[GONE,GONE+'2'],[LIVE,GONE,GONE+'2',GONE+'3']])assert.equal(tile(keys),tile(keys,none));
});
test('a dial keeps the name of its resting reading and asks for nothing',()=>{
	assert.deepEqual(words(dial({readingKey:EMPTY})),['Time to empty',...ESTIMATE]);assert.deepEqual(words(dial({readingKey:CORE})),['Perf core 3',...VALUE]);
	assert.deepEqual(words(dial({readingKey:CORE,label:'Core three'})),['Core three',...VALUE]);assert.deepEqual(words(dial({readingKey:CORE,rotationNames:{[CORE]:'Third'}})),['Third',...VALUE]);
	assert.deepEqual(words(dial({readingKey:GONE})),['Sensor missing','waiting','reselect in settings']);
});
test('a missing reading draws exactly what it drew before, whatever else rests',()=>{
	for(const settings of [{readingKey:GONE},{readingKey:GONE,secondaryReadingKey:GONE+'2',keyLayout:'dual'},{readingKey:LIVE,secondaryReadingKey:GONE,keyLayout:'dual'},{readingKey:GONE,secondaryReadingKey:GONE+'2',quadReadingKey3:GONE+'3',keyLayout:'quad'}])assert.equal(key(settings),key(settings,none));
	assert.deepEqual(words(key({readingKey:GONE})),MISSING);assert.equal(dial({readingKey:GONE}),dial({readingKey:GONE},none));
	// Without the provider's word every one of them is missing: another provider, or one that has not read yet.
	assert.deepEqual(words(key({readingKey:EMPTY},none)),MISSING);assert.equal(restingReading(undefined,EMPTY),null);assert.equal(restingReading(rest.snapshot,undefined),null);
	assert.deepEqual([missingRowLabel(),missingRowLabel(rest.snapshot,GONE),missingRowLabel(rest.snapshot,EMPTY)],['Sensor missing','Sensor missing','Time to empty']);
});
/** One whole strip of four dials with one pane, over a history that holds nothing. */
const strip=(pane:object)=>stripConfigOf({layout:'whole',encoders:4,window:'1m',panes:[pane,{}]}),history={view:()=>undefined};
const drawn=(pane:object,status:PollerStatus,remembered:string[]=[]):string[]=>{
	const config=strip(pane),sources={status,history,now:1_000_000};
	return words(renderLogical(buildStripScene(frameInput({config,encoders:4,view:freshView(),sources,groups:[groupFrameOf(config.panes[0],status,remembered),undefined]}))));
};
test('a joined strip names the resting reading and says it has no value, where a missing one is not found',()=>{
	const series=[LIVE,EMPTY,CORE,GONE].map(saved=>({key:saved}));
	const inputs=(status:PollerStatus)=>paneSeriesInputs(strip({style:'meters',series}),4,0,{status,history,now:1_000_000}).map(item=>[item.name,item.state,item.resting]);
	assert.deepEqual(inputs(rest),[['Battery charge','ok',undefined],['Time to empty','missing','no estimate'],['Perf core 3','missing','no value'],['','missing',undefined]]);
	assert.deepEqual(inputs(none).slice(1),[['','missing',undefined],['','missing',undefined],['','missing',undefined]]);
	assert.ok(inputs({state:'unavailable',reason:'source-error',message:''}).every(([,state,resting])=>state==='unavailable'&&resting===undefined));
	for(const style of ['meters','lanes','trend','heat','events','tiles','fill']) {
		const calm=drawn({style,series:[{key:EMPTY}]},rest),gone=drawn({style,series:[{key:EMPTY}]},none);
		assert.ok(!calm.some(word=>/not found/.test(word)),`${style}: ${calm.join('|')}`);
		assert.deepEqual(calm.some(word=>/no estimate/.test(word)),gone.some(word=>/not found/.test(word)),`${style}: ${calm.join('|')} / ${gone.join('|')}`);
	}
});
test('a rule pane counts what rests apart from what is not found',()=>{
	for(const style of ['group','ambient']) {
		const pane={style,group:{from:'filter',filter:'*',keys:[],view:'auto'}},notes=(status:PollerStatus):string=>drawn(pane,status,[LIVE,EMPTY,CORE,GONE]).join('|');
		assert.match(notes(rest),/1 not found/,style);assert.match(notes(rest),/2 with no value/,style);
		assert.match(notes(none),/3 not found/,style);assert.doesNotMatch(notes(none),/with no value/,style);
	}
});
test('the settings panel is told what the deck shows, why, and that nothing needs doing',()=>{
	const hint=(settings:object,kind:'key'|'dial'='key',status:PollerStatus=rest)=>buildPreview(status,settings as never,kind==='key',{kind});
	const empty=hint({readingKey:EMPTY});assert.equal(empty.missing,true);
	assert.deepEqual(empty.resting,{name:'Time to empty',hint:'The key shows "No estimate". macOS gives this estimate only on battery power, and needs a moment to work it out. The time comes back by itself; you don\'t need to change anything.'});
	assert.equal(hint({readingKey:FULL},'dial').resting?.hint,'The dial shows "No estimate". macOS gives this estimate only while the battery charges, and needs a moment to work it out. The time comes back by itself; you don\'t need to change anything.');
	assert.equal(hint({readingKey:CORE}).resting?.hint,'The key shows "No value now". This Mac has the sensor, but it has no usable value to give right now. The value comes back by itself; you don\'t need to change anything.');
	assert.equal(hint({readingKey:AVERAGE}).resting?.hint,'The key shows "No value now". Mac Sensors works it out from other sensors, and at least one of them has no usable value to give right now. The value comes back by itself; you don\'t need to change anything.');
	// The first sentence is always what this key draws.
	for(const settings of [{readingKey:EMPTY,secondaryReadingKey:LIVE,keyLayout:'dual'},{readingKey:EMPTY,secondaryReadingKey:GONE,keyLayout:'dual'}]){assert.match(hint(settings).resting!.hint,/^The key shows a dash for Time to empty\. /);assert.deepEqual(words(key(settings)).slice(0,2),['Time to empty',DASH]);}
	const mixed={readingKey:EMPTY,secondaryReadingKey:CORE,keyLayout:'dual'};assert.match(hint(mixed).resting!.hint,/^The key shows "No value now"\. /);assert.deepEqual(words(key(mixed)),VALUE);
	for(const preview of [hint({readingKey:GONE}),hint({readingKey:EMPTY},'key',none)])assert.deepEqual([preview.missing,'resting' in preview],[true,false]);
	assert.equal('resting' in hint({readingKey:LIVE}),false);
	assert.deepEqual(buildSensorTree(rest).resting,Object.fromEntries([...NAMES].map(([saved,{name}])=>[saved,name])));assert.equal('resting' in buildSensorTree(statusWith(new Map())),false);
});
