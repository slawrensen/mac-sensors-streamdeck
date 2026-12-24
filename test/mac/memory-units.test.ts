import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {makeView} from '../../scripts/lib/strip-fixtures';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {composeDialSvg,type DialSettings} from '../../src/actions/sensor-dial';
import {SensorType,type Reading} from '../../src/hwinfo/types';
import {buildPreview,buildSensorTree} from '../../src/pi-protocol';
import type {PollerStatus} from '../../src/poller';
import {SessionStatsStore} from '../../src/stats';
import {scaleTicks,scaleView,toView} from '../../src/strip/scale';
import {buildStripScene,historyWidthFor,stripAlertColors,stripBandsFor,WINDOW_MS,type StripSceneInput} from '../../src/strip/scene';
import {stripConfigOf} from '../../src/strip/settings';
import {formatMeasurement,formatQuadMeasurement,formatStat,type MeasureOptions} from '../../src/ui/measure';
import {isMacMemory,measureFor} from '../../src/ui/reading-format';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
import {loadThemes,resolvePalette} from '../../src/ui/themes';
applyGlobalThemeSettings({theme:'void'});
/** What a 64 GB Mac reports: sysctl hw.memsize 68719476736, "Memory: 64 GB" in System Information. */
const RAM_64=68_719_476_736,DISK=292_596_883_456;
const RAM='mac:v1:system:memory-total',SWAP='mac:v1:system:swap-used',FREE_DISK='mac:v1:system:disk-root-available',CYCLES='mac:v1:health:battery-cycles:count.v1';
const reading=(key:string,label:string,unit:string,value:number):Reading=>({key,label,unit,value,type:SensorType.Other,sensorIndex:0,id:0,valueMin:value,valueMax:value,valueAvg:value});
const readings=[reading(RAM,'RAM total','B',RAM_64),reading(SWAP,'Swap used','B',536_870_912),reading(FREE_DISK,'Disk available','B',DISK),reading(CYCLES,'Battery cycles','cycles',94)];
const status={state:'ok',source:'mac',snapshot:{pollTime:1,version:1,revision:1,sensors:[{index:0,id:1,instance:0,name:'Mac'}],readings,byKey:new Map(readings.map(row=>[row.key,row]))}} as unknown as PollerStatus;
const auto:MeasureOptions={decimals:'auto',fahrenheit:false,dataUnits:'decimal'};
const shown=(row:Reading,base=auto,formats?:unknown):string=>{const m=formatMeasurement(row.value,row.unit,measureFor(base,formats,row));return `${m.valueText} ${m.unitText}`;};
const [ram,swap,disk,cycles]=readings as [Reading,Reading,Reading,Reading];
/** A face's text without its tags, so a value and its unit read as drawn. */
const words=(svg:string):string=>svg.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');

