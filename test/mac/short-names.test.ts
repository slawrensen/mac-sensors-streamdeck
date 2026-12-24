// Readings that share words stay apart where a face shortens their names: two cores never read alike.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {nameRungs} from '../../src/strip/readout';
import {catalog} from './sensor-list';
import {drawStrip,rowsOf} from './strip-rig';

const numbered=(name:string,count:number,after=''):string[]=>Array.from({length:count},(_,at)=>`${name} ${at+1}${after}`);
const CORE_USAGE=numbered('Core',18,' usage');
const TILES={style:'group',group:{from:'filter',filter:'*',keys:[],view:'tiles'}};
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
	assert.deepEqual(nameRungs('Time to empty',times),['Time to empty','to empty','Time'],'the end tells the two times apart');
	assert.deepEqual(nameRungs('Time to empty',['Time to empty','CPU usage']),['Time to empty','Time']);
	assert.deepEqual(nameRungs('DC in current',['DC in current','CPU usage']),['DC in current','DC']);
	assert.deepEqual(nameRungs('Hottest core',['Hottest core','Hottest sensor','CPU usage']),['Hottest core','core','Hottest']);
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
test('meters name two cores and two computed readings apart',()=>{
	const labels=['Super core 1','Perf core 1','Hottest core','Busiest core'];
	for(const meterLook of ['full','liquid'])assert.deepEqual(namesIn(drawStrip(rowsOf(labels,'°C'),{style:'meters',meterLook,series:labels.map(label=>({key:`k:${label}`}))},4).words),['Busiest','Hottest','Perf core 1','Super 1'],meterLook);
});
