// Readings that share words stay apart where a face shortens their names: two cores never read alike.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {withShorterNames} from '../../src/detail/detail-faces';
import {nameRungs} from '../../src/strip/readout';
import {catalog} from './sensor-list';
import {drawStrip,rowsOf,snapshotOf,type Row} from '../../scripts/lib/strip-rig';

const numbered=(name:string,count:number,after=''):string[]=>Array.from({length:count},(_,at)=>`${name} ${at+1}${after}`);
const CORE_USAGE=numbered('Core',18,' usage');
const TILES={style:'group',group:{from:'filter',filter:'*',keys:[],view:'tiles'}};
const row=(label:string,unit:string,value:number):Row=>({key:`k:${label}`,label,unit,value});
/** The names among a strip's words, without its values, unit, window and state. */
const namesIn=(words:readonly string[]):string[]=>words.filter(word=>!/^[\d.]+$/.test(word)&&!['°C','%','LIVE','5 min','0 to 60'].includes(word)).sort();

test('no numbered reading of any Mac shares a shortened name with another one in the same pane',()=>{
	for(const scope of new Set(catalog.map(row=>row.scope))) {
		if(scope==='common'||scope==='apple')continue;
		const rows=catalog.filter(row=>['common','apple',scope].includes(row.scope));
		const names=[...new Set([...rows.map(row=>row.label),'CPU average','Hottest core','Hottest sensor','CPU usage','Busiest core',...CORE_USAGE])];
		const rungs=new Map(names.map(name=>[name,nameRungs(name,names)]));
		for(const name of names.filter(item=>/ \d+(?: usage)?$/.test(item)))for(const rung of rungs.get(name)!) {
			const alike=names.filter(other=>rungs.get(other)!.includes(rung));
			assert.deepEqual(alike,[name],`${scope}: "${rung}"`);
		}
	}
});
test('a shortened name keeps the word and number that tell it apart',()=>{
	const mixed=['Super core 1','Perf core 1','Perf core 12','Hottest core','Busiest core'];
	assert.deepEqual(mixed.map(name=>nameRungs(name,mixed)),[['Super core 1','Super 1','S1'],['Perf core 1','Perf 1','P1'],['Perf core 12','Perf 12','P12'],['Hottest core','Hottest'],['Busiest core','Busiest']]);
	const m6=['Perf core 1','Perf zone 1','Super core 1','Eff zone 1'];
	assert.deepEqual(m6.map(name=>nameRungs(name,[...m6,'CPU average'])),[['Perf core 1','P core 1','PC1'],['Perf zone 1','P zone 1','PZ1'],['Super core 1','Super 1','S1'],['Eff zone 1','Eff 1','E1']]);
	const times=['Time to empty','Time to full','CPU usage'];
	assert.deepEqual(nameRungs('Time to empty',times),['Time to empty','To empty','Time'],'the end tells the two times apart');
	assert.deepEqual(nameRungs('Time to empty',['Time to empty','CPU usage']),['Time to empty','Time']);
	assert.deepEqual(nameRungs('DC in current',['DC in current','CPU usage']),['DC in current','DC']);
	assert.deepEqual(nameRungs('Hottest core',['Hottest core','Hottest sensor','CPU usage']),['Hottest core','Core','Hottest']);
});
test('a strip never shortens a name to the word another reading there starts with',()=>{
	const temps=['Super core 1','Perf core 10','Hottest core','Battery hottest'];
	assert.deepEqual(nameRungs('Battery hottest',temps),['Battery hottest','Battery']);
	assert.deepEqual(namesIn(drawStrip(rowsOf(temps,'°C'),{style:'meters',series:temps.map(label=>({key:`k:${label}`}))},4).words).filter(word=>/ottest|Battery/.test(word)),['Battery','Hottest core']);
	const TEMPS=['CPU average','Hottest core','Hottest sensor','Battery hottest','Battery','Battery 2','Airflow left','Airflow right'];
	assert.deepEqual(nameRungs('Battery hottest',TEMPS),['Battery hottest','B hottest'],'neither Hottest nor Battery, which are other readings');
	assert.deepEqual(nameRungs('Battery hottest',['Battery hottest','Battery 2','CPU average']),['Battery hottest','Hottest']);
	const four=['Hottest core','Battery hottest','Battery','Battery 2'];
	for(const meterLook of ['full','liquid'])assert.deepEqual(namesIn(drawStrip(rowsOf(four,'°C'),{style:'meters',meterLook,series:four.map(label=>({key:`k:${label}`}))},4).words),['B hottest','Battery','Battery 2','Hottest'],meterLook);
	assert.deepEqual(namesIn(drawStrip(rowsOf(TEMPS,'°C'),TILES,4).words),['B hottest','B2','Battery','CPU Avg','Core','Left','Right','Sensor']);
	const battery=[row('Battery charge','%',80),row('Time to empty','min',300),row('Time to full','min',60),row('Battery cycles','cycles',94)];
	const words=drawStrip(battery,{style:'meters',meterLook:'full',series:battery.map(({key})=>({key}))},4).words;
	for(const name of ['Charge','To empty','Time to full','Cycles'])assert.ok(words.includes(name),`${name}: ${words.join('|')}`);
});
test('the Memory folder as Tiles on a + names every tile apart',()=>{
	const memory=['RAM total','RAM used','RAM free','RAM active','RAM inactive','RAM wired','RAM compr.','Swap used'];
	for(const values of [[64,40.3,1.2,22.4,21.9,6.6,11.3,2.5],[8,6.1,0.12,2.4,2.3,1.2,1.9,1.5]]) {
		const rows=memory.map((label,at)=>row(label,'B',values[at]!*1e9)),names=drawStrip(rows,{style:'group',series:[{key:rows[1]!.key}],group:{from:'folder',keys:[],view:'tiles'}},4).words.filter(word=>/^[A-Z][a-z]/.test(word));
		assert.deepEqual(names,['Total','Used','Free','Active','Inactive','Wired','Compr.','Swap']);
	}
});
test('tiles keep one form of the names, and only two that would read alike take their own',()=>{
	const temps=['CPU average','Hottest core','Hottest sensor','Battery hottest','Battery','Battery 2','Battery gauge','Airflow left','Airflow right','Airflow top','Trackpad','Pad actuator'];
	const tiles=(labels:readonly string[]):string[]=>namesIn(drawStrip(rowsOf(labels,'°C'),TILES,4).words);
	assert.deepEqual(tiles(temps),['Actuator','B hottest','B2','Battery','CPU Avg','Core','Gauge','Left','Right','Sensor','Top','Trackpad']);
	// An airflow and a port are both "Left": the port alone is named in full, where the airflow's tile has no room to be.
	const ports=tiles([...temps.slice(0,11),'Ports left']);
	assert.deepEqual(ports.filter(name=>/eft/.test(name)),['Left','Ports left']);
	for(const name of ['Core','Sensor','Gauge','Right','Top'])assert.ok(ports.includes(name),`${name}: ${ports.join('|')}`);
});
for(const dials of [4,6] as const) {
	test(`tiles on ${dials} dials name every core once`,()=>{
		for(const [labels,unit] of [
			[[...numbered('Super core',6),...numbered('Perf core',12)],'°C'],
			[[...numbered('Super core',2),...numbered('Super zone',2),...numbered('Perf core',4),...numbered('Perf zone',4),...numbered('Eff zone',3)],'°C'],
			[['CPU usage','Busiest core',...CORE_USAGE],'%']
		] as [string[],string][]) {
			const names=namesIn(drawStrip(rowsOf(labels,unit),TILES,dials).words);
			assert.equal(names.length,labels.length,JSON.stringify(names));
			assert.equal(new Set(names).size,labels.length,JSON.stringify(names));
		}
	});
}
for(const style of ['trend','meters','compare']) {
	test(`a ${style} strip names a reading this Mac has not listed since the plugin started`,()=>{
		const absent=['mac:v1:system:memory-pressure','mac:v1:health:battery-time-to-empty:minutes.v1'];
		const strip=drawStrip([row('CPU usage','%',50)],{style,series:absent.map(key=>({key}))},4);
		assert.ok(strip.words.some(word=>word.startsWith('RAM pressure')),JSON.stringify(strip.words));
		assert.ok(strip.words.some(word=>word.startsWith('Time to empty')),JSON.stringify(strip.words));
		assert.ok(strip.words.every(word=>!word.includes('mac:')&&!word.includes('v1')),JSON.stringify(strip.words));
		assert.deepEqual(strip.autoNames,['RAM pressure +1']);
	});
}
test('meters name two cores and two computed readings apart',()=>{
	const labels=['Super core 1','Perf core 1','Hottest core','Busiest core'];
	for(const meterLook of ['full','liquid'])assert.deepEqual(namesIn(drawStrip(rowsOf(labels,'°C'),{style:'meters',meterLook,series:labels.map(label=>({key:`k:${label}`}))},4).words),['Busiest','Hottest','Perf core 1','Super 1'],meterLook);
});

