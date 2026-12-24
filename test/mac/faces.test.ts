import assert from 'node:assert/strict';
import {test} from 'node:test';
import sharp from 'sharp';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {composeDialSvg,type DialSettings} from '../../src/actions/sensor-dial';
import {SensorType,type Reading} from '../../src/hwinfo/types';
import type {PollerStatus} from '../../src/poller';
import {SessionStatsStore} from '../../src/stats';
import {ALERT_TRACK_DISTANCE} from '../../src/ui/alert-track';
import {ciede2000} from '../../src/ui/color-difference';
import {artPlace,artWindow} from '../../src/ui/deck-art';
import {haloRingColor} from '../../src/ui/dial-background';
import {inkEdges} from '../../src/ui/format';
import {drawnZones} from '../../src/ui/gauge';
import {glassSurfaces} from '../../src/ui/glass';
import {inKeyLens,renderDualKey,renderQuadKey,renderReadingKey,renderStatusKey,renderTripleKey,ringValueFontSize} from '../../src/ui/key-renderer';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
import {alertValueColor,loadThemes,resolvePalette} from '../../src/ui/themes';
import {contrast} from '../wcag';
applyGlobalThemeSettings({theme:'void',typeAccents:'off'});
const config=loadThemes(),palette=resolvePalette(config,'void',null,'normal');
const reading=(key:string,label:string,unit:string,value:number,type=SensorType.Temperature):Reading=>({key,label,unit,value,type,sensorIndex:0,id:0,valueMin:value,valueMax:value,valueAvg:value});
const ok=(readings:readonly Reading[]):PollerStatus=>({state:'ok',source:'mac',snapshot:{pollTime:1,version:1,revision:1,sensors:[],readings,byKey:new Map(readings.map(row=>[row.key,row]))}} as unknown as PollerStatus);
const count=(svg:string,text:string):number=>svg.split(text).length-1;

