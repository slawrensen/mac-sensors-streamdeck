// The Mac words and units of the staged panels, proven against the readings a Mac lists (sensor-list.ts).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {fixedUnitScale,FIXED_DATA_UNITS,formatMeasurement} from '../../src/ui/measure';
import {isMacMemory,measureFor,setMemoryCalculations} from '../../src/ui/reading-format';
import {parseCalculatedReadings} from '../../src/hwinfo/calculated';
import {computedKey,measurementKey} from '../../src/mac/provider';
import {SAVED_NAMES,savedReadingName} from '../../src/mac/saved-names';
import {catalog,macSensorList,nativeNamed,staged,stagedModels,type CatalogRow} from './sensor-list';
import type {NativeRow} from '../../src/mac/native-api';

type View={unit:string;factor:number;base?:string};
type ViewFor=(unit:string|null,key:unknown,numbers:unknown[])=>View;
type Row={hay:string;words:string[]};
type Model={
	isDeleteKey:(ev:unknown)=>boolean;
	limitView:(unit:unknown,size:number,binary?:boolean,fixed?:string,memory?:boolean)=>View;
	isMacMemory:(key:unknown,calculated?:unknown)=>boolean;
	limitShown:(text:string,view:View)=>string;
	limitStored:(text:string,view:View)=>string;
	searchText:(group:string,reading:unknown)=>Row;
	searchMatches:(row:Row,token:string,typed?:string[])=>boolean;
	otherMacOf:(key:string,groups:unknown)=>string|null;
	savedMacName:(key:string,groups:unknown)=>string|null;
	savedUnitOf:(key:unknown)=>string|null;
	savedLimitUnits:(kind:string,settings:unknown,unit:unknown,bar?:boolean)=>{stored:string;edited:string}|null;
	alertsSummary:(kind:string,settings:unknown,preview:unknown,viewFor:ViewFor)=>string;
	keyAlertTimingSummary:(settings:unknown,preview:unknown,viewFor:ViewFor)=>string;
};
type StripModel={FILTER_EXAMPLES:string[];filterExamples:(groups:unknown,options?:{max?:number})=>string[];filterReport:(filter:string,groups:unknown)=>{count:{status:string;drawn:number;sameUnit:number;otherUnits:number}};styleCheck:(...args:unknown[])=>{note:string|null};ruleReadings:(rule:unknown,first:string,groups:unknown,unit:string)=>{key:string;value:number}[]};
const stagedPanels=staged(),models=stagedModels(stagedPanels),model=models.hwModel as Model,strip=models.hwStripModel as StripModel;

/** The readings a panel's search lists for typed text, first row first. */
async function searchRows(text:string):Promise<{key:string;label:string}[]> {
	const tokens=text.toLowerCase().split(/\s+/).filter(Boolean);
	return (await macSensorList()).flatMap(group=>group.readings.filter(reading=>{const row=model.searchText(group.name,reading);return tokens.every(token=>model.searchMatches(row,token,tokens));}));
}
/** Their labels alone, for the tests that compare names. */
const search=async(text:string):Promise<string[]>=>(await searchRows(text)).map(reading=>reading.label);
/** The labels of the listed readings `takes` accepts. */
async function listed(takes:(group:string,reading:{label:string;type:number;unit:string})=>boolean):Promise<string[]> {
	return (await macSensorList()).flatMap(group=>group.readings.filter(reading=>takes(group.name,reading)).map(reading=>reading.label));
}

