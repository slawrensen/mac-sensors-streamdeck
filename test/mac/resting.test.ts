// A reading this Mac has but which gives no value right now (SensorSnapshot.resting) on every surface: it asks for no repair,
// keeps its own name, and a reading that is truly missing draws exactly what it drew before.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {composeDialSvg,type DialSettings} from '../../src/actions/sensor-dial';
import {composeBackFace,composeChunkFace,type DetailFaceContext} from '../../src/detail/detail-faces';
import type {DeviceDetailState} from '../../src/detail/navigation';
import {SensorType,type Reading,type RestingPlace,type SensorSnapshot} from '../../src/hwinfo/types';
import {missingRowLabel,restingReading,statusSentence} from '../../src/mac/state-screens';
import {buildPreview,buildSensorTree} from '../../src/pi-protocol';
import type {PollerStatus} from '../../src/poller';
import {SessionStatsStore} from '../../src/stats';
import {frameInput,freshView,groupFrameOf,paneSeriesInputs} from '../../src/strip/frame';
import {buildStripScene,renderLogical} from '../../src/strip/scene';
import {stripConfigOf} from '../../src/strip/settings';
import {effectiveTextSettings,parseTextSettings} from '../../src/ui/text-colors';
import {drawStrip,snapshotOf} from '../../scripts/lib/strip-rig';
import {inkSpan} from '../../src/ui/format';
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
const DASH=String.fromCharCode(0x2014),AMBER='#f5a623',CLOCK='<circle cx="72" cy="46" r="19"';
const ESTIMATE=['No estimate','waiting for macOS'],VALUE=['No value now','waiting for a value'],MISSING=['Sensor missing','pick again'];