/** The ring's center and inner edge on the 144 px key (RING in key-renderer.ts). */
const RING_CENTER={x:72,y:90},RING_INNER=41,SCALE=4;
/** How tall Tahoma Bold's digits are, in em (RING_DIGIT_EM in key-renderer.ts). */
const DIGIT_EM=.727;
/** The farthest a ring value's drawn ink reaches from the ring's center, in key pixels, and its measured ink edges. */
async function inkReach(text:string,size:number):Promise<{reach:number;left:number;right:number}> {
	const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${144*SCALE}" height="${144*SCALE}" viewBox="0 0 144 144"><rect width="144" height="144" fill="#000"/><text x="72" y="94" text-anchor="middle" font-family="Tahoma" font-size="${size}" font-weight="700" fill="#fff">${text}</text></svg>`;
	const {data,info}=await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({resolveWithObject:true});
	let reach=0,left=144,right=0;
	for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[(y*info.width+x)*info.channels]!>127){
		const px=(x+.5)/SCALE,py=(y+.5)/SCALE;reach=Math.max(reach,Math.hypot(px-RING_CENTER.x,py-RING_CENTER.y));left=Math.min(left,px);right=Math.max(right,px);
	}
	return {reach,left,right};
}
test('a ring value never touches its ring, whatever its digits',async()=>{
	for(const text of ['88','100','105','856','777','1820','5779','7777','12345','77777','37.5','412.9','777.7','-77.7','-412.9','48700.1','-48700.1']) {
		const size=ringValueFontSize(text),drawn=await inkReach(text,size),edges=inkEdges([{text,fontSize:size,fontWeight:700}],'middle',72);
		// inkEdges ignores the blank before a leading digit, up to 2.6 px of a 7 at 36 px; a fallback font would miss the right edge.
		assert.ok(Math.abs(drawn.left-edges.left)<3&&Math.abs(drawn.right-edges.right)<.5,`${text} is drawn in Tahoma Bold`);
		assert.ok(drawn.reach<RING_INNER,`${text} at ${size} px inks to ${drawn.reach.toFixed(1)}`);
	}
});
test('a ring value changes size with its length, never with its digits, and short values keep theirs',()=>{
	for(const shapes of [['100','777','856'],['1111','5779'],['10000','77777'],['100.0','412.9']])assert.equal(new Set(shapes.map(ringValueFontSize)).size,1,shapes.join());
	assert.deepEqual(['7','88','37.5'].map(ringValueFontSize),[44,44,32]);
	assert.deepEqual(['100','1820','12345','412.9'].map(ringValueFontSize),[36,29,24,26],'no smaller than the arc asks');
});
test('a ring draws the next shorter text of a reading whose own format would cross the arc',async()=>{
	const disk=reading('d','Disk available','B',292596883456,SensorType.Other),face=(value:number,unit:string,decimals:string):{text:string;size:number} => {
		const svg=compose({readingKey:'d',displayMode:'ring',readingFormats:{d:{unit,decimals}}} as ReadingSettings,ok([{...disk,value}])),match=/<text x="72" y="94"[^>]*font-size="(\d+)"[^>]*>([^<]*)</.exec(svg)!;
		return {text:match[2]!,size:Number(match[1])};
	};
	for(const [value,unit,decimals] of [[292596883456,'MB','2'],[757757570000,'MB','2'],[292596883456,'KB','0'],[292596883456,'KB','1'],[292596883456,'B','0'],[77777777000,'KB','0']] as const){
		const {text,size}=face(value,unit,decimals),{reach}=await inkReach(text,size);
		assert.ok(reach<RING_INNER,`${value} in ${unit} draws ${text} at ${size} px, inking to ${reach.toFixed(1)}`);
	}
	assert.equal(face(292596883456,'MB','2').text,'292597','the decimals go first');
	assert.equal(face(29259688345,'MB','2').text,'29259.69','an exact text that clears the arc stays');
});
test('a Back tile shows its whole bar, and its ring and its line stay clear of the return arrow',()=>{
	const base={label:'CPU usage',valueText:'15',unitText:'%',statBadge:'',palette,returnMark:true};
	const bar=renderReadingKey({...base,gauge:{kind:'bar',fraction:.15,zones:[]}});
	assert.doesNotMatch(bar,/<rect x="0" y="116"/,'nothing is painted over the bar');
	const fill=new RegExp(`<rect x="([\\d.]+)" y="120" width="([\\d.]+)"[^>]*fill="${palette.accent}"`).exec(bar);
	assert.ok(fill&&Number(fill[1])>=40&&Number(fill[2])>=10,'a low reading keeps a visible fill, clear of the arrow');
	const ring=renderReadingKey({...base,gauge:{kind:'ring',fraction:.15,zones:[]}});
	const cap=5,hookTop=119-1.25;
	for(const [,y] of ring.matchAll(/<path d="M[\d.]+,([\d.]+) A46/g))assert.ok(Number(y)+cap<=hookTop-2,`the arc's start at ${y} clears the arrow`);
	assert.match(ring,/ A46,46/);
	// The arrow reaches x=33 plus half its 2.5 px line; the bar starts right of it. A line is masked there, before the arrow is drawn.
	assert.ok(bar.includes('d="M33 119')&&Math.min(...[...bar.matchAll(/<rect x="([\d.]+)" y="120"/g)].map(match=>Number(match[1])))>=33+2.5/2+4);
	const line=renderReadingKey({...base,history:[1,2,3,4]}),mask=line.indexOf('<rect x="0" y="116" width="40" height="28"');
	assert.ok(line.indexOf('<polyline')<mask&&mask<line.indexOf('d="M33 119'));
});
test('an alerting gauge keeps its track: no zone is painted in the key\'s own color',()=>{
	for(const displayMode of ['bar','ring'] as const)for(const [value,level] of [[72,'warn'],[90,'crit']] as const){
		const svg=compose({readingKey:'u',displayMode,warnValue:'65',critValue:'85'} as ReadingSettings,ok([reading('u','CPU usage','%',value,SensorType.Usage)])),field=config.alerts[level].bg;
		assert.equal(count(svg,`"${field}"`),1,`${displayMode} ${level}: only the background is ${field}`);
		assert.ok(svg.includes(`"${config.alerts[level].track}"`));
	}
	const calm=compose({readingKey:'u',displayMode:'bar',warnValue:'65',critValue:'85'} as ReadingSettings,ok([reading('u','CPU usage','%',40,SensorType.Usage)]));
	for(const zone of drawnZones([{from:0,to:1,level:'warn'},{from:0,to:1,level:'crit'}],config.alerts,palette.bg))assert.ok(calm.includes(`"${zone.color}"`),'a calm key marks both limits');
});
const row=(label:string,valueText:string,unitText:string,statBadge='')=>({label,valueText,unitText,statBadge});
test('nothing paints over the snoozed line, and the top names start under it',()=>{
	const snoozeBand='#70120B',cells=['CPU','GPU','PUMP','WATT'].map(label=>({label,valueText:'56',unitText:'°C',color:'#4CC2FF'}));
	const faces={two:renderDualKey({top:row('CPU average','62.4','°C'),bottom:row('GPU 1','54.8','°C'),palette,snoozeBand}),three:renderTripleKey({rows:[row('CPU','62','°C'),row('GPU','55','°C'),row('Fan 1','1820','RPM')],palette,snoozeBand}),four:renderQuadKey({cells,labels:true,palette,snoozeBand})};
	for(const [name,svg] of Object.entries(faces)){
		const after=svg.slice(svg.indexOf(snoozeBand));
		// The four-reading cross is a 2 px hairline that starts on the line's last row.
		for(const [,y,width,height] of after.matchAll(/<rect [^>]*?y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g))assert.ok(Number(width)<=2||Number(y)>=13||Number(y)+Number(height)<=10,`${name}: a rect at y ${y} covers the line`);
		for(const [,y,size] of after.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*font-size="([\d.]+)"/g))assert.ok(Number(y)-.727*Number(size)>=13,`${name}: text at y ${y}, ${size} px, starts on the line`);
	}
	// Without a snooze every top name keeps its place.
	assert.match(renderDualKey({top:row('CPU average','62.4','°C'),bottom:row('GPU 1','54.8','°C'),palette}),/<text x="72" y="22"/);
	assert.match(renderQuadKey({cells,labels:true,palette}),/<text x="36" y="22"/);
});
test('Ember: a warning row on a dial gets the alert field behind its number, in every other theme the color is enough',()=>{
	const rows=[reading('a','CPU average','°C',71.4),reading('b','GPU 1','°C',52.2),reading('c','Hottest core','°C',49)];
	const face=(theme:string,dialView:string,dialBackground:string)=>composeDialSvg({settings:{readingKey:'a',rotationKeys:['a','b','c'],theme,dialView,dialBackground,warnValue:'60',critValue:'90'} as DialSettings,stats:new SessionStatsStore(),statMode:'current',overlay:null,pinned:false,cyclePaused:false},ok(rows));
	assert.ok(ciede2000(config.themes.ember!.value,config.alertValues.warn)<=ALERT_TRACK_DISTANCE,'Ember\'s number is too close to the warning color');
	assert.ok(contrast(config.alerts.warn.value,config.alerts.warn.bg)>=4.5);
	for(const dialView of ['overview','tworow'])for(const background of ['theme','glass','outline','clear']){
		const svg=face('ember',dialView,background),cell=new RegExp(`<rect x="([\\d.]+)" y="[\\d.]+" width="([\\d.]+)" height="[\\d.]+" rx="3" fill="${config.alerts.warn.bg}"/><text x="([\\d.]+)"[^>]*font-size="(\\d+)"[^>]*fill="${config.alerts.warn.value}">71.4<`).exec(svg);
		assert.ok(cell,`${dialView} ${background}`);
		const ink=inkEdges([{text:'71.4',fontSize:Number(cell[4]),fontWeight:700}],'end',Number(cell[3]));
		assert.ok(Number(cell[1])<ink.left&&Number(cell[1])+Number(cell[2])>ink.right,'the field holds the number');
		assert.equal(count(svg,'rx="3" fill="'+config.alerts.warn.bg+'"'),1,'only the alerting row');
		for(const theme of Object.keys(config.themes).filter(name=>name!=='ember'))assert.equal(count(face(theme,dialView,background),`fill="${config.alerts.warn.bg}"/>`),0,`${theme} ${dialView} ${background}`);
	}
});
/** Every text run of a dial face, a unit's tspan included, with the alert field its line's ink lies on, if any. A field counts only when it is drawn before the text and holds its whole ink. */
function dialRuns(svg:string):{text:string;fill:string;y:number;size:number;bold:boolean;field:string|null}[] {
	const fields:{left:number;right:number;top:number;bottom:number;fill:string}[]=[],runs=[];
	for(const [element,tag,attributes,body] of svg.matchAll(/<(rect|text)\b([^>]*?)\/?>(?:((?:[^<]|<\/?tspan\b[^>]*>)*)<\/text>)?/g)) {
		const of=(name:string):string=>new RegExp(` ${name}="([^"]*)"`).exec(attributes!)?.[1]??'',x=Number(of('x')),y=Number(of('y'));
		if(tag==='rect'){if(of('rx')==='3'&&Object.values(config.alerts).some(alert=>alert.bg===of('fill')))fields.push({left:x,right:x+Number(of('width')),top:y,bottom:y+Number(of('height')),fill:of('fill')});continue;}
		const line=/^([^<]*)(?:<tspan\b([^>]*)>([^<]*)<\/tspan>)?$/.exec(body!);assert.ok(line,`a dial line is one run and at most one unit: ${element}`);
		const size=Number(of('font-size')),bold=of('font-weight')==='700',unit=line[2]===undefined?null:{text:line[3]!,fill:/ fill="([^"]*)"/.exec(line[2])?.[1]??'',size:Number(/ font-size="([^"]*)"/.exec(line[2])?.[1])};
		const ink=inkEdges([{text:line[1]!,fontSize:size,...(bold?{fontWeight:700 as const}:{})},...(unit?[{text:unit.text,fontSize:unit.size}]:[])],of('text-anchor') as 'start'|'middle'|'end',x);
		const field=fields.find(item=>ink.left>=item.left&&ink.right<=item.right&&y-DIGIT_EM*size>=item.top&&y<=item.bottom);
		assert.ok(field||!fields.some(item=>ink.right>item.left&&ink.left<item.right&&y>item.top&&y-DIGIT_EM*size<item.bottom),`"${body}" lies half on an alert field`);
		runs.push({text:line[1]!,fill:of('fill'),y,size,bold,field:field?.fill??null});
		if(unit)runs.push({text:unit.text,fill:unit.fill,y,size:unit.size,bold:false,field:field?.fill??null});
	}
	return runs;
}
test('every dial word reads at 4.5:1 on what is behind it, an alert field or its look\'s hardest surface, and an alert always shows',()=>{
	// In a list: over the warning, over the limit and calm. Two rows: the selected one is on the band.
	const rows=[reading('a','CPU average','°C',86),reading('b','GPU 1','°C',95),reading('c','Hottest core','°C',45.3)],power=reading('p','System total','W',18.9,SensorType.Power);let fields=0,plain=0,bars=0;
	const list=(settings:Record<string,unknown>)=>({settings:{readingKey:'a',rotationKeys:['a','b','c'],...settings},status:ok(rows),alerts:'rows'} as const);
	const one=(readingKey:string,alerts:'warn'|'crit'|null)=>({settings:{readingKey},status:ok([...rows,power]),alerts} as const);
	const views={
		'three rows':list({dialView:'overview'}),'three rows, stats below':list({dialView:'overview',overviewHeader:'bottom'}),'two rows':list({dialView:'tworow'}),
		'one, over the warning':one('a','warn'),'one, over the limit':one('b','crit'),'one, calm':one('c',null),'one, power':one('p',null),
		'no readings':{settings:{readingKey:'a'},status:{state:'unavailable',reason:'not-running',message:''} as PollerStatus,alerts:null},'nothing picked':{settings:{},status:ok(rows),alerts:null},'reading missing':one('gone',null)
	};
	try {
		for(const typeAccents of ['on','off'] as const) {
			applyGlobalThemeSettings({theme:'void',typeAccents});
			for(const [theme,colors] of Object.entries(config.themes))for(const look of ['glass','tint','outline','clear'] as const)for(const [view,{settings,status,alerts}] of Object.entries(views))for(const textMode of ['theme','dim'])for(const dialAccentWords of [false,true])for(const sensorValueColors of [false,true]) {
				const svg=composeDialSvg({settings:{...settings,theme,dialBackground:look,textMode,dialAccentWords,sensorValueColors,warnValue:'80',critValue:'90'} as DialSettings,stats:new SessionStatsStore(),statMode:'current',overlay:null,pinned:false,cyclePaused:false},status);
				const where=`${theme} ${look} ${view} ${textMode}${dialAccentWords?' accent words':''}${sensorValueColors?' type colors':''} ${typeAccents}`,{surface,band}=glassSurfaces(colors),bandTop=Number(/<rect x="0" y="(4|46)" width="200" height="40" fill="url\(#i\)"\/>/.exec(svg)?.[1]??NaN);
				const runs=dialRuns(svg);assert.ok(runs.length>=2,`${where}: words`);
				for(const run of runs) {
					// Clear promises no surface of its own: only its alert fields are known.
					const behind=run.field??(look==='clear'?null:look!=='glass'?haloRingColor(colors):run.y>bandTop&&run.y<=bandTop+40?band:surface);
					if(behind!==null)assert.ok(contrast(run.fill,behind)>=4.5,`${where}: "${run.text}" ${run.fill} on ${behind} is ${contrast(run.fill,behind).toFixed(2)}`);
				}
				if(alerts!=='rows') {
					// One reading shows its alert in the bar's fill, never behind a word.
					assert.ok(runs.every(run=>run.field===null),where);
					for(const level of ['warn','crit'] as const)assert.equal(new RegExp(`<rect x="12" y="84" width="[\\d.]+" height="6" rx="3" fill="${config.alerts[level].bg}"/>`).test(svg),level===alerts,`${where}: the ${level} bar fill`);
					if(alerts!==null)bars++;
					continue;
				}
				for(const [text,level] of [['86.0','warn'],['95.0','crit']] as const) {
					const run=runs.find(item=>item.text===text&&item.bold);assert.ok(run,`${where}: ${text}`);
					if(run.field!==null){fields++;assert.deepEqual([run.field,run.fill],[config.alerts[level].bg,config.alerts[level].value],where);}
					else {plain++;const on=look==='glass'?(run.y>bandTop&&run.y<=bandTop+40?band:surface):view==='two rows'&&text==='86.0'?colors.track:colors.bg;assert.equal(run.fill,alertValueColor(config,level,on),`${where}: ${text}`);}
				}
			}
		}
	} finally {applyGlobalThemeSettings({theme:'void',typeAccents:'off'});}
	assert.ok(fields>0&&plain>0&&bars>0,`${fields} numbers on a field, ${plain} in the alert color alone, ${bars} alert bars`);
});
/** The px between a three-reading row's name and its number, from the drawn SVG. */
function tripleGaps(svg:string):{name:string;gap:number}[] {
	const names=[...svg.matchAll(/text-anchor="start"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)],values=[...svg.matchAll(/text-anchor="end"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<tspan font-size="14"[^>]*>([^<]*)</g)];
	return names.map((name,i)=>({name:name[2]!,gap:inkEdges([{text:values[i]![2]!,fontSize:Number(values[i]![1]),fontWeight:700},{text:values[i]![3]!,fontSize:14}],'end',132).left-inkEdges([{text:name[2]!,fontSize:Number(name[1])}],'start',12).right}));
}
test('a three-reading name keeps a clear gap to its number, and none that was whole is cut for it',()=>{
	for(const {name,gap} of tripleGaps(renderTripleKey({rows:[row('GPU proximity','54.8','°C'),row('CPU average','62.4','°C'),row('Fan 1','1820','RPM')],palette})))assert.ok(gap>=6,`${name}: ${gap.toFixed(2)} px`);
	const [tight]=tripleGaps(renderTripleKey({rows:[row('System total','164','W'),null,null],palette}));
	assert.equal(tight!.name,'System total','whole at the old gap beats cut at the new one');assert.ok(tight!.gap>=2.7);
	// The name pays for the gap, the number never does: a whole name may step down to 11 px.
	const drawn=(label:string,value:string,unit:string):string[] => [.../text-anchor="start"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<[\s\S]*?text-anchor="end"[^>]*font-size="(\d+)"/.exec(renderTripleKey({rows:[row(label,value,unit),null,null],palette}))!].slice(1);
	assert.deepEqual(drawn('CPU average','62','°C'),['11','CPU average','18']);
	assert.deepEqual(drawn('Fan 1','1820','RPM'),['13','Fan 1','18']);
	// A name that fits at neither gap is cut at the smallest normal size, and the cut one keeps the wider gap.
	assert.deepEqual(drawn('Core 0 Clock','2385','MHz'),['12','Cor…','18']);
	const [cut]=tripleGaps(renderTripleKey({rows:[row('Core 0 Clock','2385','MHz'),null,null],palette}));assert.ok(cut!.gap>=6,cut!.gap.toFixed(2));
});
test('a pinned stat reads as its own word, and a press that changes it never resizes the number',()=>{
	const line=(value:string,unit:string,badge:string):{size:number;badgeText:string} => {
		const svg=renderDualKey({top:row('Network out',value,unit,badge),bottom:row('GPU 1','54.8','°C','AVG'),palette}),match=/y="56"[^>]*font-size="(\d+)"[^>]*>([^<]*)<tspan[^>]*>([^<]*)<\/tspan><tspan[^>]*>([^<]*)</.exec(svg)!;
		assert.ok(inKeyLens([{text:match[2]!,fontSize:Number(match[1]),fontWeight:700},{text:match[3]!,fontSize:14},{text:match[4]!,fontSize:12,fontWeight:700}]),`${value} ${unit} ${badge}`);
		return {size:Number(match[1]),badgeText:match[4]!};
	};
	for(const [value,unit] of [['9.60','Gbps'],['3650','RPM'],['1011','MB/s'],['62.4','°C']] as const){
		const lines=['MIN','MAX','AVG'].map(badge=>line(value,unit,badge));
		for(const [i,badge] of ['MIN','MAX','AVG'].entries())assert.equal(lines[i]!.badgeText,'\u2002'+badge,`${value} ${unit}`);
		assert.equal(new Set(lines.map(item=>item.size)).size,1);
	}
	// Long values and wide units, under names that leave the badge room beside them, nearly do, or do not.
	const valueLine=(label:string,value:string,unit:string,badge:string):string => /y="56"[^>]*font-size="\d+"[^>]*>.*?<\/text>/.exec(renderDualKey({top:row(label,value,unit,badge),bottom:row('GPU 1','54.8','°C'),palette}))![0].replace(/(MIN|MAX|AVG)(?=<)/,'');
	for(const label of ['Network out','Fan 1','CPU aver','CPU avera','GPU proxi','RAM active','RAM compr.','Hottest c','Swap used','Disk free'])for(const value of ['7','100','1011','1820','62.4','100.00','12345','100000','123456','1024.00','1234567','-8888.8','12345678','1234567890'])for(const unit of ['','%','°C','RPM','MB/s','MiB/s','KiB/s','kbps','cycles','requests/sec'])
		assert.equal(new Set(['MIN','MAX','AVG'].map(badge=>valueLine(label,value,unit,badge))).size,1,`${label}: ${value} ${unit}`);
	assert.ok(line('100000','kbps','MAX').badgeText.startsWith('\u2002'),'the smallest size keeps the space where it fits');
	assert.equal(line('123456','cycles','MAX').badgeText,'MAX','a line too long even then draws tight');
});
test('a status key\'s second line, the one that says what to do, reads at 4.5:1 or better',()=>{
	const svg=renderStatusKey({icon:'warning',accent:'#E8940D',lines:['No sensor data','copy report']}),fill=/fill="(#[0-9a-f]{6})">copy report</i.exec(svg)?.[1];
	assert.ok(fill&&contrast(fill,'#000000')>=4.5,String(fill));
});
test('a Stream Deck Mini draws one picture across its six keys',()=>{
	// docs.elgato.com/img/streamdeck/hid/sd-mini-pixel-layout.svg: 14/80/28/80/27/80/11 across, 26/80/28/80/26 down.
	const at=(column:number,row:number)=>artWindow(artPlace({id:'deck',type:1,columns:3,rows:2},{column,row},`key${column}${row}`,false),144,144);
	const first=at(0,0),last=at(2,1);
	assert.deepEqual([first.aligned,first.panel.w,first.panel.h],[true,320,240]);assert.equal(first.seed,last.seed);
	assert.deepEqual([first.rect,last.rect],[{x:14,y:26,w:80,h:80},{x:14+80+28+80+27,y:26+80+28,w:80,h:80}]);
	assert.deepEqual([320-last.rect.x-80,240-last.rect.y-80],[11,26]);
});