test('the reading search finds rows by the kind of reading, though no Mac label says it',async()=>{
	assert.equal(catalog.filter(row=>/temp/i.test(`${row.group} ${row.label}`)).length,0,'no label carries the word, so the search has to');
	const temperatures=await listed((_,reading)=>reading.type===1);
	assert.ok(temperatures.length>40);
	for(const word of ['temp','temps','temperature','Temperature','°C'])assert.deepEqual(await search(word),temperatures,word);
	assert.deepEqual(await search('cpu temp'),await listed((group,reading)=>group==='CPU'&&reading.type===1));
	assert.equal((await search('cpu temp'))[0],'CPU average','Return picks the first row');
	assert.deepEqual(await search('gpu temperature'),await listed((group,reading)=>group==='GPU'&&reading.type===1));
	assert.deepEqual(await search('disk temp'),['SSD','SSD SMART'].filter(label=>temperatures.includes(label)));
	const powers=await listed((_,reading)=>reading.type===5);
	for(const word of ['watt','watts'])assert.deepEqual(await search(word),powers,word);
	const byPower=await search('power');assert.ok(powers.length>0&&powers.every(label=>byPower.includes(label)));
	for(const word of ['fan','fans','rpm','fan speed'])assert.deepEqual(await search(word),await listed(group=>group==='Fans'),word);
	assert.deepEqual(await search('voltage'),await listed((_,reading)=>reading.type===2));
	assert.deepEqual(await search('amps'),await listed((_,reading)=>reading.type===4));
});
test('the reading search finds memory, network, disk, battery and usage, and their common names',async()=>{
	for(const word of ['memory','ram'])assert.deepEqual(await search(word),await listed(group=>group==='Memory'),word);
	for(const word of ['network','internet'])assert.deepEqual(await search(word),await listed(group=>group==='Network'),word);
	for(const word of ['disk','storage','drive'])assert.deepEqual(await search(word),await listed(group=>group==='Storage'),word);
	assert.deepEqual(await search('battery'),await listed(group=>group==='Battery'));
	assert.equal((await search('usage'))[0],'CPU usage');
	const cores=Array.from({length:18},(_,i)=>`Core ${i+1} usage`);
	assert.deepEqual(await search('cpu load'),['CPU usage','Busiest core',...cores]);
	assert.deepEqual(await search('gpu load'),['GPU usage']);
	for(const words of ['memory load','ram load','ram utilization'])assert.deepEqual(await search(words),['RAM usage'],words);
	assert.deepEqual(await search('battery time'),['Time to empty','Time to full']);
	assert.deepEqual(await search('memory usage'),['RAM usage']);
	assert.deepEqual(await search('memory used'),['RAM used','Swap used']);
	assert.deepEqual(await search('disk usage'),['Disk total','Disk available']);
	assert.deepEqual(await search('disk free'),['Disk available']);
	assert.deepEqual(await search('download'),['Network in']);
	assert.deepEqual(await search('upload'),['Network out']);
	assert.deepEqual(await search('processor'),await listed(group=>group==='CPU'));
	assert.deepEqual(await search('graphics'),await listed(group=>group==='GPU'));
	assert.deepEqual(await search('wifi'),['Wi-Fi']);
	assert.deepEqual(await search('cpu temp fan'),[]);
});
test('the reading search finds a reading by the name TG Pro or Mac Sensors 1.0.2 gives it',async()=>{
	const starting=(...starts:string[])=>listed((_,reading)=>starts.some(start=>new RegExp(`^${start}( \\d+)?$`).test(reading.label)));
	const ports=['Ports left','Ports right'];
	assert.equal((await search('performance')).length,12);
	assert.deepEqual(await search('performance'),await starting('Perf core'));
	assert.equal((await search('performance core 3'))[0],'Perf core 3');
	for(const word of ['thunderbolt','usb-c','usbc'])assert.deepEqual(await search(word),ports,word);
	assert.deepEqual(await search('left thunderbolt ports proximity'),['Ports left']);assert.deepEqual(await search('thunderbolt right'),['Ports right']);
	assert.deepEqual((await search('proximity')).sort(),['Battery 2','Charger','Ports left','Ports right','Power supply','Wi-Fi']);
	assert.deepEqual(await search('charger proximity'),['Charger']);assert.deepEqual(await search('power supply proximity'),['Power supply']);
	for(const word of ['wireless','airport','wireless proximity'])assert.deepEqual(await search(word),['Wi-Fi'],word);
	for(const word of ['computer','computer average'])assert.deepEqual(await search(word),['Mac average'],word);
	assert.deepEqual((await search('trackpad')).sort(),['Pad actuator','Trackpad']);assert.deepEqual(await search('trackpad actuator'),['Pad actuator']);
	// docs/data-sources.md: which of its battery and drive columns each reading equals.
	assert.deepEqual(await search('battery gas gauge'),['Battery gauge']);assert.deepEqual(await search('battery management unit'),['Battery']);assert.deepEqual(await search('battery proximity'),['Battery 2']);
	// 1.0.2 named the SMC sensor NAND and the SMART one Internal SSD; TG Pro's SSD (NAND I/O) equals the SMART one.
	assert.deepEqual(await search('nand'),['SSD','SSD SMART']);assert.deepEqual(await search('SSD (NAND I/O)'),['SSD SMART']);
	assert.deepEqual(await search('Highest CPU'),['Hottest core']);assert.deepEqual(await search('Charge Cycle Count'),['Battery cycles']);
	for(const text of ['fan left','left side','right side'])assert.deepEqual(await search(text),[],`${text}: which fan is on which side is not known`);
	// Every label with other names is one the Mac catalog or a computed or health reading has, and a person's own name gets none.
	const table=/const LABEL_WORDS = \{([\s\S]*?)\};/.exec(stagedPanels['pi-model.js']!)![1]!,labels=[...table.matchAll(/^\t\t"?([^":]+)"?: "/gm)].map(match=>match[1]!);
	const real=new Set([...catalog.map(row=>row.label.replace(/ \d+\b/,'')),...catalog.map(row=>row.label),...Object.values(SAVED_NAMES)]);
	assert.equal(labels.length,19);assert.deepEqual(labels.filter(label=>!real.has(label)),[]);
	const own=model.searchText('Calculated (plugin)',{key:'calc:1',label:'Charger',unit:'W',type:5});assert.equal(model.searchMatches(own,'proximity'),false);
	const efficiency=model.searchText('CPU',{key:'mac:v1:smc:x',label:'Eff core 2',unit:'°C',type:1});assert.equal(model.searchMatches(efficiency,'efficiency'),true);
});
test('every name Mac Sensors 1.0.2 gave a reading on the measured Mac still finds that reading',async()=>{
	const {readings}=JSON.parse(fs.readFileSync('test/mac/fixtures/mac17-9-readings-1.0.2.json','utf8')) as {readings:{identity:string;label:string}[]};
	assert.equal(readings.length,89);
	const lost:string[]=[];
	for(const {identity,label} of readings)if(!(await searchRows(label)).some(reading=>reading.key===identity))lost.push(label);
	assert.deepEqual(lost,[]);
	assert.equal((await search('CPU super cluster sensor 3'))[0],'Super zone 3');assert.deepEqual(await search('Fan 2 maximum'),['Fan 2 max']);
	assert.deepEqual(await search('Startup volume total'),['Disk total']);assert.deepEqual(await search('Network send'),['Network out']);
	// A word many rows could claim adds none of them until the word beside it is typed.
	const named=async(text:string)=>listed((group,reading)=>`${group} ${reading.label}`.toLowerCase().includes(text));
	for(const text of ['sensor','charge'])assert.deepEqual(await search(text),await named(text),text);
});
test('the other names add no row to a search for cpu, core or a kind of reading',async()=>{
	const rows=(await macSensorList()).flatMap(group=>group.readings.map(reading=>({label:reading.label,name:`${group.name} ${reading.label}`.toLowerCase()})));
	for(const text of ['cpu','core','gpu','battery','ssd','super','average'])assert.deepEqual(await search(text),rows.filter(row=>row.name.includes(text)).map(row=>row.label),text);
});
test('a search by name lists what names alone gave, and one or two letters look in names alone',async()=>{
	const groups=await macSensorList(),rows=groups.flatMap(group=>group.readings.map(reading=>({label:reading.label,name:`${group.name} ${reading.label}`.toLowerCase()})));
	const byName=(text:string)=>rows.filter(row=>text.toLowerCase().split(/\s+/).every(word=>row.name.includes(word))).map(row=>row.label);
	for(const text of ['cpu','core 1','super','swap','ssd','fan 1','c','b','w'])assert.deepEqual(await search(text),byName(text),text);
	for(const text of ['in','us','te','se','ra','di','fr','network in','storage re'])assert.deepEqual(await search(text),byName(text),text);
	// Every reading's own name, typed in full, lists what the names alone did; a word that also names a kind (usage) may add rows, never lose one.
	for(const {label} of rows){const found=await search(label);assert.deepEqual(byName(label).filter(name=>!found.includes(name)),[],label);assert.equal(found[0],byName(label)[0],label);}
});