test('memory reads as macOS shows it, disks and rates in steps of 1000',()=>{
	assert.equal(shown(ram),'64.0 GB');assert.equal(shown(swap),'512 MB');assert.equal(shown(disk),'293 GB');
	assert.equal(shown({...ram,value:8*1024**3}),'8.00 GB');assert.equal(shown({...ram,value:0}),'0 B');
	assert.equal(shown(reading('mac:v1:system:network-receive','Network in','B/s',12_400_000)),'99.2 Mbps');
	assert.equal(formatStat(ram.value,ram.unit,measureFor(auto,undefined,ram)),'64.0GB');
	assert.equal(formatQuadMeasurement(ram.value,ram.unit,measureFor(auto,undefined,ram)).valueText,'64.0');
});
test('Binary stays as chosen, and a unit set for a memory reading is the size Auto shows it in',()=>{
	assert.equal(shown(ram,{...auto,dataUnits:'binary'}),'64.0 GiB');
	for(const base of [auto,{...auto,dataUnits:'binary' as const}])assert.equal(shown(ram,base,{[RAM]:{unit:'GB',decimals:'2'}}),'64.00 GB');
	assert.equal(shown(ram,auto,{[RAM]:{unit:'MB',decimals:'0'}}),'65536 MB');assert.equal(shown(disk,auto,{[FREE_DISK]:{unit:'GB',decimals:'2'}}),'292.60 GB');
	assert.equal(shown(ram,auto,{[RAM]:{unit:'GiB',decimals:'2'}}),'64.00 GiB');
	assert.equal(shown(ram,auto,{[RAM]:{decimals:'2'}}),'64.00 GB');
});
test('every byte row the native side files under Memory is memory, and no other row is',()=>{
	const rows=[...fs.readFileSync('native/hwmac/collectors.c','utf8').matchAll(/system_value\(packet, "([a-z0-9-]+)", "[^"]+", "([A-Za-z]+)"/g)];
	assert.ok(rows.length>=8);
	for(const [,key,group] of rows)assert.equal(isMacMemory({key:`mac:v1:system:${key}`}),group==='Memory',key);
});
test('a key, a dial, the reading list and the live preview agree',()=>{
	assert.match(words(compose({readingKey:RAM} as ReadingSettings,status)),/64\.0 GB/);
	assert.match(words(compose({readingKey:RAM,secondaryReadingKey:FREE_DISK,keyLayout:'dual'} as ReadingSettings,status)),/64\.0 GB .*293 GB/);
	for(const dialView of ['single','tworow','overview'])assert.match(words(composeDialSvg({settings:{readingKey:RAM,rotationKeys:[RAM,FREE_DISK],dialView} as DialSettings,stats:new SessionStatsStore(),statMode:'current',overlay:null,pinned:false,cyclePaused:false},status)),/64\.0 GB/);
	assert.deepEqual(buildSensorTree(status).groups[0]!.readings.map(row=>row.display),['64.0 GB','512 MB','293 GB','94 cycles']);
	assert.equal(buildPreview(status,{readingKey:RAM},true).display?.value,'64.0');
});
/** The texts of a one-pane strip over these readings. */
function paneTexts(rows:readonly Reading[],pane:object,highlight=0,readingFormats={}):string[] {
	const config=stripConfigOf({layout:'whole',encoders:6,window:'5m',theme:'void',panes:[{series:rows.map(row=>({key:row.key,name:row.label})),overlays:{minmax:true,axes:true},...pane}],readingFormats}),themes=loadThemes(),palette=resolvePalette(themes,'void',null,'normal');
	const widthPx=historyWidthFor(config,6,0,2),measure={fahrenheit:false,decimals:config.decimals,dataUnits:'decimal' as const};
	const series=rows.map(row=>({key:row.key,name:row.label,unit:row.unit,state:'ok' as const,current:row.value,history:makeView({windowMs:WINDOW_MS[config.window],widthPx,unit:row.unit,type:SensorType.Other,value:f=>row.value*(.5+.5*f)})}));
	const input:StripSceneInput={config,encoders:6,palette,text:{mode:'theme',color:undefined,dimSecondary:false},alertColors:stripAlertColors(themes.alertValues,palette,config.background),dataUnits:'decimal',panes:[{series,bands:stripBandsFor(config.panes[0],series,measure,config.readingFormats),view:{mode:'live'},highlight}]};
	return buildStripScene(input).prims.filter(prim=>prim.k==='text').map(prim=>(prim as {text:string}).text);
}
const stripTexts=(rows:readonly Reading[],style='trend'):string[]=>paneTexts(rows,{style,bands:[{key:rows[0]!.key,warn:32*1024**3,unit:'B'}]});
test('a joined touch strip prints memory, its limit and its scale the same way',()=>{
	for(const style of ['trend','meters','lanes']){
		const texts=stripTexts(style==='lanes'?[ram,swap]:[ram],style).join(' | ');
		assert.match(texts,/64\.0/,`${style}: ${texts}`);assert.doesNotMatch(texts,/68\.7|34\.4/,`${style}: ${texts}`);
	}
	assert.match(stripTexts([ram]).join(' | '),/warn 32\.0GB/);
	// A scale over memory alone counts as its values do; one that also holds a disk stays in steps of 1000.
	const view=scaleView('B',auto,'memory'),ticks=scaleTicks(view,{lo:0,hi:RAM_64},5);
	assert.equal(toView(view,RAM_64),RAM_64);assert.deepEqual([view.data?.base,view.data?.tiers[3]],[1024,'GB']);assert.ok(ticks);
	assert.match(stripTexts([ram,disk]).join(' | '),/293/);
	const own=scaleView('B',auto,'memory GB'),disks=scaleView('B',auto,'GB');
	assert.deepEqual([toView(own,RAM_64),own.shown],[64,'GB']);assert.equal(toView(disks,DISK),DISK/1e9);
});
test('Battery cycles is a whole count, and set decimals still apply',()=>{
	for(const [value,text] of [[0,'0'],[7,'7'],[94,'94'],[100,'100'],[1234,'1234']] as const){
		const row={...cycles,value};
		assert.equal(shown(row),`${text} cycles`);assert.equal(formatStat(value,'cycles',auto),text);assert.equal(formatQuadMeasurement(value,'cycles',auto).valueText,text);
	}
	assert.equal(shown(cycles,{...auto,decimals:'1'}),'94.0 cycles');
	for(const [level,word] of [[1,'Normal'],[2,'Warning'],[4,'Critical'],[3,'3 level']] as const)assert.equal(shown(reading('mac:v1:system:memory-pressure','RAM pressure','level',level)).trim(),word);assert.equal(shown(reading('t','Time to empty','min',312)),'312 min');
	assert.equal(shown(reading('t','CPU average','°C',94)),'94.0 °C');
	assert.match(words(compose({readingKey:CYCLES} as ReadingSettings,status)),/94 cycles/);
});

/** 64 GB of RAM with 40 GB used, 2 GB of swap and a disk. */
const GIB=1024**3,USED=reading('mac:v1:system:memory-used','RAM used','B',40*GIB),SWAPPED={...swap,value:2*GIB};
/** Scale to, typed for readings in bytes as the panel stamps it. */
const scaleTo=(max:number)=>({max,displayUnit:'B',displayUnitFor:{max:String(max)}});
test('a Group of memory and disks prints its one limit as its scale counts, Rows and Now, whatever is highlighted',()=>{
	const total=reading('mac:v1:system:disk-root-total','Disk total','B',1e12),group=(warn:number,view:string)=>({style:'group',group:{from:'list',view,keys:[],limits:{warn,unit:'B'}}});
	for(const view of ['rows','now'])for(const rows of [[ram,USED,disk,total],[disk,ram,USED,total]])for(let lit=0;lit<rows.length;lit++){
		const texts=paneTexts(rows,group(50e9,view),lit).join(' | ');
		assert.match(texts,/warn 50\.0GB/,`${view} ${lit}: ${texts}`);assert.doesNotMatch(texts,/46\.6/,`${view} ${lit}: ${texts}`);
	}
	for(const view of ['rows','now'])assert.match(paneTexts([ram,USED],group(48*GIB,view)).join(' | '),/warn 48\.0GB/,view);
});
test('a typed scale end prints as typed on every meter and lane of a pane',()=>{
	const scale=scaleTo(64e9);
	for(const style of ['meters','lanes'])for(const meterLook of style==='meters'?['','full','liquid']:['']){
		const texts=paneTexts([USED,disk],{style,meterLook,scale}).join(' | ');
		assert.doesNotMatch(texts,/59\.6/,`${style} ${meterLook}: ${texts}`);assert.match(texts,/64GB/,`${style} ${meterLook}: ${texts}`);
		assert.match(paneTexts([USED,SWAPPED],{style,meterLook,scale:scaleTo(64*GIB)}).join(' | '),/64GB/,`${style} ${meterLook}: memory alone`);
	}
	// A reading's own fixed unit stays its own: the pane decides only what a GB is.
	const total=reading('mac:v1:system:disk-root-total','Disk total','B',1e12),fixed=paneTexts([total,disk],{style:'meters',scale:scaleTo(2e12)},0,{[total.key]:{unit:'GB'}}).join(' | ');
	assert.match(fixed,/2000GB.*Disk available.*2\.0TB/);
});