const SLOTS=['readingKey','secondaryReadingKey','quadReadingKey3','quadReadingKey4'];
/** A key showing `rows` in one layout. */
const keyFace=(keyLayout:string,rows:readonly Row[],settings:object={}):string=>compose({...Object.fromEntries(rows.map((row,at)=>[SLOTS[at],row.key])),keyLayout,...settings} as ReadingSettings,{state:'ok',source:'mac',snapshot:snapshotOf(rows)});
/** The three labels of a three-row key, top to bottom. */
const rowLabels=(rows:readonly Row[],settings:object={}):string[]=>[...keyFace('triple',rows,settings).matchAll(/text-anchor="start"[^>]*>([^<]*)</g)].map(match=>match[1]!);
test('a three-row key drops a word from a name before it drops the number',()=>{
	for(const values of [[12.3,45.6,7.89],[100,100,100]])assert.deepEqual(rowLabels([10,11,12].map((core,at)=>row(`Core ${core} usage`,'%',values[at]!))),['Core 10','Core 11','Core 12']);
	assert.deepEqual(rowLabels([10,11,12].map(core=>row(`Perf core ${core}`,'°C',70.2))),['Perf 10','Perf 11','Perf 12'],'never a bare 10');
	const m6=rowLabels([row('Perf core 1','°C',70.2),row('Perf zone 1','°C',71.5),row('Super core 1','°C',72.4)]);
	assert.equal(new Set(m6).size,3,JSON.stringify(m6));assert.ok(m6.every(label=>!label.includes('…')&&label!=='Perf 1'),JSON.stringify(m6));
	assert.deepEqual(rowLabels([row('Fan 1 target','RPM',1820),row('Fan 2 target','RPM',1840),row('CPU usage','%',58)]),['Fan 1','Fan 2','CPU usage']);
	assert.deepEqual(rowLabels([row('Time to empty','min',312),row('Time to full','min',120),row('Battery charge','%',100)]),['To empty','To full','Battery']);
});
test('a three-row key of one family names each row by what it measures',()=>{
	for(const family of ['DC in','Battery'])assert.deepEqual(rowLabels([row(`${family} voltage`,'V',43),row(`${family} current`,'A',44),row(`${family} power`,'W',46)]),['Voltage','Current','Power'],family);
});
test('a three-row key never gives two readings one shortened name',()=>{
	const widest:Record<string,[string,number]>={temperature:['°C',70.2],fan:['RPM',1820],power:['W',12.4],current:['A',1.25],voltage:['V',12.1]};
	const known=new Map(catalog.filter(item=>!/ [3-9]\b/.test(item.label)).map(item=>[item.label,row(item.label,...widest[item.type]!)]));
	for(const name of ['CPU average','Hottest core','Battery hottest','Hottest sensor'])known.set(name,row(name,'°C',70.2));
	for(const name of ['CPU usage','Busiest core','GPU usage','RAM usage','Battery health','Battery charge',...CORE_USAGE])known.set(name,row(name,'%',45.6));
	const rows=[...known.values()];
	for(const [at,one] of rows.entries())for(const two of rows.slice(at+1)) {
		const [first,second]=rowLabels([one,two,row('SSD','°C',41.5)]);
		assert.notEqual(first,second,`${one.label} and ${two.label}`);
	}
	assert.deepEqual(rowLabels([row('CPU proximity','°C',70.2),row('GPU proximity','°C',64.1),row('SSD','°C',41.5)]),['CPU','GPU','SSD']);
	assert.deepEqual(rowLabels([row('Battery','V',12.1),row('Battery power','W',12.4),row('SSD','°C',41.5)]),['Battery','Battery…','SSD'],'one keeps the word, the other is cut');
	const three=rowLabels([row('Battery power','W',12.4),row('Hottest core','°C',92.4),row('Battery hottest','°C',34.1)]);
	assert.equal(new Set(three).size,3,JSON.stringify(three));
	assert.notEqual(rowLabels([row('CPU proximity','°C',70.2),row('SSD','°C',41.5),row('Fan 1','RPM',1820)],{secondaryLabel:'CPU'})[0],'CPU','nor the words of a typed label');
});
test('a three-row key keeps the word that says what a reading is',()=>{
	const bytes=(label:string,id:string,value:number):Row=>({key:`mac:v1:system:${id}`,label,unit:'B',value});
	const used=bytes('RAM used','memory-used',12.4e9),swap=bytes('Swap used','swap-used',2.1e9);
	assert.deepEqual(rowLabels([used,swap,bytes('Disk available','disk-root-available',412e9)]),['RAM used','Swap','Disk']);
	assert.deepEqual(rowLabels([row('Airflow left','°C',41.2),row('System total','W',112.4),row('Battery current','A',1.25)]),['Airflow','System total','Battery']);
	// Without it only where the whole key is one family, or where a cut would leave the family's words alone.
	assert.deepEqual(rowLabels([bytes('RAM active','memory-active',12.4e9),bytes('RAM wired','memory-wired',2.1e9),bytes('RAM compr.','memory-compressed',4.12e9)]),['Active','Wired','Compr.']);
	const mixed=rowLabels([row('CPU usage','%',58),row('GPU proximity','°C',64.1),row('GPU high side','A',0.82)]);
	assert.ok(mixed[1]!.startsWith('GPU ')&&mixed[2]!.startsWith('GPU '),JSON.stringify(mixed));
	assert.deepEqual(rowLabels([row('Fan 1 target','RPM',1820),row('Fan 1 min','RPM',1200),row('Fan 1 max','RPM',5800)]),['Target','Min','Max']);
	assert.deepEqual(rowLabels([row('Fan 1 min','RPM',1200),row('Fan 2 min','RPM',1200),row('CPU usage','%',58)]),['Fan 1','Fan 2','CPU usage']);
	assert.ok(rowLabels([row('Fan 1 min','RPM',1200),row('Fan 1 max','RPM',5800),row('Fan 2','RPM',1820)]).every(label=>!/^\d/.test(label)),'never 1 min, which reads as a time');
});
/** The four labels of a labeled four-reading key. */
const cellLabels=(rows:readonly Row[],settings:object={}):string[]=>[...keyFace('quad',rows,{quadLabels:true,...settings}).matchAll(/y="(?:22|94)" text-anchor="middle"[^>]*>([^<]*)</g)].map(match=>match[1]!);
test('small labels on a four-reading key keep the number of a numbered reading',()=>{
	const temps=(...names:string[]):Row[]=>names.map(name=>row(name,'°C',50));
	const usage=(...cores:number[]):Row[]=>cores.map(core=>row(`Core ${core} usage`,'%',50));
	assert.deepEqual(cellLabels(usage(1,2,10,18)),['C1','C2','C10','C18']);
	assert.deepEqual(cellLabels(temps('Perf core 1','Perf core 12','Super core 6','GPU 2')),['P1','P12','S6','GPU2']);
	assert.deepEqual(cellLabels(temps('Hottest core','CPU average','SSD','RAM 1')),['HOTT','CPU','SSD','RAM1']);
	// One label never stands for two readings, and none of them is left without its number for a pair that shares it.
	assert.deepEqual(cellLabels([...usage(12),...temps('CPU sensor 12','GPU 1','SSD')]),['CORE','CPU','GPU1','SSD'],'C12 is neither');
	assert.deepEqual(cellLabels(temps('Perf core 1','Perf zone 1','Super core 1','Super zone 1')),['PC1','PZ1','SC1','SZ1']);
	assert.deepEqual(cellLabels([...usage(12,11),...temps('CPU sensor 12','CPU sensor 11')]),['C12','C11','CS12','CS11']);
	assert.deepEqual(cellLabels([...usage(12),row('CPU usage','%',50),...temps('CPU sensor 12','SSD')]),['CORE','CPU','CS12','SSD']);
	assert.deepEqual(cellLabels([row('Fan 1','RPM',1820),row('Fan 1 target','RPM',1820),row('Fan 2','RPM',1820),row('Fan 2 target','RPM',1820)]),['FAN','FAN','FAN','FAN'],'as before, not one F1 for two');
	// A typed label is drawn as typed, and a reading that would repeat it steps aside.
	assert.deepEqual(cellLabels(usage(1,2,3,4),{label:'mine',secondaryLabel:'C3'}),['MINE','C3','CORE','C4']);
	assert.deepEqual(cellLabels([{...usage(1)[0]!,key:'calc:AAAAAAAAAAAAAAAAAAAAAA',label:'Best 2 cores'},...usage(2,3,4)]),['BEST','C2','C3','C4'],'a calculated reading is named by the person');
	assert.deepEqual(cellLabels([usage(1)[0]!,usage(1)[0]!,...usage(2,3)]),['C1','C1','C2','C3'],'one reading in two cells keeps its label in both');
});
test('a label the person typed keeps every word it has room for and is only ever cut',()=>{
	const rows=[10,11,12].map(core=>row(`Core ${core} usage`,'%',45.6));
	assert.deepEqual(rowLabels(rows,{label:'Core 10 usage'}).map(label=>label.endsWith('…')),[true,false,false],'typed as the reading is named');
	const own=withShorterNames(rows.map(item=>({label:item.label,valueText:'',unitText:''})),snapshotOf(rows).readings,['  ','Mine',undefined]);
	assert.deepEqual(own.map(item=>item?.shorter?.[0]),['Core 10',undefined,'Core 12']);
	const calculated={...rows[0]!,key:'calc:AAAAAAAAAAAAAAAAAAAAAA',label:'My core 10 usage'};
	assert.match(rowLabels([calculated,rows[1]!,rows[2]!])[0]!,/^My c.*…$/,'the name of a calculated reading is typed too');
});