/** The rows one chip lists for a family table, as a panel's sensor list. */
function chipList(scope:string,variant:string):unknown {
	const rows=catalog.filter((row:CatalogRow)=>row.scope==='apple'||(row.scope===scope&&(!row.variants||row.variants.includes(variant))));
	const reading=(row:{key:string;label:string},unit:string)=>({key:row.key,label:row.label,unit,value:40,type:1});
	const groups=[...new Set(rows.map(row=>row.group))].map(name=>({name,matchName:name,readings:rows.filter(row=>row.group===name).map(row=>reading(row,'°C'))}));
	const usage=Array.from({length:8},(_,i)=>({...reading({key:`c${i+1}`,label:`Core ${i+1} usage`},'%'),type:7}));
	const cpu=groups.find(group=>group.name==='CPU');if(cpu)cpu.readings.push(...usage);else groups.push({name:'CPU',matchName:'CPU',readings:usage});
	return [...groups,{name:'Network',matchName:'Network',readings:[reading({key:'in',label:'Network in'},'B/s'),reading({key:'out',label:'Network out'},'B/s')]}];
}
test('every suggested filter matches real Mac rows, and the one shown in the field works on every Apple chip',async()=>{
	const shown=[...stagedPanels['sensor-dial.html']!.matchAll(/<input id="sp[01]-filter"[^>]*placeholder="([^"]*)"/g)].map(match=>match[1]!);
	assert.equal(shown.length,2);assert.equal(shown[0],shown[1]);assert.ok(strip.FILTER_EXAMPLES.includes(shown[0]!));
	const families=(JSON.parse(fs.readFileSync('native/hwmac/catalog.json','utf8')) as {families:Record<string,{variants:string[]}>}).families;
	const offered=new Set(strip.filterExamples(await macSensorList(),{max:99}));
	assert.ok(offered.size>=5,[...offered].join(' '));
	for(const [scope,{variants}] of Object.entries(families))for(const variant of variants){
		const groups=chipList(scope,variant),chip=`${scope} ${variant}`;
		assert.ok(strip.filterExamples(groups).length>=3,`${chip}: ${strip.filterExamples(groups).join(' ')}`);
		for(const example of strip.filterExamples(groups,{max:99}))offered.add(example);
		const {count}=strip.filterReport(shown[0]!,groups);
		assert.ok(count.status==='ok'&&count.sameUnit>=2&&count.otherUnits===0&&count.drawn===count.sameUnit,`${chip}: ${JSON.stringify(count)}`);
	}
	assert.deepEqual(strip.FILTER_EXAMPLES.filter(example=>!offered.has(example)),[],'an example no Mac is offered');
	assert.deepEqual(strip.filterExamples(await macSensorList()),['*core * usage','*super core*','*gpu region*','*fan ?']);
});