test('a key on one resting reading keeps its name over a calm clock and one line, whole, the Back key too',()=>{
	for(const [saved,name,line] of [[EMPTY,'Time to empty','No estimate'],[FULL,'Time to full','No estimate'],[CORE,'Perf core 3','No value now']] as const)for(const back of [false,true]) {
		const svg=key({readingKey:saved},rest,back);
		assert.deepEqual(words(svg),[name,line],`${saved}, whole and in this order`);assert.ok(svg.includes(CLOCK)&&!svg.includes(AMBER));
		assert.equal(svg.includes('<polygon'),back,'the return arrow');
	}
	assert.deepEqual(words(key({readingKey:CORE,label:'Core three'})),['Core three','No value now'],'a label of its own wins');
});
test('the resting key keeps the label line, theme and look of the live key',()=>{
	const label=(svg:string):string=>/<text x="72" y="32"[^>]*>/.exec(svg)![0],fill=(svg:string):string=>svg.slice(0,svg.indexOf('<text'));
	for(const theme of Object.keys(loadThemes().themes))for(const keyBackground of ['theme','glass','tint','outline','clear','stars','nebula','dusk']) {
		const look={theme,keyBackground,label:'Same name'},live=key({readingKey:LIVE,...look}),resting=key({readingKey:CORE,...look});
		assert.equal(label(resting),label(live),`${theme} ${keyBackground}`);assert.equal(fill(resting),fill(live),`${theme} ${keyBackground}`);
		assert.deepEqual(words(resting),['Same name','No value now']);
	}
});
test('a key with several readings always keeps its rows while one of them rests, so no name is lost',()=>{
	assert.deepEqual(words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,keyLayout:'dual'})).slice(-2),['Time to empty',DASH]);
	assert.deepEqual(words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,secondaryLabel:'Left',keyLayout:'dual'})).slice(-2),['Left',DASH],'a label of its own still wins');
	const triple=words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,quadReadingKey3:CORE,keyLayout:'triple'}));for(const name of ['Time to empty','Perf core 3'])assert.ok(triple.includes(name),triple.join());
	const quad=words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,quadReadingKey3:CORE,keyLayout:'quad',quadLabels:true}));for(const name of ['TIME','P3'])assert.ok(quad.includes(name),quad.join());
	// All at rest: the same rows, never one face without the names.
	assert.deepEqual(words(key({readingKey:EMPTY,secondaryReadingKey:FULL,keyLayout:'dual'})),['Time to empty',DASH,'Time to full',DASH]);
	assert.deepEqual(words(key({readingKey:EMPTY,secondaryReadingKey:FULL,quadReadingKey3:CORE,keyLayout:'triple'})).sort(),['Time to empty','Time to full','Perf core 3',DASH,DASH,DASH].sort());
	assert.deepEqual(words(key({readingKey:CORE,quadReadingKey4:EMPTY,keyLayout:'quad',quadLabels:true})).sort(),['P3','TIME',DASH,DASH].sort(),'empty cells do not count');
	assert.deepEqual(words(key({readingKey:EMPTY,secondaryReadingKey:GONE,keyLayout:'dual'})),['Time to empty',DASH,'Sensor missing',DASH],'each row says which of the two it is');
});
test('a detail tile and its Back tile follow the key',()=>{
	const state={deviceId:'d',pageSize:11,density:1,tilePlan:[],primaryKey:EMPTY,groupSettings:{readingKey:EMPTY},presentation:{},group:{mode:'custom',primaryKey:EMPTY,title:'t',keys:[]},offset:0,statModes:new Map(),surfaceCount:1,pending:false,dispatchedAt:0,openerCell:null,mirrorSlotIndex:null} as unknown as DeviceDetailState;
	const ctx:DetailFaceContext={config:loadThemes(),deckThemeId:'void',typeAccents:false,measure:{decimals:'auto',fahrenheit:false,dataUnits:'decimal'},text:effectiveTextSettings(parseTextSettings({}),null)};
	const tile=(keys:string[],status:PollerStatus=rest):string=>composeChunkFace(state,keys,'current',status,ctx);
	assert.equal(tile([EMPTY]),key({readingKey:EMPTY}),'the key face itself');assert.equal(composeBackFace(state,rest,ctx),key({readingKey:EMPTY},rest,true));
	assert.deepEqual(words(tile([CORE])),['Perf core 3','No value now']);
	assert.deepEqual(words(tile([EMPTY,FULL])),['Time to empty',DASH,'Time to full',DASH],'all at rest keeps the rows');
	assert.deepEqual(words(tile([LIVE,EMPTY])).slice(-2),['Time to empty',DASH]);assert.ok(words(tile([LIVE,EMPTY,CORE])).includes('Perf core 3'));
	const quad=words(tile([LIVE,EMPTY,FULL,CORE]));for(const name of ['TIME','PERF'])assert.ok(quad.includes(name),quad.join());
	assert.deepEqual(words(tile([GONE])),['Sensor missing',DASH]);
	for(const keys of [[GONE],[GONE,GONE+'2'],[LIVE,GONE,GONE+'2',GONE+'3']])assert.equal(tile(keys),tile(keys,none));
	const named={...state,presentation:{label:'Left'}} as DeviceDetailState;assert.deepEqual(words(composeBackFace(named,rest,ctx)),['Left','No estimate']);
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
test('a strip of counters that have only read 0 paints real colors in every style and Group view',()=>{
	for(const unit of ['min','cycles','count','','RPM']) {
		const rows=['One','Two'].map(label=>({key:`k:${label}`,label,unit,value:0})),series=rows.map(row=>({key:row.key}));
		const panes=[...['trend','area','compare','lanes','heat','meters','events'].map(style=>({style,series})),...['auto','rows','now','spread','tiles'].map(view=>({style:'group',group:{from:'filter',filter:'*',keys:[],view}}))];
		for(const pane of panes)for(const dials of [4,6] as const){const svg=drawStrip(rows,pane,dials).slices.join('');assert.ok(svg.includes('<rect')&&!/undefined|NaN/.test(svg),`${unit} ${JSON.stringify(pane)} ${dials}`);}
	}
});
test('a meter prints no scale for a reading that never gave a value, and keeps the one its history gives',()=>{
	for(const meterLook of ['thin','full','liquid'])for(const [status,word] of [[rest,'no estimate'],[none,'not found']] as const) {
		const said=drawn({style:'meters',meterLook,series:[{key:EMPTY}]},status);
		assert.ok(said.includes(word),said.join('|'));assert.ok(!said.some(text=>/^\d|\d to \d/.test(text)),`${meterLook}: ${said.join('|')}`);
	}
	const live=[{key:LIVE,label:'Battery charge',unit:'%',value:76},{key:FULL,label:'Time to full',unit:'min',value:41}],gone=snapshotOf(live.slice(0,1),9);
	assert.ok(drawStrip(live,{style:'meters',meterLook:'full',series:[{key:FULL}]},4,gone).words.includes('0 to 60'));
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
	assert.deepEqual(empty.resting,{name:'Time to empty',hint:'The key shows "No estimate". macOS gives this estimate only on battery power, and needs a moment to work it out. It shows again as soon as there is one; you don\'t need to change anything.'});
	assert.equal(hint({readingKey:FULL},'dial').resting?.hint,'The dial shows "No estimate". macOS gives this estimate only while the battery charges, and needs a moment to work it out. It shows again as soon as there is one; you don\'t need to change anything.');
	assert.equal(hint({readingKey:CORE}).resting?.hint,'The key shows "No value now". This Mac has the sensor, but it has no usable value to give right now. It shows again as soon as there is one; you don\'t need to change anything.');
	assert.equal(hint({readingKey:AVERAGE}).resting?.hint,'The key shows "No value now". Mac Sensors works it out from other readings, and at least one of them has no usable value to give right now. It shows again as soon as there is one; you don\'t need to change anything.');
	// The first sentence is always what this key draws.
	for(const settings of [{readingKey:EMPTY,secondaryReadingKey:LIVE,keyLayout:'dual'},{readingKey:EMPTY,secondaryReadingKey:GONE,keyLayout:'dual'}]){assert.match(hint(settings).resting!.hint,/^The key shows a dash for Time to empty\. /);assert.deepEqual(words(key(settings)).slice(0,2),['Time to empty',DASH]);}
	const both={readingKey:EMPTY,secondaryReadingKey:CORE,keyLayout:'dual'};assert.match(hint(both).resting!.hint,/^The key shows a dash for Time to empty\. /,'all at rest draws the rows too');
	for(const preview of [hint({readingKey:GONE}),hint({readingKey:EMPTY},'key',none)])assert.deepEqual([preview.missing,'resting' in preview],[true,false]);
	assert.equal('resting' in hint({readingKey:LIVE}),false);
	assert.deepEqual(buildSensorTree(rest).resting,Object.fromEntries([...NAMES].map(([saved,{name}])=>[saved,name])));assert.equal('resting' in buildSensorTree(statusWith(new Map())),false);
});
test('GPU usage at rest says why in its own words, on a key and on a dial',()=>{
	const GPU='mac:v1:system:gpu-usage',status=statusWith(new Map([[GPU,{name:'GPU usage',sensorIndex:-1,at:0}]]));
	const hint=(kind:'key'|'dial')=>buildPreview(status,{readingKey:GPU} as never,kind==='key',{kind}).resting?.hint;
	for(const kind of ['key','dial'] as const)assert.equal(hint(kind),`The ${kind} shows "No value now". macOS has only reported 0 % since the plugin started, and the ${kind} shows GPU usage once it reads above 0; you don't need to change anything.`);
	assert.deepEqual([words(key({readingKey:GPU},status)),words(dial({readingKey:GPU},status))],[['GPU usage','No value now'],['GPU usage',...VALUE]]);
});
test('no word on a face or in the panel promises that a value returns',()=>{
	const said=[...NAMES.keys()].flatMap(saved=>{const reading=restingReading(rest.snapshot,saved)!;return [...reading.lines,reading.word,...(['key','dial'] as const).flatMap(kind=>[reading.hint(kind),reading.hint(kind,'x')])];});
	assert.ok(said.length>0&&said.every(text=>!/by itself|comes back|will /.test(text)),said.join('|'));
});
test('a reading whose source has not answered yet is being read, not missing',()=>{
	const waiting:Extract<PollerStatus,{state:'ok'}>={...none,snapshot:{...none.snapshot,awaiting:['mac:v1:health:']}},READING=['Reading sensors','please wait'];
	assert.deepEqual([words(key({readingKey:EMPTY},waiting)),words(key({readingKey:EMPTY,secondaryReadingKey:FULL,keyLayout:'dual'},waiting)),words(dial({readingKey:EMPTY},waiting))],[READING,READING,READING]);
	assert.deepEqual(words(key({readingKey:LIVE,secondaryReadingKey:EMPTY,keyLayout:'dual'},waiting)).slice(-2),['Reading sensors',DASH]);
	const preview=buildPreview(waiting,{readingKey:EMPTY} as never,true,{kind:'key'});
	assert.deepEqual([preview.missing,preview.state,preview.hint],[false,'unavailable',statusSentence({state:'unavailable',reason:'pending',message:''})]);
	// Another source's key is still missing, and so is this one once its source has answered.
	assert.deepEqual([words(key({readingKey:GONE},waiting)),words(dial({readingKey:GONE},waiting))[0],words(key({readingKey:EMPTY},none))],[MISSING,'Sensor missing',MISSING]);
	assert.equal(buildPreview(waiting,{readingKey:GONE} as never,true,{kind:'key'}).missing,true);
});
test('a joined strip asks to wait for a reading that is still on its way, as a dial does, and keeps its graph',()=>{
	const waiting:Extract<PollerStatus,{state:'ok'}>={...none,snapshot:{...none.snapshot,awaiting:['mac:v1:health:battery-time']}};
	for(const style of ['meters','lanes','trend','compare','heat','events']) {
		const said=drawn({style,series:[{key:EMPTY},{key:LIVE}]},waiting).join('|');
		assert.match(said,/please wait/,style);assert.doesNotMatch(said,/not found|unavailable/,style);
	}
	const filter=(from:object)=>({group:{keys:[],view:'auto',...from}});
	for(const style of ['group','ambient']) {
		const list=drawn({style,...filter({from:'list',keys:[EMPTY,LIVE,GONE]})},waiting).join('|');assert.match(list,/please wait/,style);assert.match(list,/1 not found/,style);
		for(const pane of [{series:[{key:EMPTY}],...filter({from:'folder'})},filter({from:'filter',filter:'Time to empty'}),filter({from:'unit',unit:'min'})]) {
			assert.match(drawn({style,...pane},waiting).join('|'),/unavailable/,style);assert.doesNotMatch(drawn({style,...pane},none).join('|'),/unavailable/,style);
		}
	}
	// Beside a frame the word shrinks to its column, so on the last dial it ends inside the strip.
	const four=['CPU usage','Busiest core','GPU usage','Core 1 usage'].map((label,at)=>({key:`k:${label}`,label,unit:'%',value:20+at}));
	for(const meterLook of ['full','liquid'])for(const [next,word] of [[{awaiting:['k:']},'please wait'],[{},'not found']] as const) {
		const slice=drawStrip(four,{style:'meters',meterLook,series:four.map(({key})=>({key}))},4,{...snapshotOf([],9),...next}).slices[3]!,at=new RegExp(`<text x="([\\d.]+)"[^>]*font-size="([\\d.]+)"[^>]*>${word}<`).exec(slice);
		assert.ok(at,`${meterLook}: ${word}`);assert.ok(Number(at[1])+inkSpan([{text:word,fontSize:Number(at[2]),fontWeight:600}]).right<=200,`${meterLook}: ${word} ends inside the dial`);
	}
	// After a wake its line is still there: the scale of its unit stays, with the word in place of the value.
	const before=[{key:LIVE,label:'Battery charge',unit:'%',value:76},{key:EMPTY,label:'Time to empty',unit:'min',value:300}],awake={...snapshotOf(before.slice(0,1),9),awaiting:waiting.snapshot.awaiting!};
	for(const style of ['trend','area']) {
		const said=(next:SensorSnapshot):string=>drawStrip(before,{style,series:[{key:EMPTY}]},4,next).words.join('|');
		assert.match(said(awake),/^306 min\|296\|.*please wait/,style);assert.match(said({...awake,awaiting:[]}),/^Time to empty.*not found/,`${style}: a reading that is gone has no line`);
	}
});
