import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeView} from '../../scripts/lib/strip-fixtures';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {composeDialSvg,type DialSettings} from '../../src/actions/sensor-dial';
import {SensorType,type Reading} from '../../src/hwinfo/types';
import type {PollerStatus} from '../../src/poller';
import {SessionStatsStore} from '../../src/stats';
import {METER_BAR_H,METER_BAR_Y,METER_LIMIT_Y,METER_WORD_BASELINE} from '../../src/strip/meters';
import {autoTarget,candidateScales,dialStops,scaleKindOf,scaleView,slotTexts,type ScaleAsk} from '../../src/strip/scale';
import {buildStripScene,historyWidthFor,stripAlertColors,stripBandsFor,WINDOW_MS,type StripSceneInput} from '../../src/strip/scene';
import {stripConfigOf} from '../../src/strip/settings';
import {inkEdges} from '../../src/ui/format';
import {computeGauge} from '../../src/ui/gauge';
import {ringValueFontSize} from '../../src/ui/key-renderer';
import {formatMeasurement,formatQuadMeasurement,formatStat,type MeasureOptions} from '../../src/ui/measure';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
import {loadThemes,resolvePalette} from '../../src/ui/themes';
applyGlobalThemeSettings({theme:'void',typeAccents:'off'});
const PRESSURE='mac:v1:system:memory-pressure',CYCLES='mac:v1:health:battery-cycles:count.v1',USAGE='mac:v1:system:memory-usage';
const auto:MeasureOptions={decimals:'auto',fahrenheit:false,dataUnits:'decimal'};
const reading=(key:string,label:string,unit:string,value:number,avg=value):Reading=>({key,label,unit,value,type:SensorType.Other,sensorIndex:0,id:0,valueMin:Math.min(1,value),valueMax:value,valueAvg:avg});
const status=(level:number,avg=level):PollerStatus=>{
	const readings=[reading(PRESSURE,'RAM pressure','level',level,avg),reading(CYCLES,'Battery cycles','cycles',94),reading(USAGE,'RAM usage','%',61)];
	return {state:'ok',source:'mac',snapshot:{pollTime:1,version:1,revision:1,sensors:[],readings,byKey:new Map(readings.map(row=>[row.key,row]))}} as unknown as PollerStatus;
};
const key=(settings:object,level:number,avg?:number):string=>compose({readingKey:PRESSURE,...settings} as ReadingSettings,status(level,avg));
const dial=(settings:object,level:number):string=>composeDialSvg({settings:{readingKey:PRESSURE,rotationKeys:[PRESSURE,CYCLES],...settings} as DialSettings,stats:new SessionStatsStore(),statMode:'current',overlay:null,pinned:false,cyclePaused:false},status(level),()=>undefined);
const words=(svg:string):string=>svg.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
const themes=loadThemes(),palette=resolvePalette(themes,'void',null,'normal');
/** The scene of a strip pane whose first reading is RAM pressure, Normal until `now` arrives half way. */
function scene(now:number,pane:object,encoders:4|6=4,others:readonly [string,string,string,number][]=[]) {
	const rows=[[PRESSURE,'RAM pressure','level',now] as [string,string,string,number],...others];
	const config=stripConfigOf({layout:'whole',encoders,window:'5m',theme:'void',panes:[{series:rows.map(([id,name])=>({key:id,name})),overlays:{minmax:true},...pane}]});
	const widthPx=historyWidthFor(config,encoders,0,2),measure={fahrenheit:false,decimals:config.decimals,dataUnits:'decimal' as const};
	const series=rows.map(([id,name,unit,value])=>({key:id,name,unit,state:'ok' as const,current:value,history:makeView({windowMs:WINDOW_MS[config.window],widthPx,unit,type:SensorType.Other,value:f=>unit==='level'&&f<.5?1:value})}));
	const alertColors=stripAlertColors(themes.alertValues,palette,config.background);
	const input:StripSceneInput={config,encoders,palette,text:{mode:'theme',color:undefined,dimSecondary:false},alertColors,dataUnits:'decimal',panes:[{series,bands:stripBandsFor(config.panes[0],series,measure),view:{mode:'live'},highlight:0}]};
	const prims=buildStripScene(input).prims,texts=prims.filter(prim=>prim.k==='text') as unknown as {text:string;x:number;y:number;size:number;fill:string}[];
	const rects=prims.filter(prim=>prim.k==='rect') as unknown as {y:number;h:number;w:number;paint:string}[];
	return {texts,rects,all:texts.map(prim=>prim.text).join(' | '),alertColors};
}
const LIMITS={bands:[{key:PRESSURE,warn:2,crit:4,unit:'level'}]};
const FOUR:[string,string,string,number][]=[1,2,3].map(n=>[`t${n}`,`Core ${n}`,'°C',61.3]);