test('a limit is typed in the unit the face shows a data reading in',()=>{
	for(const binary of [false,true])for(const [unit,values] of [['B',[1.5e6,2.4e7,8.56e11,3.2e12,6.8719476736e10]],['B/s',[2e5,1.25e7,3.1e8,4e9]]] as const)for(const value of values){
		const face=formatMeasurement(value,unit,{decimals:'3',fahrenheit:false,dataUnits:binary?'binary':'decimal'}),view=model.limitView(unit,value,binary);
		if(value/view.factor<1)continue; // under the smallest offered step, checked below
		assert.equal(view.unit,face.unitText,`${value} ${unit}`);
		assert.ok(Math.abs(value/view.factor-Number(face.valueText))<0.001,`${value} ${unit}: ${value/view.factor} against ${face.valueText}`);
	}
	// A Mac's memory: the same GB on the face, in the field and in a unit set for the reading.
	const ram='mac:v1:system:memory-used';
	assert.equal(model.isMacMemory(ram),isMacMemory({key:ram}));
	for(const value of [2.4e7,48*1024**3,6.8719476736e10])for(const dataUnits of ['decimal','binary'] as const)for(const fixed of [undefined,...FIXED_DATA_UNITS]){
		const face=formatMeasurement(value,'B',measureFor({decimals:'3',fahrenheit:false,dataUnits},fixed===undefined?undefined:{[ram]:{unit:fixed}},{key:ram,unit:'B'})),view=model.limitView('B',value,dataUnits==='binary',fixed,true);
		assert.equal(view.unit,face.unitText);assert.ok(Math.abs(value/view.factor-Number(face.valueText))<0.001,`${value} ${view.unit}: ${value/view.factor} against ${face.valueText}`);
	}
	assert.equal(model.limitStored('48',model.limitView('B',6.4e10,false,undefined,true)),String(48*1024**3),'48 beside (GB) is the 48.0 GB a key shows');
	// A swap file or a link at rest still offers a step a limit is thought of in.
	assert.deepEqual([model.limitView('B',0),model.limitView('B/s',900),model.limitView('B/s',900,true)].map(view=>view.unit),['MB','Mbps','MiB/s']);
	// A reading's own fixed unit wins, at the size the face divides by.
	for(const fixed of FIXED_DATA_UNITS){const view=model.limitView('B',8.56e11,false,fixed);assert.equal(view.unit,fixed);assert.ok(Math.abs(view.factor*fixedUnitScale('B',fixed)!-1)<1e-12,fixed);}
	for(const unit of ['°C','°F','RPM','W','%','','cycles'])assert.deepEqual(model.limitView(unit,5e9),{unit,factor:1});
	assert.deepEqual(model.limitView(null,1),{unit:'',factor:1});
});
/** The staged panel's own limit fields over a sensor list, without a browser: what each shows, and what typing in one saves. */
type ListRow={key:string;unit:string;value:number};
function limitFieldsOf(rows:readonly ListRow[],settings:Record<string,unknown>,rotation:readonly string[],globals:Record<string,unknown>={}) {
	const text=stagedPanels['pi-common.js']!,from=text.indexOf('\tconst limitViewPins = new Map();'),end='\thw.on("render", syncLimitFields);\n',to=text.indexOf(end);
	assert.ok(from>0&&to>from);
	type Field={id:string;value:string;disabled:boolean;title:string;typed?:()=>void;addEventListener:(name:string,run:()=>void)=>void};
	const fields=new Map(['f-warn','f-crit','f-hyst'].map(id=>{const field:Field={id,value:'',disabled:false,title:'',addEventListener:(_,run)=>{field.typed=run;}};return [id,field] as const;}));
	const page:{getElementById:(id:string)=>Field|null;activeElement:Field|null}={getElementById:id=>fields.get(id)??null,activeElement:null},views=new Map<Field,View>(),tree=[{readings:rows}];
	const hw={kind:'dial',state:{globals,settings,preview:null},setLimitView:(field:Field,view:View)=>{views.set(field,view);},on:()=>{}};
	const find=(key:unknown)=>{const reading=rows.find(row=>row.key===key);return reading===undefined?null:{reading};};
	const block=new Function('document','hw','model','tree','treeHasSnapshot','treeEntryOf','readingKeysOf','readingColorKeys',`${text.slice(from,to)}\nreturn {limitViewFor,syncLimitFields};`)(page,hw,model,tree,true,find,(key:string)=>[key],()=>rotation) as {limitViewFor:(unit:string,key:unknown,formats:unknown,stored?:unknown[],group?:{id:string;readings:readonly {key:string;value?:number}[]}|null)=>View;syncLimitFields:()=>void};
	const show=()=>{block.syncLimitFields();};
	show();
	return {
		view:block.limitViewFor,
		shown:(id:string,stored:string)=>model.limitShown(stored,views.get(fields.get(id)!)!),
		turn:(key:string)=>{settings.readingKey=key;show();},
		focus:(id:string)=>{page.activeElement=fields.get(id)!;},
		/** Replaces the text of the field under the caret; what the panel would save. */
		type:(id:string,value:string)=>{const field=fields.get(id)!;field.value=value;field.typed!();return model.limitStored(value,views.get(field)!);}
	};
}
const GIB=1024**3,USED={key:'mac:v1:system:memory-used',unit:'B',value:40*GIB},USAGE={key:'mac:v1:system:memory-usage',unit:'%',value:62},LEVEL={key:'mac:v1:system:memory-pressure',unit:'level',value:1},DISK={key:'mac:v1:system:disk-root-available',unit:'B',value:3e11},CPU={key:'mac:v1:computed:Mac17%2C9:cpu-average:temp.v1',unit:'°C',value:60};
test('a dial turned to a reading its limits do not cover shows them as the first reading they cover does',()=>{
	const list=[USED,USAGE,LEVEL,DISK,CPU],limits=()=>({readingKey:USED.key,alertUnit:'B',warnValue:String(48*GIB)});
	for(const [rotation,away] of [[[USED,CPU],CPU],[[USED,DISK,LEVEL],LEVEL],[[CPU,USED,USAGE],USAGE],[list,LEVEL]] as const){
		const fields=limitFieldsOf(list,limits(),rotation.map(row=>row.key));
		assert.equal(fields.shown('f-warn',String(48*GIB)),'48');
		fields.turn(away.key);
		assert.equal(fields.shown('f-warn',String(48*GIB)),'48',`${away.key} after ${rotation.map(row=>row.key).join()}`);
		fields.focus('f-hyst');
		assert.equal(fields.type('f-hyst','2'),String(2*GIB),'Clear by is saved in the same GB');
	}
	const disks=limitFieldsOf(list,{readingKey:CPU.key,alertUnit:'B',warnValue:'50000000000'},[CPU.key,DISK.key,USED.key]);
	assert.equal(disks.shown('f-warn','50000000000'),'50','a disk first in the rotation keeps steps of 1000');
});
test('a limit typed while the dial turns between memory and a disk is saved in the GB now on the dial',()=>{
	for(const [from,to,saved] of [[USED,DISK,'50000000000'],[DISK,USED,String(50*GIB)]] as const){
		const fields=limitFieldsOf([USED,DISK],{readingKey:from.key,alertUnit:'B',warnValue:String(48*GIB)},[USED.key,DISK.key]);
		fields.focus('f-warn');fields.type('f-warn','5');fields.turn(to.key);
		assert.equal(fields.type('f-warn','50'),saved,to.key);
	}
});
test('limits on a calculated reading are typed in the GB its face shows',()=>{
	const id=(letter:string)=>`calc:${letter.repeat(21)}A`,row=(letter:string,inputs:string[])=>({id:id(letter),op:'sum',inputs,unit:'B',sensorType:8});
	const calculated=[row('M',[USED.key,'mac:v1:system:swap-used']),row('N',[id('M'),'mac:v1:system:memory-free']),row('X',[USED.key,DISK.key]),row('Y',[id('X'),id('M')]),{id:id('Z')},null];
	setMemoryCalculations(parseCalculatedReadings(calculated).definitions);
	try{for(const letter of ['M','N','X','Y','Z'])assert.equal(model.isMacMemory(id(letter),calculated),isMacMemory({key:id(letter)}),letter);}finally{setMemoryCalculations([]);}
	assert.deepEqual(['M','N','X','Y'].map(letter=>model.isMacMemory(id(letter),calculated)),[true,true,false,false]);
	assert.equal(model.isMacMemory(id('M'),undefined),false);assert.equal(model.isMacMemory(id('M'),'junk'),false);
	const list=['M','X'].map(letter=>({key:id(letter),unit:'B',value:42*GIB})),fields=limitFieldsOf([...list,CPU],{readingKey:id('M'),alertUnit:'B'},[id('M'),CPU.key],{calculatedReadings:calculated});
	assert.deepEqual(fields.view('B',id('M'),undefined),{unit:'GB',factor:GIB,base:'B'});
	assert.deepEqual(fields.view('B',id('M'),{[id('M')]:{unit:'MB'}}),{unit:'MB',factor:1024**2,base:'B'},'a unit set for it');
	assert.deepEqual(fields.view('B',CPU.key,undefined,[String(48*GIB)]).factor,GIB,'seen from a temperature');
	assert.deepEqual(fields.view('B',id('X'),undefined).factor,1e9);
	assert.deepEqual(fields.view('B','',undefined,[],{id:'g',readings:[list[0]!,USED]}).factor,GIB,'a strip group of memory');
	assert.deepEqual(fields.view('B','',undefined,[],{id:'h',readings:[...list,USED]}).factor,1e9);
	// Its saved limits read the same while the list has no readings yet.
	assert.equal(limitFieldsOf([],{},[],{calculatedReadings:calculated}).view('B',id('M'),undefined,[String(48*GIB)]).factor,GIB);
});
test('the Unit list says how KB to TB count for the reading',()=>{
	const text=stagedPanels['pi-common.js']!,from=text.indexOf('\t\tconst STEPS_1000 ='),to=text.indexOf('\t\tfunction writeFormat(');
	const options=new Function(`${text.slice(from,to)}\nreturn unitOptions;`)() as (units:readonly string[],memory:boolean)=>({group:string;options:string[][]}|string[])[];
	const groups=(memory:boolean)=>options(FIXED_DATA_UNITS,memory).flatMap(entry=>Array.isArray(entry)?[]:[[entry.group,...entry.options.map(([unit])=>unit)]]);
	const binary=['Steps of 1024','KiB','MiB','GiB','TiB'];
	assert.deepEqual(groups(false),[['Steps of 1000','KB','MB','GB','TB'],binary]);
	assert.deepEqual(groups(true),[['Steps of 1024, as in macOS','KB','MB','GB','TB'],binary]);
	assert.match(text,/unitOptions\(offeredUnits, isMemory\(row\.key\)\)/);
});
test('a pane\'s typed scale is sized by the readings it draws',()=>{
	const text=stagedPanels['pi-strip.js']!,from=text.indexOf('\tfunction scaleView(p, view) {'),to=text.indexOf('\tconst viewText =',from),asked:string[][]=[];
	const scaleView=new Function('model','readingOf','viewFor','hw',`${text.slice(from,to)}\nreturn scaleView;`)(models.hwStripModel,()=>({unit:'B'}),(_unit:string,_key:string,_stored:unknown,group:{readings:{key:string}[]})=>{asked.push(group.readings.map(reading=>reading.key));return {unit:'GB',factor:1e9};},{}) as (p:object,view:string)=>View;
	const pane=(style:string)=>({style,scale:{},series:[USED,DISK].map(({key})=>({key}))});
	scaleView(pane('heat'),'B');scaleView(pane('meters'),'B');
	assert.deepEqual(asked,[[USED.key],[USED.key,DISK.key]],'Heat draws the first of its stored readings');
});
test('a typed limit is saved in the reading\'s own unit and shows again as typed',()=>{
	const gb=model.limitView('B',8.56e11),mbps=model.limitView('B/s',1.25e7);
	assert.equal(model.limitStored('50',gb),'50000000000');assert.equal(model.limitShown('50000000000',gb),'50');assert.equal(model.limitShown('50e9',gb),'50','a limit saved by 1.0.2');
	assert.equal(model.limitStored('50',mbps),'6250000');
	for(const view of [gb,mbps,model.limitView('B',8.56e11,true),model.limitView('B/s',1e9,true)])for(const text of ['50','0.1','1.5','99.9','123.456'])assert.equal(model.limitShown(model.limitStored(text,view),view),text,`${text} ${view.unit}`);
	assert.equal(model.limitStored('70,5',gb),'70500000000');
	for(const text of ['','  ','abc','5 0'])assert.equal(model.limitStored(text,gb),text,'text that is not a number is kept as typed');
	const celsius=model.limitView('°C',60);for(const text of ['85,5',' 80 ','1e2'])assert.equal(model.limitStored(text,celsius),text,'every other unit is untouched');
});
test('the folded Alerts line names limits in the unit their fields are typed in',()=>{
	const typedIn=(view:View):ViewFor=>()=>view,gb=model.limitView('B',8.56e11),mbps=model.limitView('B/s',1.25e7),celsius=model.limitView('°C',60);
	const preview=(unit:string|null,warn:number|null,crit:number|null,more:object={})=>({effective:{dataUnits:'decimal',alert:{level:'normal',warn,crit,below:true,unit,applies:true,scopeUnit:null,...more}}});
	assert.equal(model.alertsSummary('key',{},preview('B',50e9,20e9),typedIn(gb)),'Warn ≤ 50 GB · critical ≤ 20 GB');
	assert.equal(model.alertsSummary('key',{},preview('B',50*1024**3,null),typedIn(model.limitView('B',8.56e11,true))),'Warn ≤ 50 GiB');
	// Never another step than the field's: above it, below it, and with the reading's own fixed unit.
	assert.equal(model.alertsSummary('key',{},preview('B',1.5e12,999999999),typedIn(gb)),'Warn ≤ 1500 GB · critical ≤ 1 GB');
	assert.equal(model.alertsSummary('key',{},preview('B',5e8,null),typedIn(gb)),'Warn ≤ 0.5 GB');
	assert.equal(model.alertsSummary('key',{},preview('B/s',62500,null),typedIn(mbps)),'Warn ≤ 0.5 Mbps');
	assert.equal(model.alertsSummary('key',{},preview('B',50e9,null),typedIn(model.limitView('B',8.56e11,false,'GiB'))),'Warn ≤ 46.566 GiB');
	assert.equal(model.alertsSummary('key',{},preview('B',50,0),typedIn(gb)),'Warn ≤ 50 B · critical ≤ 0 GB','a mistaken 50 never reads as 0');
	assert.equal(model.alertsSummary('key',{},preview('°C',85,null),typedIn(celsius)),'Warn ≤ 85 °C');
	const asked:unknown[]=[];model.alertsSummary('key',{readingKey:'k',warnValue:'5',critValue:'6'},preview('B',5,6),(...args)=>{asked.push(args);return gb;});
	assert.deepEqual(asked,[['B','k',['5','6']]]);
	// No preview yet, and a preview with no reading: the fields' unit all the same.
	assert.equal(model.alertsSummary('key',{warnValue:'50000000000',alertBelow:true},null,typedIn(gb)),'Warn ≤ 50 GB');
	assert.equal(model.alertsSummary('key',{},preview(null,50e9,null),typedIn(gb)),'Warn ≤ 50 GB');
	assert.equal(model.alertsSummary('dial',{},preview('B',50e9,null,{applies:false,scopeUnit:'B'}),typedIn(gb)),'Warn ≤ 50 GB · memory and disk readings only');
	assert.equal(model.alertsSummary('dial',{},preview('B/s',1.25e7,null,{applies:false,scopeUnit:'B/s'}),typedIn(mbps)),'Warn ≤ 100 Mbps · network and storage rates only');
	assert.equal(model.alertsSummary('dial',{},preview('°C',85,null,{applies:false,scopeUnit:'°C'}),typedIn(celsius)),'Warn ≤ 85 °C · °C readings only');
	const own={effective:{...preview('B',null,null).effective,readingAlert:{ruleKey:'k',level:'normal',snoozed:null}}};
	assert.equal(model.alertsSummary('dial',{alertRules:{k:{warn:'50000000000',crit:'500000000',below:true,unit:'B'}}},own,typedIn(gb)),'This reading: warn ≤ 50 GB · critical ≤ 0.5 GB');
	assert.equal(model.alertsSummary('dial',{alertRules:{k:{warn:'85,5',unit:'°C'}}},own,typedIn(celsius)),'This reading: warn ≥ 85,5 °C');
	assert.match(model.keyAlertTimingSummary({alertHysteresis:'500000000'},preview('B',50e9,null),typedIn(gb)),/clears 0\.5 GB back/);
	assert.match(model.keyAlertTimingSummary({alertHysteresis:'3'},preview('°C',80,null),typedIn(celsius)),/clears 3 back/);
});
test('a saved Mac key says the unit its reading comes in, and limits without an answer use it',async()=>{
	for(const group of await macSensorList())for(const reading of group.readings)assert.equal(model.savedUnitOf(reading.key),reading.unit,reading.key);
	for(const key of ['calc:1','f0000300:0:1000000','mac:v1:system:new-thing',undefined,''])assert.equal(model.savedUnitOf(key),null,String(key));
	const both=(unit:string)=>({stored:unit,edited:unit});
	assert.deepEqual(model.savedLimitUnits('key',{},'B'),both('B'));
	assert.deepEqual(model.savedLimitUnits('key',{fahrenheit:true},'°C'),both('°F'));
	const stamped={fahrenheit:true,warnValue:'80',alertDisplayUnit:'°C',alertDisplayUnitFor:{warn:'80'}};
	assert.deepEqual(model.savedLimitUnits('key',stamped,'°C'),both('°C'),'numbers stamped in °C stay in it');
	assert.deepEqual(model.savedLimitUnits('dial',stamped,'°C',true),both('°F'),'a bar end has no stamp');
	assert.deepEqual(model.savedLimitUnits('dial',{alertUnit:'B'},'RPM'),{stored:'B',edited:'RPM'});
	assert.deepEqual(model.savedLimitUnits('key',{alertUnit:'B'},'RPM'),both('RPM'),'a key has no scope');
	assert.equal(model.savedLimitUnits('dial',{alertUnit:'B'},null),null);
});
test('a strip Group\'s limits are sized by the readings its rule takes',async()=>{
	const groups=await macSensorList(),values=(name:string,unit:string)=>groups.filter(group=>group.name===name).flatMap(group=>group.readings.filter(reading=>reading.unit===unit).map(reading=>reading.value));
	const memory=groups.find(group=>group.name==='Memory')!.readings[0]!.key;
	assert.ok(values('Memory','B').length>1&&values('Storage','B').length>0);
	assert.deepEqual(strip.ruleReadings({from:'folder',keys:[]},memory,groups,'B').map(r=>r.value),values('Memory','B'));
	assert.deepEqual(strip.ruleReadings({from:'filter',filter:'*disk*',keys:[]},memory,groups,'B').map(r=>r.value),values('Storage','B'));
	assert.deepEqual(strip.ruleReadings({from:'list',keys:[memory]},'',groups,'B').length,1);
	assert.deepEqual(strip.ruleReadings({from:'unit',unit:'B',keys:[]},'',groups,'B').length,values('Memory','B').length+values('Storage','B').length);
	assert.deepEqual(strip.ruleReadings({from:'folder',keys:[]},memory,null,'B'),[]);
});

test('the key a Mac prints as delete removes, and its shortcuts do not',()=>{
	const press=(key:string,held:object={})=>model.isDeleteKey({key,metaKey:false,altKey:false,ctrlKey:false,...held});
	assert.equal(press('Backspace'),true);assert.equal(press('Delete'),true);
	for(const held of [{metaKey:true},{altKey:true},{ctrlKey:true}])assert.equal(press('Backspace',held),false);
	for(const key of ['F2','Home','Enter','d'])assert.equal(press(key),false);
});

test('a saved reading the list does not have is named by what it measured',async()=>{
	const groups=await macSensorList();
	const native=(key:string,kind:string):NativeRow=>({key,label:'',group:'',kind,unit:'',value:0,valid:true,continuousMs:0,wallSeconds:0,error:0,systemCode:0});
	const smc=(key:string,kind:string,mac:string)=>measurementKey('smc',native(key,kind),mac)!;
	assert.equal(model.savedMacName(computedKey(native('cpu-average','temperature'),'Mac16,1')!,groups),'CPU average (Mac16,1)');
	assert.equal(model.savedMacName(smc('F0Ac','fan','Mac16,1'),groups),'Fan speed F0Ac (Mac16,1)');
	assert.equal(model.savedMacName(smc('Tp04','temperature','Mac17,9'),groups),'Temperature Tp04','this Mac is not named');
	assert.equal(model.savedMacName(smc('Tp04','temperature','Mac16,1'),null),'Temperature Tp04','no list yet, so no claim about the Mac');
	assert.equal(model.otherMacOf(smc('Tp04','temperature','Mac16,1'),groups),'Mac16,1');
	assert.equal(model.otherMacOf(smc('Tp04','temperature','Mac17,9'),groups),null);
	assert.equal(model.otherMacOf(smc('Tp04','temperature','Mac16,1'),[]),null);
	assert.equal(model.otherMacOf('mac:v1:system:swap-used',groups),null);
	for(const key of ['f0000300:0:1000000','calc:1','mac:v1:smc:%E0%A4%A:54703034:temp.v1x','mac:v1:computed:Mac16%2C1:new-thing:temp.v1',''])assert.equal(model.savedMacName(key,groups),null,key);
	// Every name the provider and the native reader give a system, health or computed reading is the one shown for it.
	for(const group of groups)for(const reading of group.readings)if(!reading.key.startsWith('mac:v1:smc:'))assert.equal(model.savedMacName(reading.key,groups),reading.label,reading.key);
	for(const {key,label} of nativeNamed)assert.equal(model.savedMacName(`mac:v1:${/^(battery|ssd)/.test(key)?'health':'system'}:${key}`,groups),label);
});
test('the strip names a saved reading as the panel does',async()=>{
	const listed=(await macSensorList()).flatMap(group=>group.readings.map(reading=>reading.key));
	const saved=[...Object.keys(SAVED_NAMES).map(id=>id.startsWith('computed:')?`mac:v1:computed:Mac16%2C1:${id.slice(9)}:temp.v1`:`mac:v1:${id}`),...listed,'mac:v1:system:cpu-core-64','mac:v1:system:cpu-core-0','mac:v1:system:new-thing','mac:v1:computed:Mac16%2C1:new-thing:temp.v1','mac:v1:smc:Mac16%2C1:54703034:percent.v1','f0000300:0:1000000','calc:1',''];
	for(const key of saved)assert.equal(savedReadingName(key)??null,model.savedMacName(key,null),key);
	// Both ways: a name only the panel knows would leave the deck drawing the key.
	const table=/const SAVED_NAMES = \{([\s\S]*?)\};/.exec(stagedPanels['pi-model.js']!)![1]!;
	assert.deepEqual(Object.fromEntries([...table.matchAll(/"([^"]+)": "([^"]+)"/g)].map(([,id,name])=>[id,name])),SAVED_NAMES);
});