test('a bar or ring shows how bad RAM pressure is, whatever the session has seen',()=>{
	const fraction=(value:number,extra:object={})=>computeGauge({value,unit:'level',alertBelow:false,...extra}).fraction;
	for(const evidence of [undefined,{min:1,max:1},{min:1,max:2},{min:1,max:4}]) {
		assert.deepEqual([1,2,4].map(value=>fraction(value,evidence&&{evidence:{min:Math.min(evidence.min,value),max:Math.max(evidence.max,value)}})),[.25,.5,1]);
	}
	const limited=[1,2,4].map(value=>fraction(value,{warn:2,crit:4}));
	assert.ok(limited[0]!>.2&&limited[1]!>.4&&limited[1]!<.5&&limited[2]!>.9,limited.join());
	assert.deepEqual(computeGauge({value:1,unit:'level',warn:2,crit:4,alertBelow:false}).zones.map(zone=>zone.level),['warn','crit']);
	assert.equal(fraction(2,{manualMin:1,manualMax:3}),.5,'typed ends win');
	assert.equal(computeGauge({value:5,evidence:{min:5,max:5},alertBelow:false}).fraction,.5,'a dial bar in any other unit keeps the session range');
});
test('a steady Normal is a quarter of a dial bar and of a key bar',()=>{
	const widths=(svg:string,y:string)=>[...svg.matchAll(new RegExp(`<rect x="[\\d.]+" y="${y}" width="([\\d.]+)"`,'g'))].map(match=>Number(match[1]));
	const [track,fill]=widths(key({displayMode:'bar'},1),'120');
	assert.equal(fill!/track!,.25);
	const bars=(svg:string)=>[...svg.matchAll(/<rect x="12" y="(\d+)" width="([\d.]+)" height="\d+" rx/g)].map(match=>Number(match[2]));
	const [whole,part]=bars(dial({},1));
	assert.ok(Math.abs(part!/whole!-.25)<.01,`${part} of ${whole}`);
	assert.ok(Math.abs(bars(dial({},2))[1]!/whole!-.5)<.01);
});
test('a strip scale of RAM pressure runs from 0 to 4 and the dial has nothing to turn',()=>{
	const view=scaleView('level',auto),kind=scaleKindOf('level');
	const ask=(lo:number,hi:number,extra:Partial<ScaleAsk>={}):ScaleAsk=>({need:{lo,hi},view,kind,maxTicks:5,...extra});
	assert.equal(kind,'level');
	for(const extra of [{},{meter:true as const}])for(const hi of [1,2,4])assert.deepEqual(autoTarget(ask(1,hi,extra)),{lo:0,hi:4});
	assert.deepEqual(autoTarget(ask(1,1,{kept:{lo:1}})),{lo:1,hi:4});assert.deepEqual(autoTarget(ask(1,1,{kept:{hi:2}})),{lo:0,hi:2});
	assert.ok(autoTarget(ask(1,6,{meter:true})).hi>=6,'a limit typed past Critical still fits');
	assert.ok(autoTarget(ask(1,1,{kept:{lo:5}})).hi>5,'a typed end past Critical still leaves a scale');
	const info={key:'',kind,view,need:{lo:1,hi:1},maxTicks:5,onScreen:4};
	assert.deepEqual(dialStops(info,4),[]);
	assert.deepEqual(candidateScales(ask(1,1),{lo:0,hi:4},true),[{lo:0,hi:4}]);
	assert.deepEqual(slotTexts(view,[{lo:0,hi:4}],5,' level',false),['4 level','0'],'no room is kept for a digit that never comes');
});
test('every strip graph prints 0 and 4 as its ends in all three states',()=>{
	for(const encoders of [4,6] as const)for(const level of [1,2,4])for(const pane of [{},LIMITS])for(const [style,more] of [['trend',{}],['area',{}],['heat',{}],['meters',{}],['meters',{meterLook:'full'}],['meters',{meterLook:'liquid'}]] as const){
		const {all}=scene(level,{style,...more,...pane},encoders),at=`${style} ${JSON.stringify(more)} ${level} on ${encoders}: ${all}`;
		assert.match(all,/(?:^| \| )(?:0 to 4|0 \| (?:.* \| )?4(?: level)?|4 level \| 0)(?: \||$)/,at);
		assert.doesNotMatch(all,/\d\.\d+ level|0\.99|1\.00/,at);
	}
});
test('a typed end of RAM pressure prints as typed beside the whole 0 and 4',()=>{
	const ends=(style:string,scale:object,encoders:4|6)=>scene(1,{style,scale},encoders).all;
	for(const encoders of [4,6] as const) {
		for(const style of ['trend','area'])assert.match(ends(style,{max:2},encoders),/^2 level \| 0 \|/,style);
		assert.match(ends('trend',{min:1,max:2},encoders),/^2 level \| 1 \|/);
		assert.match(ends('trend',{min:.5,max:2.5},encoders),/^2\.5 level \| 0\.5 \|/,'a typed half stays a half');
		assert.match(ends('heat',{max:2},encoders),/\| 0 \| 2 level$/);
		assert.match(ends('meters',{min:1,max:2},encoders),/\| 1 \| 2$/);
	}
	assert.deepEqual(slotTexts(scaleView('°C',auto),[{lo:36,hi:37}],5,' °C',false).slice(0,2),['37.00 °C','36.00'],'other units keep the decimals of their ticks');
});
test('an average between two levels keeps its decimals; the levels and whole counts do not',()=>{
	for(const [value,text] of [[4/3,'1.33'],[1.6,'1.60'],[3,'3']] as const) {
		assert.deepEqual(formatMeasurement(value,'level',auto),{valueText:text,unitText:'level'});
		assert.equal(formatQuadMeasurement(value,'level',auto).valueText,text);assert.equal(formatStat(value,'level',auto),text);
	}
	assert.equal(formatMeasurement(1,'level',auto).valueText,'Normal');
	assert.equal(formatMeasurement(1.6,'level',{...auto,decimals:'0'}).valueText,'2','set decimals still apply');
	assert.equal(formatMeasurement(311.6,'min',auto).valueText,'312');assert.equal(formatMeasurement(93.5,'cycles',auto).valueText,'94');
	for(const keyLayout of [undefined,'dual','triple','quad'])assert.match(words(key({statMode:'avg',keyLayout,secondaryReadingKey:USAGE,quadReadingKey3:CYCLES},2,4/3)),/1\.33 ?level/,String(keyLayout));
	const limit=scene(1,{style:'heat',bands:[{key:PRESSURE,warn:2.5,unit:'level'}]}).all;
	assert.match(limit,/warn 2\.50 level/,'a typed 2.5 is not said as 3');
});
test('a four-reading key says Warn and Crit inside the lens, with its own decimals too',()=>{
	const quad={keyLayout:'quad',secondaryReadingKey:PRESSURE,quadReadingKey3:CYCLES,quadReadingKey4:PRESSURE};
	for(const quadLabels of [false,true])for(const level of [1,2,4]) {
		const plain=key({...quad,quadLabels},level),own=key({...quad,quadLabels,readingFormats:{[PRESSURE]:{decimals:'2'}}},level);
		assert.equal(own,plain,`${level}: a word has no decimals`);
		for(const [,x,size,text] of own.matchAll(/<text x="(36|108)"[^>]*font-size="(\d+)"[^>]*>(Normal|Warn|Crit)</g)) {
			const ink=inkEdges([{text:text!,fontSize:Number(size),fontWeight:700}],'middle',Number(x));
			assert.ok(ink.left>=9.35&&ink.right<=134.1,`${text} at ${x} inks ${ink.left} to ${ink.right}`);
		}
	}
	assert.match(words(key({...quad,statMode:'avg',readingFormats:{[PRESSURE]:{decimals:'3'}}},2,4/3)),/1\.333/,'a number keeps its decimals');
});
test('min and max on a strip carry no unit after a word',()=>{
	assert.match(scene(4,{style:'trend'}).all,/min Normal · max Critical(?: \||$)/);
	assert.match(scene(1,{style:'area'}).all,/min Normal · max Normal(?: \||$)/);
	const usage=scene(1,{style:'trend',series:[{key:USAGE,name:'RAM usage'}]},4,[[USAGE,'RAM usage','%',61]]);
	assert.doesNotMatch(usage.all,/max \w+ level/);
});
test('cycles and level are never cut on a crowded face',()=>{
	for(const dialView of ['tworow','overview'])assert.match(words(dial({dialView},1)),/94 ?cycles/,dialView);
	assert.match(words(key({keyLayout:'triple',secondaryReadingKey:CYCLES,quadReadingKey3:USAGE,statMode:'avg'},2,4/3)),/1\.33 ?level .*94 ?cycles/);
});
test('Warning clears the ticks and the bar of its meter, and the three words share one line',()=>{
	for(const encoders of [4,6] as const)for(const others of [[],FOUR])for(const [level,word] of [[1,'Normal'],[2,'Warning'],[4,'Critical']] as const) {
		const text=scene(level,{style:'meters',...LIMITS},encoders,others).texts.find(prim=>prim.text===word)!;
		assert.deepEqual([text.y,text.size],[METER_WORD_BASELINE,36],word);
		// Tahoma Bold's g descends 0.207 em.
		assert.ok(text.y+.207*text.size<METER_LIMIT_Y&&METER_LIMIT_Y<METER_BAR_Y+METER_BAR_H);
	}
	const cpu=scene(1,{style:'meters'},4,FOUR).texts.find(prim=>prim.text==='61.3')!;
	assert.deepEqual([cpu.y,cpu.size],[56,43],'numbers keep their size and line');
});
test('a limit on the top of a narrow meter colors the end label and is not printed twice',()=>{
	const row=(bands:object[],others=FOUR)=>{const {texts,alertColors}=scene(1,{style:'meters',bands},4,others);return texts.filter(prim=>prim.y===94&&prim.x<200).map(prim=>[prim.text,prim.fill===alertColors.crit?'crit':prim.fill===alertColors.warn?'warn':'']);};
	assert.deepEqual(row([{key:PRESSURE,warn:2,crit:4,unit:'level'}]),[['0',''],['4','crit'],['2','warn']]);
	assert.deepEqual(row([{key:PRESSURE,warn:2,crit:3,unit:'level'}]).filter(([text])=>text==='4'),[['4','']],'an end no limit sits on stays plain');
});
test('a word in a ring keeps 4 px to the arc; numbers keep their sizes',()=>{
	for(const [word,size] of [['Normal',20],['Warning',17],['Critical',18]] as const) {
		assert.equal(ringValueFontSize(word),size);
		const ink=inkEdges([{text:word,fontSize:size,fontWeight:700}],'middle',72);
		assert.ok(ink.left>=35&&ink.right<=109,`${word} inks ${ink.left} to ${ink.right}`);
	}
	assert.deepEqual(['100','1820','12345'].map(ringValueFontSize),[36,29,24]);
});
test('Critical at 4 draws its red limit on every line graph, with its label clear of the line',()=>{
	const line=(view:ReturnType<typeof scene>,color:string)=>view.rects.filter(rect=>rect.h===1&&rect.w>150&&rect.paint===`fill="${color}"`);
	for(const encoders of [4,6] as const)for(const level of [1,2,4])for(const pane of [{style:'trend'},{style:'area'},{style:'trend',overlays:{axes:true}},{style:'trend',scale:{max:4}}]) {
		const view=scene(level,{...LIMITS,...pane},encoders),at=`${JSON.stringify(pane)} ${level} on ${encoders}: ${view.all}`;
		const [limit]=line(view,view.alertColors.crit),label=view.texts.find(prim=>prim.text==='crit 4 level');
		assert.ok(limit&&label,at);
		assert.ok(limit.y>=8,`the band shows over the line: ${limit.y}, ${at}`);
		assert.ok(label.y-label.size>=limit.y+1,`the label is under the line: ${label.y}, ${at}`);
		assert.match(view.all,/^4 level \| 0 \|/,'the ends keep their numbers');
	}
	const other:[string,string,string,number][]=[[USAGE,'RAM usage','%',61]];
	for(const style of ['compare','lanes'])for(const encoders of [4,6] as const) {
		const view=scene(4,{style,...LIMITS},encoders,other);
		assert.equal(line(view,view.alertColors.crit).length,1,style);
	}
	const plain=scene(4,{style:'trend'});
	assert.equal(line(plain,plain.alertColors.crit).length,0,'no limit, no red');
});
