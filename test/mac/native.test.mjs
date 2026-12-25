import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { test } from 'node:test';
const require=createRequire(import.meta.url),arch=process.arch==='x64'?'x86_64':'arm64';
const nativePath=path.resolve(`build/native/test/hwmac-${arch}.node`);
const native=require(nativePath),production=require(path.resolve(`build/native/production/hwmac-${arch}.node`));
const reset=()=>native.configure({public:{delayMs:0,fault:0,value:68719476736},smc:{delayMs:0,fault:0,value:30},health:{delayMs:0,fault:0,value:82}});
test('production surface has only read capabilities; fake and wrong-protocol artifacts identify themselves',()=>{
	assert.deepEqual(Object.getOwnPropertyNames(production).sort(),['getBuildInfo','now','open']);assert.equal(production.getBuildInfo().testHooks,false);assert.equal(native.getBuildInfo().testHooks,true);
	assert.equal(require(path.resolve(`build/native/wrong-protocol/hwmac-${arch}.node`)).getBuildInfo().protocol,999);
	assert.equal(production.getBuildInfo().arch,process.arch);assert.ok(production.now()>0);
});
test('all command bytes except the three reads are rejected before transport',()=>{
	for(let command=0;command<=255;command++) {
		const result=native.testCommand(command),allowed=[5,8,9].includes(command);
		assert.equal(result.transportCalls,allowed?1:0,`command ${command}`);assert.equal(result.error===0,allowed);
	}
});
test('transport status, exact returned length and firmware errors are independent',()=>{
	assert.deepEqual(native.testTransport(80,0,0),{error:0,systemCode:0,firmwareCode:0});
	assert.equal(native.testTransport(79,0,0).error,4);assert.equal(native.testTransport(81,0,0).error,4);
	assert.deepEqual(native.testTransport(80,5,0),{error:3,systemCode:5,firmwareCode:0});
	assert.deepEqual(native.testTransport(80,0,132),{error:5,systemCode:0,firmwareCode:132});
});
test('typed decoders preserve zero, signed and fractional values, and refuse bad sizes/nonfinite values',()=>{
	assert.equal(native.testDecode('sp78',Buffer.from([0xf6,0x80])),-9.5);assert.equal(native.testDecode('fpe2',Buffer.from([0x0b,0xba])),750.5);
	for(const value of [0,-12.25,53.5,NaN,Infinity,-Infinity]){const bytes=Buffer.alloc(4);bytes.writeFloatLE(value);assert.equal(native.testDecode('flt ',bytes),Number.isFinite(value)?value:null);}
	assert.equal(native.testDecode('ui8 ',Buffer.from([0])),0);assert.equal(native.testDecode('ui16',Buffer.from([1,0])),256);assert.equal(native.testDecode('ui32',Buffer.from([0,1,0,0])),65536);
	// ioft is unsigned 48.16 fixed point, little endian: the first bytes are TG0B as read on Mac17,9 beside an HID value of 36.2.
	assert.equal(native.testDecode('ioft',Buffer.from([0x33,0x33,0x24,0,0,0,0,0])),0x243333/65536);assert.equal(native.testDecode('ioft',Buffer.from([0,0x80,0x23,0,0,0,0,0])),35.5);assert.equal(native.testDecode('ioft',Buffer.alloc(8)),0);
	assert.equal(native.testDecode('ioft',Buffer.from([0,0,0,0,0,0,0,1])),2**40,'the top byte is the most significant');
	for(const type of ['flt ','sp78','fpe2','ui8 ','ui16','ui32','ioft','xxxx'])assert.equal(native.testDecode(type,Buffer.alloc(7)),null);
	assert.equal(native.testDecode('ioft',Buffer.alloc(4)),null);
});
test('the signed fixed point types Intel power keys use decode by their fraction bits, and no other sp or fp type does',()=>{
	// Values from the VirtualSMC key dumps (Docs/SMCDumps): PSTR sp96 on iMac18,1 beside a flt PDTR of 37.658 W, PCPT sp87 on Macmini8,1, PCPT spa5 on iMacPro1,1.
	assert.equal(native.testDecode('sp96',Buffer.from([0x09,0x6a])),37.65625);assert.equal(native.testDecode('sp87',Buffer.from([0x01,0x58])),2.6875);assert.equal(native.testDecode('spa5',Buffer.from([0x06,0x90])),52.5);
	// Every listed type: one in its unit, a negative value and zero. The two hex digits are the integer and fraction bit counts.
	for(const [type,bits] of [['sp1e',14],['sp3c',12],['sp4b',11],['sp5a',10],['sp69',9],['sp78',8],['sp87',7],['sp96',6],['spa5',5],['spb4',4],['spf0',0]]) {
		const one=Buffer.alloc(2);one.writeInt16BE(1<<bits);assert.equal(native.testDecode(type,one),1,type);
		assert.equal(native.testDecode(type,Buffer.from([0xff,0xff])),-1/2**bits,`${type} negative`);assert.equal(native.testDecode(type,Buffer.alloc(2)),0,`${type} zero`);
		for(const size of [1,3,4])assert.equal(native.testDecode(type,Buffer.alloc(size)),null,`${type} size ${size}`);
	}
	for(const type of ['sp2d','sp0f','spe1','fp88','fp79','fpa6','sp7 ','SP78'])assert.equal(native.testDecode(type,Buffer.from([0x10,0x00])),null,type);
});
const catalog=JSON.parse(fs.readFileSync('native/hwmac/catalog.json','utf8'));
const VARIANT_BITS={base:1,pro:2,max:4,ultra:8},VARIANT_SUFFIX={base:'',pro:' Pro',max:' Max',ultra:' Ultra'};
/** 55 common, 5 Apple silicon, 26 M5 Pro family (18 CPU and 8 GPU) and 24 measured-model rows. */
const MAC17_9_ROWS=110;
/** The core layout Mac17,9 was measured on: 6 super and 12 performance cores (hw.perflevel0 and hw.perflevel1 physicalcpu). */
const MEASURED_CORES=[6,12];
/** The rows catalog.json gives one Mac, by the same rule the native side applies. */
const rowsFor=(family,variant,model)=>catalog.rows.filter(row=>row.scope==='common'||row.scope==='apple'||(row.scope===family&&(!row.variants||row.variants.includes(variant)))||row.scope===model);
test('the measured Mac17,9 keeps its rows, also when a translated process reads another CPU name',()=>{
	for(const cpu of ['Apple M5 Pro','VirtualApple @ 2.50GHz processor','']) {
		const mine=native.testCatalog('Mac17,9','t6050',1,cpu,MEASURED_CORES);
		assert.deepEqual([mine.table,mine.variant,mine.measured,mine.rows.length],['m5',VARIANT_BITS.pro,true,MAC17_9_ROWS],cpu);
		assert.deepEqual(mine.rows.map(row=>row.key).sort(),rowsFor('m5','pro','Mac17,9').map(row=>row.key).sort(),cpu);
	}
	// TG Pro parity on Mac17,9: each key was matched to a TG Pro reading within rounding. They name places on this model, so they stay rows of that measured model only.
	const SIDE_SENSORS=['Tp00','Tp08','Tp0C','Tp0K','Tp0O','Tp0U','Tp0X','Tp0d','Tp0g','Tp0m','Tp0p','Tp0y'];
	const parity={...Object.fromEntries(SIDE_SENSORS.map((key,index)=>[key,[`Super zone ${index+1}`,'CPU','temperature']])),Tg08:['GPU region 1','GPU','temperature'],Tg12:['GPU region 2','GPU','temperature'],Tg29:['GPU region 3','GPU','temperature'],Tg3B:['GPU region 4','GPU','temperature'],TaTP:['Airflow top','System','temperature'],TCHP:['Charger','System','temperature'],TPSP:['Power supply','System','temperature'],TaLT:['Ports left','System','temperature'],TaRT:['Ports right','System','temperature'],Ts0P:['Trackpad','System','temperature'],Ts1P:['Pad actuator','System','temperature'],TG0B:['Battery gauge','Battery','temperature']};
	assert.deepEqual(catalog.rows.filter(row=>row.scope==='Mac17,9').map(row=>row.key).sort(),Object.keys(parity).sort());
	for(const [key,[label,group,type]] of Object.entries(parity))assert.deepEqual((({label,group,type})=>({label,group,type}))(catalog.rows.find(r=>r.key===key&&r.scope==='Mac17,9')??{}),{label,group,type},key);
	// Target, minimum and maximum speed mean the same on every Mac with fans, so each of the eight fans has them everywhere and they are only ever read.
	for(let fan=0;fan<8;fan++)for(const [suffix,word] of [['Tg','target'],['Mn','min'],['Mx','max']])assert.deepEqual((({label,group,type,scope})=>({label,group,type,scope}))(catalog.rows.find(r=>r.key===`F${fan}${suffix}`)??{}),{label:`Fan ${fan+1} ${word}`,group:'Fans',type:'fan',scope:'common'},`F${fan}${suffix}`);
	// The same model with another chip, or the same chip in another model, was not measured.
	for(const [model,chip] of [['Unknown','t6050'],['Mac17,9','unknown']])assert.equal(native.testCatalog(model,chip,1,'Apple M5 Pro',MEASURED_CORES).measured,false);
	assert.deepEqual(native.testCatalog('Unknown','t6050',1,'Apple M5 Pro').rows.map(row=>row.key).sort(),rowsFor('m5','pro',null).map(row=>row.key).sort());
});
test('every chip family and variant the catalog lists gets its own rows, each key once, from the exact CPU name',()=>{
	assert.deepEqual(Object.fromEntries(Object.keys(catalog.families).map(name=>[name,catalog.rows.filter(row=>row.scope===name).length])),{m1:26,m2:23,m3:63,m4:45,m5:59,m6:30,a18pro:8});
	assert.equal(catalog.rows.length,338);
	for(const [name,family] of Object.entries(catalog.families))for(const variant of family.variants) {
		const answer=native.testCatalog('Mac0,0','t0000',1,family.brand+VARIANT_SUFFIX[variant]),expected=rowsFor(name,variant,null);
		assert.deepEqual([answer.table,answer.variant,answer.measured],[name,VARIANT_BITS[variant],false],`${name} ${variant}`);
		assert.deepEqual(answer.rows.map(row=>[row.key,row.label,row.group,row.kind]),expected.map(row=>[row.key,row.label,row.group,row.type]),`${name} ${variant}`);
		assert.equal(new Set(answer.rows.map(row=>row.key)).size,answer.rows.length,`${name} ${variant}: one row per key`);
		assert.ok(answer.rows.some(row=>/^((Super|Perf|Eff) core|CPU sensor) 1$/.test(row.label)),`${name} ${variant}: per-core rows`);
		// The production read loop, against an SMC that has every key of this chip's table and no other: each row comes back with its label and value.
		const own=expected.filter(row=>row.scope===name),bytes=Buffer.alloc(4);bytes.writeFloatLE(50);
		const read=native.testSmc('Mac0,0','t0000',1,family.brand+VARIANT_SUFFIX[variant],own.map(row=>({key:row.key,type:'flt ',bytes})));
		assert.deepEqual([read.table,read.tableMeasured,read.cpu,read.rows.length],[name,false,family.brand+VARIANT_SUFFIX[variant],expected.length],`${name} ${variant}`);
		assert.deepEqual(read.rows.filter(row=>row.valid).map(row=>[row.key,row.label,row.group,row.unit,row.value]),own.map(row=>[row.key,row.label,row.group,'°C',50]),`${name} ${variant}: read`);
	}
	// An M6 has 2 super, 4 performance and 6 efficiency cores, or 2, 3 and 5 in the 10-core one (Apple's specifications). In the load
	// tests on two Mac18,5 in Stats issue 3668, four keys warmed with the two super cores and eight with the performance cores. The second
	// test loaded one CPU at a time: Tp0j and Tp0g are two sensors of one super core and Tp09 and Tp07 of the other, Te07 to Te09 answer the
	// efficiency cluster as a whole, and Te0c, Te0h and Te0i follow the other clusters, so those three are SoC sensors outside the CPU group.
	// Which two of the eight performance keys share a core is open: one run pairs Tp0E+Tp0I, Tp0G+Tp0L, Tp0d+Tp05 and Tp0m+Tp0b, the other
	// Tp0I+Tp0L, Tp0b+Tp05 and Tp0m+Tp0d (the last comment of that issue). Perf core 1 to 4 are a set with one key per core either way.
	const M6_PERF_CORES=['Tp0I','Tp0G','Tp05','Tp0m'],M6_PAIRINGS=[[['Tp0E','Tp0I'],['Tp0G','Tp0L'],['Tp0d','Tp05'],['Tp0m','Tp0b']],[['Tp0I','Tp0L'],['Tp0b','Tp05'],['Tp0m','Tp0d'],['Tp0E','Tp0G']]];
	for(const pairing of M6_PAIRINGS)assert.deepEqual(pairing.map(pair=>pair.filter(key=>M6_PERF_CORES.includes(key)).length),[1,1,1,1]);
	assert.deepEqual(native.testCatalog('Mac0,0','t0000',1,'Apple M6').rows.filter(row=>row.group==='CPU'&&/ [0-9]+$/.test(row.label)).map(row=>row.key+' '+row.label),
		['Tp0j Super core 1','Tp09 Super core 2','Tp0g Super zone 1','Tp07 Super zone 2',...M6_PERF_CORES.map((key,index)=>`${key} Perf core ${index+1}`),'Tp0E Perf zone 1','Tp0L Perf zone 2','Tp0d Perf zone 3','Tp0b Perf zone 4',...['Te07','Te08','Te09'].map((key,index)=>`${key} Eff zone ${index+1}`)]);
	assert.deepEqual(native.testCatalog('Mac0,0','t0000',1,'Apple M6').rows.filter(row=>/^SoC sensor/.test(row.label)).map(row=>[row.key,row.label,row.group]),[['Te0c','SoC sensor 1','System'],['Te0h','SoC sensor 2','System'],['Te0i','SoC sensor 3','System']]);
	// One key means different cores on different families, so the label comes from the family, never from the key alone.
	const label=(cpu,key)=>native.testCatalog('Mac0,0','t0000',1,cpu).rows.find(row=>row.key===key)?.label;
	assert.deepEqual([label('Apple M1 Pro','Tp09'),label('Apple M2','Tp09'),label('Apple M6','Tp09'),label('Apple M1','Tp09')],['Eff core 1','CPU sensor 3','Super core 2',undefined]);
	assert.deepEqual([label('Apple M4','Tp0b'),label('Apple M4 Pro','Tp0b'),label('Apple M4 Max','Tp0b')],['Perf zone 7','Perf core 10','Perf core 10']);
	// M5 Pro and Max read the layout measured on the M5 Pro; M5 and M5 Ultra keep the source's keys under names that claim no core type.
	// The base M5 lists the 11 of those 18 keys both public base M5 key dumps have (iSMC report-m5 and report-m5-2), then the four
	// efficiency cluster keys of those dumps. No M5 Ultra dump is public, so it keeps all 18.
	const cores=cpu=>native.testCatalog('Mac0,0','t0000',1,cpu).rows.filter(row=>row.group==='CPU'&&/ (core|sensor) [0-9]+$/.test(row.label)).map(row=>row.key+' '+row.label);
	for(const cpu of ['Apple M5 Pro','Apple M5 Max'])assert.deepEqual(cores(cpu),['Tp04 Super core 1','Tp0G Super core 2','Tp0R Super core 3','Tp0a Super core 4','Tp0j Super core 5','Tp0u Super core 6',
		'Tm04 Perf core 1','Tm0G Perf core 2','Tm0R Perf core 3','Tm0a Perf core 4','Tm0j Perf core 5','Tm0u Perf core 6',
		'Tm1Q Perf core 7','Tm1c Perf core 8','Tm1o Perf core 9','Tm21 Perf core 10','Tm2D Perf core 11','Tm2P Perf core 12'],cpu);
	assert.deepEqual([cores('Apple M5 Ultra')[0],cores('Apple M5 Ultra')[17],cores('Apple M5 Ultra').length],['Tp00 CPU sensor 1','Tp0y CPU sensor 18',18]);
	assert.deepEqual(native.testCatalog('Mac0,0','t0000',1,'Apple M5').rows.filter(row=>row.group==='CPU'&&/ (sensor|zone) [0-9]+$/.test(row.label)).map(row=>row.key+' '+row.label),
		[...['Tp00','Tp04','Tp0C','Tp0G','Tp0O','Tp0R','Tp0X','Tp0a','Tp0p','Tp0u','Tp0y'].map((key,index)=>`${key} CPU sensor ${index+1}`),...['Te04','Te08','Te0C','Te0R'].map((key,index)=>`${key} Eff zone ${index+1}`)]);
	// The two M4 GPU rows that differ between the base chip and Pro or Max.
	const gpu=cpu=>native.testCatalog('Mac0,0','t0000',1,cpu).rows.filter(row=>/^GPU [12]$/.test(row.label)).map(row=>row.key);
	assert.deepEqual([gpu('Apple M4'),gpu('Apple M4 Pro'),gpu('Apple M4 Max')],[['Tg0G','Tg0H'],['Tg1U','Tg1k'],['Tg1U','Tg1k']]);
});
test('a CPU name the catalog does not list, a virtual machine and an Intel Mac get no chip family rows',()=>{
	const common=catalog.rows.filter(row=>row.scope==='common').length,apple=catalog.rows.filter(row=>row.scope==='apple').length;
	for(const cpu of ['Apple M1 (Virtual)','Apple M10','Apple M7 Pro','Apple M4 Ultra','Apple M6 Ultra','Apple A18','Apple A18 Pro Max','apple m1','Apple M1 ','Apple M1 Pro Max','M1','']) {
		const answer=native.testCatalog('Mac0,0','t0000',1,cpu);assert.deepEqual([answer.table,answer.variant,answer.measured,answer.rows.length],['',0,false,common+apple],JSON.stringify(cpu));
	}
	for(const family of [0,-1]) {
		const answer=native.testCatalog('Mac17,9','t6050',family,'Apple M5 Pro',MEASURED_CORES);assert.deepEqual([answer.table,answer.measured,answer.rows.length],['',false,common],`Apple silicon flag ${family}`);
	}
	assert.equal(native.testCatalog('MacBookPro16,1','',0,'Intel(R) Core(TM) i9-9980HK CPU @ 2.40GHz').rows.length,common);
});
const float=value=>{const bytes=Buffer.alloc(4);bytes.writeFloatLE(value);return {type:'flt ',bytes};};
const scripted=keys=>Object.entries(keys).map(([key,value])=>({key,...value}));
test('the read loop reads another chip family through a scripted SMC: its labels, its 10 to 120 °C window and its missing keys',()=>{
	// Mirrors HWMAC_FAMILY_MINIMUM_C and HWMAC_FAMILY_MAXIMUM_C in native/hwmac/collectors.h.
	const FAMILY_MINIMUM_C=10,FAMILY_MAXIMUM_C=120;
	// An M2 Max as its SMC might answer: two sensors of the second performance bank and three performance cores, one GPU row, both fans, the battery. Every other key is not found.
	const keys={Tp1h:float(41.5),Tp1t:float(43),Tp01:float(55.25),Tp05:float(3),Tp09:float(130),Tp0D:{type:'ch8*',bytes:Buffer.from('abcd')},Tg0f:{type:'sp78',bytes:Buffer.from([0x30,0x80])},F0Ac:float(1200),F1Ac:float(0),TB1T:float(31)};
	const packet=native.testSmc('Mac14,6','t6021',1,'Apple M2 Max',scripted(keys));
	assert.deepEqual([packet.source,packet.model,packet.cpu,packet.table,packet.tableMeasured,packet.error],['smc','Mac14,6','Apple M2 Max','m2',false,0]);
	assert.equal(packet.rows.length,rowsFor('m2','max',null).length);
	const row=key=>packet.rows.find(item=>item.key===key),seen=key=>(({label,group,kind,unit,valid,value,code,operation,firmwareCode})=>({label,group,kind,unit,valid,value,code,operation,firmwareCode}))(row(key));
	assert.deepEqual(seen('Tp1h'),{label:'Perf zone 1',group:'CPU',kind:'temperature',unit:'°C',valid:true,value:41.5,code:'HWMAC_OK',operation:'smc.read',firmwareCode:0});
	assert.deepEqual(seen('Tp01'),{label:'Perf core 1',group:'CPU',kind:'temperature',unit:'°C',valid:true,value:55.25,code:'HWMAC_OK',operation:'smc.read',firmwareCode:0});
	assert.deepEqual([row('Tg0f').label,row('Tg0f').value,row('F0Ac').value,row('F1Ac').value,row('TB1T').value],['GPU 1',48.5,1200,0,31],'a stopped fan and a common temperature keep their own ranges');
	// A core below 10 or above 120 °C, and a key of a type that is not a number, are withheld with no value.
	for(const key of ['Tp05','Tp09','Tp0D'])assert.deepEqual([row(key).valid,Number.isNaN(row(key).value),row(key).code,row(key).operation],[false,true,'HWMAC_VALUE','smc.read'],key);
	// A key this SMC does not have answers "not found" to the key information request.
	for(const key of ['Tp1p','Tp0j','Tg0j','TC0D','F2Ac'])assert.deepEqual([row(key).valid,row(key).code,row(key).operation,row(key).firmwareCode],[false,'HWMAC_FIRMWARE','smc.keyInfo',0x84],key);
	// No row of another family or of the measured model is asked for.
	assert.equal(row('Tp00'),undefined);assert.equal(row('TaTP'),undefined);assert.equal(row('Te07'),undefined);
	// The window is inclusive at both ends and belongs to chip family rows: a common temperature keeps -50 to 150.
	const edge=(key,value)=>native.testSmc('Mac14,6','t6021',1,'Apple M2 Max',scripted({[key]:float(value)})).rows.find(item=>item.key===key);
	for(const [key,value,valid] of [['Tp01',FAMILY_MINIMUM_C,true],['Tp01',FAMILY_MAXIMUM_C,true],['Tp01',FAMILY_MINIMUM_C-0.5,false],['Tp01',FAMILY_MAXIMUM_C+0.5,false],['Tg0f',0,false],['Tg0f',FAMILY_MINIMUM_C,true],
		// Virtual diode reads far below zero on some Intel iMacs (-43.9 in VirtualSMC's iMac18,3 dump), so it has the 10 °C floor and its own ceiling.
		['TC0E',-43.9,false],['TC0E',9.5,false],['TC0E',10,true],['TC0E',130,true],
		['TB1T',5,true],['TB1T',-50,true],['TB1T',150,true],['TB1T',-50.5,false],['TB1T',150.5,false],['TW0P',0,true]])assert.equal(edge(key,value).valid,valid,`${key} at ${value}`);
});
test('a Mac17,9 with another core layout keeps the model rows, but is not measured and its family rows take the 10 to 120 °C window',()=>{
	// Apple sells Mac17,9 with the 18-core M5 Pro measured here and with a 15-core one: 5 super and 10 performance cores.
	for(const [cores,measured] of [[MEASURED_CORES,true],[[5,10],false],[[12,6],false],[[6,12,6],false],[[6],false],[[],false]]) {
		const answer=native.testCatalog('Mac17,9','t6050',1,'Apple M5 Pro',cores);
		assert.deepEqual([answer.table,answer.measured,answer.modelRows,answer.rows.length],['m5',measured,true,MAC17_9_ROWS],JSON.stringify(cores));
	}
	assert.equal(native.testCatalog('Mac17,9','t6050',1,'Apple M5 Pro').measured,false,'a Mac that reports no layout is not the measured one');
	for(const bad of [[6,0],[1,2,3,4,5],[6,-1],['6',12]])assert.throws(()=>native.testCatalog('Mac17,9','t6050',1,'Apple M5 Pro',bad),{code:'HWMAC_ARGUMENT'},JSON.stringify(bad));
	// The production read loop on the 15-core layout: family rows take the window, the model's own rows read as on the measured Mac.
	const fixture=scripted({Tp04:float(44),Tp0G:float(9.5),Tg0U:float(0),TaTP:float(33),Tp00:float(40)});
	const fifteen=native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',fixture,1,[5,10]),row=key=>fifteen.rows.find(item=>item.key===key);
	assert.deepEqual([fifteen.table,fifteen.tableMeasured,fifteen.perfCores,fifteen.rows.length],['m5',false,[5,10],MAC17_9_ROWS]);
	assert.deepEqual([row('Tp04').value,row('Tp0G').valid,row('Tg0U').valid,row('TaTP').value,row('Tp00').value],[44,false,false,33,40]);
	const eighteen=native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',fixture,1,MEASURED_CORES);
	assert.deepEqual([eighteen.tableMeasured,eighteen.rows.find(item=>item.key==='Tp0G').value,eighteen.rows.find(item=>item.key==='Tg0U').value],[true,9.5,0]);
});
test('a production read reports the facts its rows were chosen by, on whatever Mac runs this',async()=>{
	// The test build fakes these facts, so this is the only check of what the shipped reader resolves from the real sysctls and device tree.
	const session=production.open();let packets;try{packets=[await session.read('public'),await session.read('smc'),await session.read('health')];}finally{session.close();}
	for(const packet of packets) {
		assert.equal(typeof packet.cpu,'string');assert.equal(typeof packet.table,'string');assert.equal(typeof packet.tableMeasured,'boolean');
		const expected=native.testCatalog(packet.model,packet.chip,packet.appleSilicon,packet.cpu,packet.perfCores);
		assert.deepEqual([packet.table,packet.tableMeasured],[expected.table,expected.measured],packet.source);
		assert.deepEqual([packet.cpu,packet.table,packet.tableMeasured],[packets[0].cpu,packets[0].table,packets[0].tableMeasured],'every source reports the same facts');
	}
	const smc=packets[1],expected=native.testCatalog(smc.model,smc.chip,smc.appleSilicon,smc.cpu,smc.perfCores);
	assert.ok(Array.isArray(smc.perfCores)&&smc.perfCores.every(count=>Number.isInteger(count)&&count>0),JSON.stringify(smc.perfCores));
	// No SMC service (a virtual machine can lack one) gives no rows; otherwise exactly the rows these facts select.
	if(smc.error===0)assert.deepEqual(smc.rows.map(row=>[row.key,row.label]),expected.rows.map(row=>[row.key,row.label]));
	if(process.arch==='arm64'&&!packets[0].cpu.startsWith('Apple '))assert.deepEqual([smc.table,smc.tableMeasured],['',false]);
	if(packets[0].appleSilicon!==1)assert.deepEqual([smc.table,smc.tableMeasured],['',false],'an Intel Mac never gets a chip family table');
	// Pinned to the system's own answers, not to the native resolver: hw.model, the brand string and the core layout from sysctl, and
	// the table catalog.json gives them. Only the chip comes from the packet (the device tree's arm-io device_type).
	const sysctl=name=>{try{return execFileSync('/usr/sbin/sysctl',['-n',name],{encoding:'utf8'}).trim();}catch{return null;}};
	const model=sysctl('hw.model'),brand=sysctl('machdep.cpu.brand_string'),levels=Number(sysctl('hw.nperflevels')??0);
	const layout=levels>0?Array.from({length:levels},(_,level)=>Number(sysctl(`hw.perflevel${level}.physicalcpu`))):[];
	assert.deepEqual([smc.model,smc.cpu,smc.perfCores],[model,brand,layout]);
	const own=catalog.models[model],apple=sysctl('hw.optional.arm64')==='1',ownTable=apple&&own!==undefined&&own.chip===smc.chip;
	const family=Object.entries(catalog.families).find(([,spec])=>spec.variants.some(variant=>spec.brand+VARIANT_SUFFIX[variant]===brand))?.[0];
	assert.deepEqual([smc.table,smc.tableMeasured],[ownTable?own.family:apple?family??'':'',ownTable&&JSON.stringify(own.cores)===JSON.stringify(layout)]);
	if(model==='Mac17,9'&&smc.chip==='t6050'&&JSON.stringify(layout)==='[6,12]')assert.deepEqual([smc.table,smc.tableMeasured,smc.error===0?smc.rows.length:MAC17_9_ROWS],['m5',true,MAC17_9_ROWS],'the measured Mac');
});
test('CPU names map to their chip family and variant as Apple spells them, from a table written by hand',()=>{
	// Written out, not derived from catalog.json, so a misspelled brand there fails here. This Mac's sysctl says "Apple M5 Pro".
	const BRANDS={'Apple M1':['m1','base'],'Apple M1 Pro':['m1','pro'],'Apple M1 Max':['m1','max'],'Apple M1 Ultra':['m1','ultra'],'Apple M2':['m2','base'],'Apple M2 Pro':['m2','pro'],'Apple M2 Max':['m2','max'],'Apple M2 Ultra':['m2','ultra'],
		'Apple M3':['m3','base'],'Apple M3 Pro':['m3','pro'],'Apple M3 Max':['m3','max'],'Apple M3 Ultra':['m3','ultra'],'Apple M4':['m4','base'],'Apple M4 Pro':['m4','pro'],'Apple M4 Max':['m4','max'],
		'Apple M5':['m5','base'],'Apple M5 Pro':['m5','pro'],'Apple M5 Max':['m5','max'],'Apple M5 Ultra':['m5','ultra'],'Apple M6':['m6','base'],'Apple M6 Pro':['m6','pro'],'Apple M6 Max':['m6','max'],'Apple A18 Pro':['a18pro','base']};
	for(const [cpu,[table,variant]] of Object.entries(BRANDS)){const answer=native.testCatalog('Mac0,0','t0000',1,cpu);assert.deepEqual([answer.table,answer.variant,answer.measured],[table,VARIANT_BITS[variant],false],cpu);}
	assert.equal(Object.keys(BRANDS).length,Object.values(catalog.families).reduce((count,family)=>count+family.variants.length,0),'every name the catalog answers to is in the table');
});
test('a key the SMC does not have is asked again after 1, 2, 4 ... reads, then about every 64 to 95; a present key is read every time',()=>{
	// The measured model against an SMC that has 3 of its 110 rows (MAC17_9_ROWS). Mirrors HWMAC_ABSENT_RECHECK_READS and its per-row offset in native/hwmac/collectors.h.
	const RECHECK=64,OFFSETS=32,present={Tp04:float(44),TaTP:float(33),F0Ac:float(1500)},absent=MAC17_9_ROWS-3,READS=400;
	const run=native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',scripted(present),READS,MEASURED_CORES),asked=run.transportCalls.map(calls=>calls-3);
	// First read: key information for every row, then the value of the three that exist. Every absent key is then asked together while its wait doubles.
	assert.equal(run.transportCalls[0],MAC17_9_ROWS+3);
	const doubling=[2,5,10,19,36,69],STEADY_FROM=134;
	assert.deepEqual(asked.slice(1,STEADY_FROM).map((calls,index)=>calls?index+1:0).filter(Boolean),doubling);
	for(const read of doubling)assert.equal(asked[read],absent,`read ${read}`);
	// From then on each key waits 64 reads plus its own offset: a read asks a few keys, never all, and no key waits longer than 64 + 31 reads.
	const steady=asked.slice(STEADY_FROM);
	assert.ok(Math.max(...steady)<absent/4,`largest recheck batch ${Math.max(...steady)}`);
	for(let from=0;from+RECHECK+OFFSETS<=steady.length;from+=RECHECK+OFFSETS)assert.ok(steady.slice(from,from+RECHECK+OFFSETS).reduce((sum,calls)=>sum+calls,0)>=absent,`every absent key is asked within ${RECHECK+OFFSETS} reads from ${from}`);
	assert.ok(asked.reduce((sum,calls)=>sum+calls,0)<absent*14,'400 reads ask each absent key about a dozen times, not 400');
	// A repeated answer is the same row a fresh one gives, so the provider cannot tell them apart.
	const first=native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',scripted(present)),shape=packet=>packet.rows.map(({key,valid,code,operation,firmwareCode})=>[key,valid,code,operation,firmwareCode]);
	for(const reads of [2,4,50])assert.deepEqual(shape(native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',scripted(present),reads)),shape(first),`${reads} reads`);
	assert.equal(first.rows.filter(row=>row.code==='HWMAC_FIRMWARE'&&row.firmwareCode===0x84&&row.operation==='smc.keyInfo').length,absent);
	// A key that fails for another reason (here: a type that is not a number) is not treated as absent: its value is asked for on every read.
	const odd=native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',scripted({...present,Tp0G:{type:'ch8*',bytes:Buffer.from('abcd')}}),2);
	assert.deepEqual(odd.transportCalls,[MAC17_9_ROWS+4,4]);
});
test('the same scripted read on the measured model and on a Mac without a table',()=>{
	const fixture=scripted({Tp04:float(44),Tp0G:float(9.5),Tm04:float(-50.5),Tg0U:float(0),TaTP:float(33),Tg08:float(50),Tp00:float(40),F0Mn:float(2317)});
	const mine=native.testSmc('Mac17,9','t6050',1,'Apple M5 Pro',fixture,1,MEASURED_CORES);
	assert.deepEqual([mine.table,mine.tableMeasured,mine.perfCores,mine.rows.length],['m5',true,MEASURED_CORES,MAC17_9_ROWS]);
	const value=key=>mine.rows.find(item=>item.key===key);
	assert.deepEqual([value('Tp04').value,value('TaTP').value,value('Tg08').value,value('Tp00').value,value('F0Mn').value],[44,33,50,40,2317]);
	// The measured model keeps the full temperature range on its family rows, as 1.0.1 read them; only a value outside -50 to 150 is withheld.
	assert.deepEqual([value('Tp0G').value,value('Tg0U').value,value('Tm04').valid,value('Tm04').code],[9.5,0,false,'HWMAC_VALUE']);
	// The same chip in a model that was not measured reads the same family rows through the narrower window, and none of the model's rows.
	const other=native.testSmc('Mac17,7','t6050',1,'Apple M5 Pro',fixture),otherRow=key=>other.rows.find(item=>item.key===key);
	assert.deepEqual([other.table,other.tableMeasured,otherRow('Tp04').value,otherRow('Tp0G').valid,otherRow('Tg0U').valid,otherRow('TaTP'),otherRow('Tp00'),otherRow('Tg08'),otherRow('F0Mn').value],['m5',false,44,false,false,undefined,undefined,undefined,2317]);
	const none=native.testSmc('Mac99,1','t9999',1,'Apple M9',scripted({Tp01:float(50),TB1T:float(30)}));
	assert.deepEqual([none.table,none.tableMeasured,none.rows.length,none.rows.find(item=>item.key==='Tp01')],['',false,60,undefined]);
	for(const bad of [{key:'Tp0',type:'flt '},{key:'Tp012',type:'flt '},{key:'Tp01',type:'flt'},{key:'Tp01',type:'flt  '}])assert.throws(()=>native.testSmc('Mac0,0','t0',1,'Apple M1',[{...bad,bytes:Buffer.alloc(4)}]),{code:'HWMAC_ARGUMENT'},JSON.stringify(bad));
	assert.equal(production.testSmc,undefined);assert.equal(production.testCatalog,undefined);
});
// getifaddrs if_data byte counters are 32-bit (SDK net/if_var.h); a fixture link carries its true 64-bit counters and the hook stores only their low 32 bits there.
const WRAP=2n**32n,link=(name,index,received,sent,extra={})=>({name,index,received,sent,...extra});
/** Mirrors membership() in native/hwmac/collectors.c byte for byte, including its offset basis: an FNV-1a style hash of the sorted en unit numbers, 8 little-endian bytes each. */
const membership=units=>{let hash=1469598103934665603n;for(const unit of [...units].sort((a,b)=>a-b))for(let shift=0n;shift<64n;shift+=8n){hash^=(BigInt(unit)>>shift)&255n;hash=(hash*1099511628211n)%(2n**64n);}return hash.toString();};
test('network byte counters cross a 4 GiB boundary as an increase, never as a decrease',()=>{
	const before=native.testNetwork([link('en0',15,WRAP-1000n,WRAP-300n),link('en1',10,5000n,7000n)]);
	const after=native.testNetwork([link('en0',15,WRAP+500n,WRAP+400n),link('en1',10,5000n,7000n)]);
	assert.equal(before.networkValid,true);assert.equal(after.networkValid,true);assert.equal(after.networkMembers,before.networkMembers);
	assert.equal(BigInt(after.networkIn)-BigInt(before.networkIn),1500n);assert.equal(BigInt(after.networkOut)-BigInt(before.networkOut),700n);
	// More than 4 GiB in one interval stays exact instead of aliasing to the residue.
	const far=native.testNetwork([link('en0',15,3n*WRAP+500n,WRAP+400n),link('en1',10,5000n,7000n)]);assert.equal(BigInt(far.networkIn)-BigInt(before.networkIn),2n*WRAP+1500n);
});
test('network eligibility and membership are unchanged: each en<digits> Ethernet link once, hashed by unit number',()=>{
	const links=[link('en0',15,100n,200n),link('en1',10,1n,2n),link('en01',20,1000n,1000n),link('bridge0',13,1000n,1000n),link('en2',12,1000n,1000n,{type:209}),link('en3a',7,1000n,1000n),link('en',8,1000n,1000n),link('en4',9,1000n,1000n,{inet:true}),link('en5',11,1000n,1000n,{noData:true})];
	assert.deepEqual(native.testNetwork(links),{networkValid:true,networkIn:'101',networkOut:'202',networkMembers:membership([0,1])});
	assert.deepEqual(native.testNetwork([]),{networkValid:false,networkIn:'0',networkOut:'0',networkMembers:membership([])});
	assert.throws(()=>native.testNetwork([link('en0',15,1,2)]),{code:'HWMAC_ARGUMENT'});assert.throws(()=>native.testNetwork([link('en0',15,-1n,2n)]),{code:'HWMAC_ARGUMENT'});
});
test('a link whose 64-bit counters cannot be read, or whose index now names another link, withholds network counters',()=>{
	for(const extra of [{readable:false},{reported:'en9'},{index:0}])assert.equal(native.testNetwork([link('en1',10,1n,2n),link('en0',15,100n,200n,extra)]).networkValid,false,JSON.stringify(extra));
	assert.equal(native.testNetwork([link('en0',15,2n**64n-1n,1n),link('en1',10,1n,1n)]).networkValid,false,'a sum past 2^64 is refused, not wrapped');
});
test('live public network counters equal the 64-bit link totals netstat reports',async t=>{
	// netstat holds a private statistics entitlement; the addon must reach the same totals without one. Link rows only; address rows repeat the counters.
	const totals=()=>{let received=0n,sent=0n,largest=0n;for(const line of execFileSync('/usr/sbin/netstat',['-ibn'],{encoding:'utf8'}).split('\n').slice(1)){const fields=line.trim().split(/\s+/);if(fields.length<10||!/^en[0-9]+\*?$/.test(fields[0])||!/^<Link#[0-9]+>$/.test(fields[2]))continue;const ibytes=BigInt(fields.at(-5)),obytes=BigInt(fields.at(-2));received+=ibytes;sent+=obytes;for(const value of [ibytes,obytes])if(value>largest)largest=value;}return {received,sent,largest};};
	const before=totals(),session=production.open();let packet;try{packet=await session.read('public');}finally{session.close();}const after=totals();
	t.diagnostic(`largest en counter ${after.largest} bytes, ${after.largest>=WRAP?'past':'below'} 2^32`);
	assert.equal(packet.networkValid,true);
	for(const [key,field] of [['networkIn','received'],['networkOut','sent']]){const value=BigInt(packet[key]);assert.ok(before[field]<=value&&value<=after[field],`${key} ${value} outside netstat ${before[field]} to ${after[field]}`);}
});
const collectorsHeader=fs.readFileSync('native/hwmac/collectors.h','utf8'),collectorsSource=fs.readFileSync('native/hwmac/collectors.c','utf8');
test('the catalog fits the bounds both sides compile in, and a row past the old 256-row limit reads like any other',()=>{
	const define=name=>Number(new RegExp(`^#define ${name} ([0-9]+)$`,'m').exec(collectorsHeader)?.[1]),script=fs.readFileSync('scripts/build-native.mjs','utf8');
	const [,scriptCatalog,scriptPacket]=/const MAX_CATALOG_ROWS=([0-9]+),MAX_PACKET_ROWS=([0-9]+),/.exec(script);
	assert.deepEqual([define('HWMAC_MAX_CATALOG'),define('HWMAC_MAX_ROWS')],[Number(scriptCatalog),Number(scriptPacket)],'the build script checks the limits the C side compiles');
	assert.ok(catalog.rows.length<=define('HWMAC_MAX_CATALOG'));
	// Every per-key array of a connection is sized by the catalog limit, and the build refuses a catalog over it.
	assert.match(collectorsHeader,/uint32_t types\[HWMAC_MAX_CATALOG\], sizes\[HWMAC_MAX_CATALOG\];/);assert.match(collectorsHeader,/uint8_t absent\[HWMAC_MAX_CATALOG\], absent_wait\[HWMAC_MAX_CATALOG\];/);
	assert.match(collectorsSource,/_Static_assert\(sizeof\(HWMAC_CATALOG\) \/ sizeof\(HWMAC_CATALOG\[0\]\) <= HWMAC_MAX_CATALOG, "catalog rows"\);/);
	// No Mac is asked for more rows than one packet holds.
	let largest=0;
	for(const [name,family] of Object.entries(catalog.families))for(const variant of family.variants)for(const model of [null,...Object.entries(catalog.models).filter(([,facts])=>facts.family===name&&facts.variant===variant).map(([key])=>key)])largest=Math.max(largest,rowsFor(name,variant,model).length);
	assert.deepEqual([largest,largest<=define('HWMAC_MAX_ROWS')],[MAC17_9_ROWS,true]);
	// System total sits past index 255: its type, size and absence state live in the part of each array the limit added.
	const index=catalog.rows.findIndex(row=>row.key==='PSTR');assert.ok(index>255,String(index));
	const run=native.testSmc('Mac0,0','t0000',0,'Intel',scripted({PSTR:float(61.5)}),3);
	assert.deepEqual([run.rows.find(row=>row.key==='PSTR').valid,run.rows.find(row=>row.key==='PSTR').value],[true,61.5],'the third read uses the type and size the first one cached');
	assert.ok(run.transportCalls[0]>run.transportCalls[2]&&run.transportCalls[2]>=1,JSON.stringify(run.transportCalls));
	// A parked list belongs to a chip family row and names only variants that row applies to.
	for(const row of catalog.rows.filter(item=>item.parked))assert.ok(catalog.families[row.scope]&&row.parked.length>0&&row.parked.every(variant=>(row.variants??catalog.families[row.scope].variants).includes(variant)),row.key);
});
test('an M4 Pro or Max core sensor parked at exactly 40.0 °C is withheld, and both banks read the middle key of each core',()=>{
	// Mirrors HWMAC_PARKED_CORE_C in native/hwmac/collectors.h. In iSMC's dumps and runs of M4 Pro and M4 Max a parked bank reads exactly 40.0
	// (bytes 00 00 20 42) or below 10. Each bank parks on its own: one is live under light load, both under heavy load, and at idle both are
	// parked (report-m4-max, report-m4-pro-3), where the two efficiency rows are all that CPU average and Hottest core have.
	const PARKED_C=40,BANK_A=['Tp01','Tp05','Tp09','Tp0D','Tp0H','Tp0L','Tp0P','Tp0T','Tp0X','Tp0b'],BANK_B=['Tp1j','Tp1n','Tp1t','Tp1w','Tp1z','Tp22','Tp25','Tp28','Tp2B','Tp2E'];
	// Not asked for on M4 Pro or Max: three keys no dump of them has, the third key of a core (Tp0Y) and a sensor beside the cores (Tp0e).
	const BASE_ONLY=['Tp0V','Te09','Te0H','Tp0Y','Tp0e'];
	const read=(cpu,keys)=>{const packet=native.testSmc('Mac0,0','t0000',1,cpu,scripted(keys));return key=>packet.rows.find(row=>row.key===key);};
	const all=(keys,value)=>Object.fromEntries(keys.map(key=>[key,float(value)]));
	for(const cpu of ['Apple M4 Pro','Apple M4 Max']) {
		// As in report-m4-pro-6: bank A parked, bank B at 68 to 75 °C, the efficiency sensors live.
		const parkedA=read(cpu,{...all(BANK_A,PARKED_C),...all(BANK_B,72.5),...all(BASE_ONLY,PARKED_C),Te05:float(69.5),Te0S:float(68.75),Tg1U:float(PARKED_C),TB1T:float(PARKED_C)});
		for(const key of BANK_A)assert.deepEqual([parkedA(key).valid,Number.isNaN(parkedA(key).value),parkedA(key).code,parkedA(key).operation],[false,true,'HWMAC_VALUE','smc.read'],`${cpu} ${key}`);
		assert.deepEqual(BANK_B.map(key=>[parkedA(key).label,parkedA(key).group,parkedA(key).value]),BANK_B.map((key,index)=>[`CPU sensor ${index+1}`,'CPU',72.5]),cpu);
		// 40.0 on a GPU row or a common row is a temperature: only the rows the catalog lists as parked withhold it.
		assert.deepEqual([parkedA('Tg1U').value,parkedA('TB1T').value,parkedA('Te05').value],[PARKED_C,PARKED_C,69.5],cpu);
		// As in report-m4-pro-4: bank A live, bank B parked. And as in report-m4-max: bank A parked, bank B below the 10 °C floor.
		const parkedB=read(cpu,{...all(BANK_A,67.5),...all(BANK_B,PARKED_C)});
		assert.deepEqual(BANK_A.map(key=>[parkedB(key).label,parkedB(key).value]),BANK_A.map((key,index)=>[`Perf core ${index+1}`,67.5]),cpu);
		assert.ok(BANK_B.every(key=>!parkedB(key).valid&&parkedB(key).code==='HWMAC_VALUE'),cpu);
		const both=read(cpu,{...all(BANK_A,PARKED_C),...all(BANK_B,2.5),Te05:float(34.25)});
		assert.deepEqual([[...BANK_A,...BANK_B].some(key=>both(key).valid),both('Te05').value],[false,34.25],cpu);
		// A value beside 40.0 is a temperature.
		const near=read(cpu,{Tp01:float(40.5),Tp1j:float(39.75)});assert.deepEqual([near('Tp01').value,near('Tp1j').value],[40.5,39.75],cpu);
		for(const key of BASE_ONLY)assert.equal(parkedA(key),undefined,`${cpu} ${key}`);
	}
	// The base M4 is not known to park: 40.0 there is a temperature, it has no second bank, and its eight performance cluster keys are not one per core (four cores), so they are zones.
	const BASE=['Tp01','Tp05','Tp09','Tp0D','Tp0V','Tp0Y','Tp0b','Tp0e'],base=read('Apple M4',{...all(BASE,PARKED_C),Te09:float(42),Tp0H:float(50)});
	assert.deepEqual(BASE.map(key=>[base(key).label,base(key).value]),BASE.map((key,index)=>[`Perf zone ${index+1}`,PARKED_C]));
	assert.deepEqual([base('Te09').label,base('Tp1j'),base('Tp0H')],['Eff core 3',undefined,undefined]);
});
test('on an M4 Pro the hottest CPU row does not jump when the SMC changes the bank it has live',()=>{
	// iSMC m4-pro-run.json (MacBook Pro 14, M4 Pro, 10 performance cores), efficiency load phase. Sample 2 has only the second bank live and
	// sample 4 only the first, 2.5 s later, with Te05 at 68.74 and 67.90. A core has three keys, the third 11 to 22 °C above the second.
	// Tp0Y is a third key (84.62 in sample 4, its core's second key Tp0X 71.57) and Tp0e sits beside the cores, so neither is a row.
	const SECOND_BANK={Tp1j:71.91,Tp1n:73.06,Tp1t:72.14,Tp1w:74.26,Tp1z:72.35,Tp22:73.97,Tp25:71.47,Tp28:71.55,Tp2B:71.25,Tp2E:71.57,Te05:68.74,Te0S:66.84};
	const FIRST_BANK={Tp01:72.85,Tp05:74.87,Tp09:70.8,Tp0D:73.14,Tp0H:70.2,Tp0L:71.24,Tp0P:70.61,Tp0T:70.99,Tp0X:71.57,Tp0Y:84.62,Tp0b:72.32,Tp0e:68.5,Te05:67.9,Te0S:66.48};
	const cpuRows=(live,parked)=>native.testSmc('Mac16,8','t6040',1,'Apple M4 Pro',scripted({...Object.fromEntries(Object.keys(parked).filter(key=>key.startsWith('Tp')).map(key=>[key,float(40)])),...Object.fromEntries(Object.entries(live).map(([key,value])=>[key,float(value)]))})).rows.filter(row=>row.valid&&row.group==='CPU');
	const hottest=rows=>Math.max(...rows.map(row=>row.value)).toFixed(2);
	const second=cpuRows(SECOND_BANK,FIRST_BANK),first=cpuRows(FIRST_BANK,SECOND_BANK);
	assert.deepEqual([second.length,first.length],[12,12],'ten core rows of the live bank and the two efficiency rows');
	assert.deepEqual([hottest(second),hottest(first)],['74.26','74.87']);
});
test('the base M1 reads the eight keys its SMC indexes, and M1 Pro, Max and Ultra keep the eighteen rows of the source table',()=>{
	// iSMC report-m1 (a MacBookPro17,1) has none of the 18 older rows. Its sensors come as a pair, the b key a fixed 7.4 to 10.2 °C above the
	// a key. The rows are the b keys, the ones the SMC's own index lists (ftP0 to ftP6 equal Tp2b to Tp9b and ftE0 equals Te3b byte for byte)
	// and its CPU maximum follows (TCMb equals Tp4b); M1 Pro rows are the same kind of key. Te0a and Te0b are no row: no index lists them.
	const BASE=['Tp2b','Tp3b','Tp4b','Tp5b','Tp7b','Tp8b','Tp9b'],OLDER=['Tp01','Tp05','Tp0D','Tp0H','Tp0L','Tp0P','Tp0X','Tp0b','Tp09','Tp0T','Tg05','Tg0D','Tg0L','Tg0T','Tm02','Tm06','Tm08','Tm09'];
	const own=cpu=>native.testCatalog('Mac0,0','t0000',1,cpu).rows.filter(row=>catalog.rows.some(item=>item.scope==='m1'&&item.key===row.key));
	assert.deepEqual(own('Apple M1').map(row=>[row.key,row.label,row.group]),[...BASE.map((key,index)=>[key,`CPU sensor ${index+1}`,'CPU']),['Te3b','Eff zone 1','CPU']]);
	for(const cpu of ['Apple M1 Pro','Apple M1 Max','Apple M1 Ultra'])assert.deepEqual(own(cpu).map(row=>row.key),OLDER,cpu);
	// The end of the performance core load in iSMC m1-mbp13-run.json: the hottest row equals the SMC's CPU maximum there (TCMb 63.54).
	const packet=native.testSmc('MacBookPro17,1','t8103',1,'Apple M1',scripted({Tp2a:float(52.03),Tp2b:float(61.13),Tp4a:float(53.44),Tp4b:float(63.54),Te0a:float(37.97),Te0b:float(37.97),Te3a:float(40.32),Te3b:float(49.02),Tp01:float(50)}));
	assert.deepEqual(packet.rows.filter(row=>row.valid&&row.group==='CPU').map(row=>[row.key,row.label,row.value.toFixed(2)]),[['Tp2b','CPU sensor 1','61.13'],['Tp4b','CPU sensor 3','63.54'],['Te3b','Eff zone 1','49.02']]);
	for(const key of ['Tp01','Tp2a','Tp4a','Te0a','Te0b','Te3a'])assert.equal(packet.rows.find(row=>row.key===key),undefined,key);
});
test('every M3 variant reads CPU sensors from Tp keys, and no fabric sensor is named a core',()=>{
	const rows=cpu=>native.testCatalog('Mac0,0','t0000',1,cpu).rows,named=(cpu,pattern)=>rows(cpu).filter(row=>pattern.test(row.label)).map(row=>row.key);
	// Keys present in the public dumps of that variant (iSMC report-m3, report-m3-pro-4 and -5, report-m3-max and -max-2).
	assert.deepEqual(named('Apple M3',/^CPU sensor/),['Tp01','Tp05','Tp0D','Tp0H','Tp0L','Tp0P','Tp0X','Tp0b']);
	for(const cpu of ['Apple M3 Pro','Apple M3 Max','Apple M3 Ultra'])assert.deepEqual(named(cpu,/^CPU sensor/),['Tp05','Tp0D','Tp0L','Tp0S','Tp0V','Tp0b','Tp0h','Tp0n','Tp17','Tp1F','Tp1J','Tp1R'],cpu);
	for(const cpu of ['Apple M3','Apple M3 Pro','Apple M3 Max','Apple M3 Ultra']) {
		assert.ok(rows(cpu).filter(row=>row.group==='CPU'&&/^CPU sensor/.test(row.label)).every(row=>row.key.startsWith('Tp')),cpu);
		assert.deepEqual(rows(cpu).filter(row=>row.group==='CPU'&&row.key.startsWith('Tf')),[],`${cpu}: a Tf key is not a core`);
		assert.deepEqual(named(cpu,/^Perf core/),[],cpu);
	}
	// The Tf0x and Tf4x keys the 1.0.2 table called Perf core 1 to 12 exist only on M3 Max. They keep their keys there under a name that claims no core.
	const FABRIC=['Tf04','Tf09','Tf0A','Tf0B','Tf0D','Tf0E','Tf44','Tf49','Tf4A','Tf4B','Tf4D','Tf4E'];
	for(const cpu of ['Apple M3 Max','Apple M3 Ultra'])assert.deepEqual(rows(cpu).filter(row=>/^SoC sensor/.test(row.label)).map(row=>[row.key,row.label,row.group]),FABRIC.map((key,index)=>[key,`SoC sensor ${index+1}`,'System']),cpu);
	// The three Tf keys the M3 Pro once read as GPU 5 to 7 keep their keys as SoC sensors: under GPU load they read 6 to 16 °C below its Tg keys.
	assert.deepEqual(rows('Apple M3 Pro').filter(row=>/^SoC sensor/.test(row.label)).map(row=>[row.key,row.label,row.group]),['Tf24','Tf28','Tf29'].map((key,index)=>[key,`SoC sensor ${index+1}`,'System']));
	assert.deepEqual(named('Apple M3',/^SoC sensor/),[]);
	// GPU: each chip's own keys. All five M3 Pro dumps have these eight Tg keys; at the end of the GPU load in iSMC m3-pro-2-run.json they read
	// 80.5 to 83.0 °C where Tf24 read 66.7. In m3-pro-run.json they are missing from some samples and in m3-pro-2-run.json from none; why, and what the
	// SMC answered then, is not established. M3 Max keeps its eight Tf keys.
	assert.deepEqual([named('Apple M3',/^GPU [0-9]/),named('Apple M3 Pro',/^GPU [0-9]/),named('Apple M3 Max',/^GPU [0-9]/)],[['Tg0D','Tg0P','Tg0X','Tg0b','Tg0j','Tg0v'],['Tg05','Tg0D','Tg0L','Tg0V','Tg0v','Tg13','Tg1B','Tg1l'],['Tf14','Tf18','Tf19','Tf1A','Tf24','Tf28','Tf29','Tf2A']]);
	const gpuLoad=native.testSmc('Mac15,6','t6030',1,'Apple M3 Pro',scripted({Tg0D:float(82.96),Tg1B:float(82.95),Tf24:float(66.66),Tg05:float(-2.75)})).rows.filter(row=>row.valid&&row.group==='GPU');
	assert.deepEqual(gpuLoad.map(row=>[row.key,row.label,row.value.toFixed(2)]),[['Tg0D','GPU 2','82.96'],['Tg1B','GPU 7','82.95']]);
	// Efficiency: the keys the SMC's own index lists are the Eff core rows (Te05 and Te0L; on M3 Pro Te05, Te0H and Te0S, and no M3 Pro dump has
	// Te0L). Te0P is another sensor of the first group on every M3: 5.0 to 8.0 °C above Te05 and moving on its own on the base chip, a fixed
	// 1.4 °C above it on M3 Max and 0.7 to 0.9 on M3 Pro. On M3 Max Te0S is a fixed 1.2 °C above Te0L. Neither is named a core, and both keep
	// their keys. No base M3 dump has Te0S.
	const efficiency=cpu=>rows(cpu).filter(row=>/^Eff /.test(row.label)).map(row=>row.key+' '+row.label);
	assert.deepEqual(efficiency('Apple M3'),['Te05 Eff core 1','Te0L Eff core 2','Te0P Eff zone 1']);
	assert.deepEqual(efficiency('Apple M3 Pro'),['Te05 Eff core 1','Te0H Eff core 2','Te0S Eff core 3','Te0P Eff zone 1']);
	for(const cpu of ['Apple M3 Max','Apple M3 Ultra'])assert.deepEqual(efficiency(cpu),['Te05 Eff core 1','Te0L Eff core 2','Te0P Eff zone 1','Te0S Eff zone 2'],cpu);
});
test('M2 Pro, Max and Ultra name the second bank Perf zone, and every M2 reads the efficiency cluster',()=>{
	const cpuRows=cpu=>native.testCatalog('Mac0,0','t0000',1,cpu).rows.filter(row=>/zone/.test(row.label)).map(row=>row.key+' '+row.label);
	for(const cpu of ['Apple M2 Pro','Apple M2 Max','Apple M2 Ultra'])assert.deepEqual(cpuRows(cpu),['Tp1h Perf zone 1','Tp1t Perf zone 2','Tp1p Perf zone 3','Tp1l Perf zone 4','Te05 Eff zone 1'],cpu);
	assert.deepEqual(cpuRows('Apple M2').filter(row=>!row.includes('CPU sensor')),['Te05 Eff zone 1'],'the base M2 dump has none of the four Tp1 keys');
});
test('a System total of exactly 0 W is withheld, and DC in power only beside it; DC in rail is its own Apple silicon row',()=>{
	const read=(model,cpu,apple,keys)=>{const packet=native.testSmc(model,'t0000',apple,cpu,scripted(keys));return key=>packet.rows.find(row=>row.key===key);};
	const state=row=>[row.valid,row.valid?row.value:row.code];
	// A Mac Studio M5 Ultra as its owners read it in Stats issues 3759 and 3813: PSTR and PDTR at 0.0, PD0R at 290.3 W.
	const studio=read('Mac17,15','Apple M5 Ultra',1,{PSTR:float(0),PDTR:float(0),PD0R:float(290.3),PPBR:float(0)});
	assert.deepEqual([state(studio('PSTR')),state(studio('PDTR'))],[[false,'HWMAC_VALUE'],[false,'HWMAC_VALUE']]);
	assert.deepEqual([studio('PD0R').label,studio('PD0R').group,studio('PD0R').kind,studio('PD0R').unit,studio('PD0R').value.toFixed(1)],['DC in rail','System','power','W','290.3']);
	// Another power row at 0 W stays 0 W: the rule names the two keys.
	assert.deepEqual(state(studio('PPBR')),[true,0]);
	// A live System total shows, whatever the Mac, and a rail value never stands in for a withheld one.
	const live=read('Mac17,15','Apple M5 Ultra',1,{PSTR:float(183.25),PDTR:float(0),PD0R:float(290.3)});
	assert.deepEqual([state(live('PSTR')),state(live('PDTR'))],[[true,183.25],[true,0]]);
	// A MacBook on battery: 0 W of DC input is true beside a live System total (iSMC report-m5-2: PSTR 6.0, PDTR 0.0).
	const laptop=read('Mac17,9','Apple M5 Pro',1,{PSTR:float(22.125),PDTR:float(0)});
	assert.deepEqual([state(laptop('PSTR')),state(laptop('PDTR')),laptop('PD0R').code,laptop('PD0R').firmwareCode],[[true,22.125],[true,0],'HWMAC_FIRMWARE',0x84]);
	// The System total alone at 0 is withheld on any Mac; an Intel Mac is not asked for the rail.
	const intel=read('iMac19,1','Intel(R) Core(TM) i5-8500 CPU @ 3.00GHz',0,{PSTR:float(0),PDTR:float(61.5)});
	assert.deepEqual([state(intel('PSTR')),state(intel('PDTR')),intel('PD0R')],[[false,'HWMAC_VALUE'],[true,61.5],undefined]);
});
test('memory used is App Memory plus Wired plus Compressed, and the reader asks for the VM revision every supported macOS answers',()=>{
	assert.equal(native.testMemoryUsed(1000,300,200,100),1000);assert.equal(native.testMemoryUsed(100,300,200,100),300,'purgeable above internal counts as no App Memory, never as a negative');assert.equal(native.testMemoryUsed(0,0,0,0),0);
	for(const bad of [[-1,0,0,0],[1.5,0,0,0],[2**32,0,0,0],[NaN,0,0,0]])assert.throws(()=>native.testMemoryUsed(...bad),{code:'HWMAC_ARGUMENT'},JSON.stringify(bad));
	// The build SDK's HOST_VM_INFO64_COUNT is 62 integers in the 26.5 SDK and 104 in the 27 SDK, and a kernel answers with the newest revision it
	// knows (38 on macOS 13 to 15), so asking for it and demanding it back lost the five RAM rows there. Revision 1 holds every field read.
	assert.doesNotMatch(collectorsSource,/HOST_VM_INFO64_COUNT/);
	assert.match(collectorsSource,/vm_count = HOST_VM_INFO64_REV1_COUNT;/);assert.match(collectorsSource,/vm_count >= HOST_VM_INFO64_REV1_COUNT\)/);
});
test('a disk image or RAM disk location is skipped by the storage counters; a drive is counted',()=>{
	// Mirrors kIOPropertyInterconnectFileKey and kIOPropertyInterconnectRAMKey in IOKit/storage/IOStorageProtocolCharacteristics.h.
	for(const [location,image] of [['File',true],['RAM',true],['Internal',false],['External',false],['Internal/External',false],['file',false],['',false],[null,false]])assert.equal(native.testStorageLocation(location),image,JSON.stringify(location));
	assert.throws(()=>native.testStorageLocation(1),{code:'HWMAC_ARGUMENT'});
});
test('battery charge and the two times are readings only when IOPowerSources states them for the state the battery is in',()=>{
	const BATTERY='Battery Power',AC='AC Power';
	// This Mac17,9 on battery and charging, as pmset -g batt showed them.
	assert.deepEqual(native.testBattery({current:76,max:100,charging:false,state:BATTERY,toEmpty:116,toFull:0}),{charge:76,toEmpty:116,toFull:null});
	assert.deepEqual(native.testBattery({current:31,max:100,charging:true,state:AC,toEmpty:0,toFull:-1}),{charge:31,toEmpty:null,toFull:null},'macOS answers -1 while it is still working the estimate out');
	assert.deepEqual(native.testBattery({current:31,max:100,charging:true,state:AC,toEmpty:0,toFull:95}),{charge:31,toEmpty:null,toFull:95});
	assert.deepEqual(native.testBattery({current:50,max:100,charging:false,state:BATTERY,toEmpty:-1}),{charge:50,toEmpty:null,toFull:null});
	// Full on the charger: no time applies, and the 0 macOS reports for both is not a reading.
	assert.deepEqual(native.testBattery({current:100,max:100,charging:false,state:AC,toEmpty:0,toFull:0}),{charge:100,toEmpty:null,toFull:null});
	// Capacities in mAh give the same percent; a missing, zero or exceeded maximum gives none.
	assert.equal(native.testBattery({current:2150,max:8600}).charge,25);
	for(const bad of [{current:50},{max:100},{current:50,max:0},{current:101,max:100},{current:-1,max:100},{}])assert.deepEqual(native.testBattery(bad),{charge:null,toEmpty:null,toFull:null},JSON.stringify(bad));
	// An empty battery is 0 %, and 0 minutes to empty on battery power is a reading.
	assert.deepEqual(native.testBattery({current:0,max:100,charging:false,state:BATTERY,toEmpty:0}),{charge:0,toEmpty:0,toFull:null});
});
test('live system rows match what the system tools report on this Mac',async t=>{
	const session=production.open();let packet;try{packet=await session.read('public');}finally{session.close();}
	const row=key=>packet.rows.find(item=>item.key===key),sysctl=name=>{try{return execFileSync('/usr/sbin/sysctl',['-n',name],{encoding:'utf8'}).trim();}catch{return null;}};
	assert.equal(new Set(packet.rows.map(item=>item.key)).size,packet.rows.length);
	// The five page counters, on every macOS the build runs on, with the two readings worked out from the same call.
	for(const key of ['memory-total','memory-used','memory-usage','memory-free','memory-active','memory-inactive','memory-wired','memory-compressed'])assert.equal(row(key)?.valid,true,key);
	const total=row('memory-total').value,used=row('memory-used').value;
	assert.equal(total,Number(sysctl('hw.memsize')));assert.ok(used>0&&used<=total);
	assert.deepEqual([row('memory-usage').kind,row('memory-usage').unit,row('memory-usage').value],['percent','%',Math.min(100,100*used/total)]);
	// vm_stat prints the same Mach counters: Anonymous pages is internal_page_count. Memory moves between the two reads, so within 3 % of RAM.
	const vm=execFileSync('/usr/bin/vm_stat',{encoding:'utf8'}),pages=name=>Number(new RegExp(`${name}:\\s+([0-9]+)`).exec(vm)[1]),pageSize=Number(/page size of ([0-9]+) bytes/.exec(vm)[1]);
	const expected=(pages('Anonymous pages')-pages('Pages purgeable')+pages('Pages wired down')+pages('Pages occupied by compressor'))*pageSize;
	t.diagnostic(`RAM used ${(used/2**30).toFixed(2)} GiB, vm_stat ${(expected/2**30).toFixed(2)} GiB, usage ${row('memory-usage').value.toFixed(1)} %`);
	assert.ok(Math.abs(used-expected)<=0.03*total,`${used} against vm_stat ${expected}`);
	// Memory pressure is the kernel's own level, or no reading where the sysctl is missing.
	const level=sysctl('kern.memorystatus_vm_pressure_level');
	if(level===null)assert.equal(row('memory-pressure'),undefined);
	else {assert.deepEqual([row('memory-pressure').label,row('memory-pressure').kind,row('memory-pressure').unit],['RAM pressure','count','level']);if(row('memory-pressure').valid)assert.ok([1,2,4].includes(row('memory-pressure').value));else assert.ok(![1,2,4].includes(Number(level)));}
	// Swap used against sysctl vm.swapusage, which prints MiB with two decimals.
	const swap=/used = ([0-9.]+)M/.exec(sysctl('vm.swapusage')??'');
	if(swap)assert.ok(Math.abs(row('swap-used').value/2**20-Number(swap[1]))<=Math.max(64,0.05*Number(swap[1])),`${row('swap-used').value/2**20} MiB against ${swap[1]} MiB`);
	// GPU usage: one row from the one accelerator that reports it, a whole percent. A reader that asks right after another gets a
	// window of a few ms (measured on Mac17,9), so the value itself cannot be compared with ioreg's.
	const accelerators=(execFileSync('/usr/sbin/ioreg',['-r','-c','IOAccelerator','-d','1','-w','0'],{encoding:'utf8'}).match(/"Device Utilization %"=[0-9]+/g)??[]).length,gpu=row('gpu-usage');
	t.diagnostic(`${accelerators} accelerator(s) report Device Utilization %; GPU usage ${gpu?.value}`);
	if(accelerators===1){assert.deepEqual([gpu.label,gpu.group,gpu.kind,gpu.unit,gpu.valid],['GPU usage','GPU','usage','%',true]);assert.ok(Number.isInteger(gpu.value)&&gpu.value>=0&&gpu.value<=100,String(gpu.value));}
	else assert.equal(gpu,undefined,'no row without exactly one reporting accelerator');
});
test('live battery charge matches pmset, and a Mac without a battery has no battery row',async t=>{
	const pmset=execFileSync('/usr/bin/pmset',['-g','batt'],{encoding:'utf8'}),internal=/InternalBattery-[0-9]+[^\n]*?([0-9]{1,3})%; ([A-Za-z ]+);/.exec(pmset);
	const session=production.open();let packet;try{packet=await session.read('health');}finally{session.close();}
	const row=key=>packet.rows.find(item=>item.key===key);t.diagnostic(pmset.trim().split('\n').at(-1).trim());
	if(!internal){for(const key of ['battery-cycles','battery-health','battery-charge','battery-time-to-empty','battery-time-to-full'])assert.equal(row(key),undefined,key);return;}
	// pmset writes "AC attached" with capitals when the battery is on the charger and not charging.
	// pmset rounds the same IOPowerSources percentage; the charge can step between the two reads.
	assert.equal(row('battery-charge').valid,true);assert.ok(Math.abs(row('battery-charge').value-Number(internal[1]))<=1,`${row('battery-charge').value} against pmset ${internal[1]}`);
	const estimate=/([0-9]+):([0-9]{2}) remaining/.exec(pmset),minutes=estimate?Number(estimate[1])*60+Number(estimate[2]):null,empty=row('battery-time-to-empty'),full=row('battery-time-to-full');
	// A time is a reading only in its own state: never to empty while charging or on the charger, never to full on battery.
	assert.ok(!(empty.valid&&full.valid),'one battery is not emptying and filling at once');
	if(internal[2]==='discharging'&&minutes!==null&&empty.valid)assert.ok(Math.abs(empty.value-minutes)<=5,`${empty.value} min against pmset ${minutes}`);
	if(internal[2]==='charging'&&minutes!==null&&full.valid)assert.ok(Math.abs(full.value-minutes)<=5,`${full.value} min against pmset ${minutes}`);
	if(internal[2]!=='discharging')assert.equal(empty.valid,false);if(internal[2]==='discharging')assert.equal(full.valid,false);
	for(const item of [empty,full])if(!item.valid)assert.deepEqual([Number.isNaN(item.value),item.code],[true,'HWMAC_VALUE'],item.key);
});
test('on the qualified Mac17,9 a warm system counter read stays a small part of the 25 ms acquisition budget',async t=>{
	// With GPU usage and the disk image check added, 200 warm reads took a median of 0.63 to 0.69 ms there, against 0.46 to 0.54 ms for 1.1.0.
	const PUBLIC_P50_LIMIT_MS=3,READS=21;const session=production.open(),durations=[];let model='';
	try{await session.read('public');for(let i=0;i<READS;i++){const packet=await session.read('public');model=packet.model;durations.push(packet.durationMs);await new Promise(resolve=>setTimeout(resolve,20));}}finally{session.close();}
	const median=[...durations].sort((a,b)=>a-b)[Math.floor(READS/2)];t.diagnostic(`${model}: public read median ${median.toFixed(3)} ms over ${READS} reads`);
	if(model!=='Mac17,9'){t.skip(`the ${PUBLIC_P50_LIMIT_MS} ms limit was measured on Mac17,9; this is ${model}`);return;}
	assert.ok(median<=PUBLIC_P50_LIMIT_MS,`median ${median} ms`);
});
test('type tags, arguments and idempotent close fail closed',()=>{
	const session=native.open();
	assert.throws(()=>session.read.call({},'smc'),{code:'HWMAC_RECEIVER'});assert.throws(()=>session.close.call({}),{code:'HWMAC_RECEIVER'});
	assert.throws(()=>session.read('public\0bad'),{code:'HWMAC_ARGUMENT'});assert.throws(()=>session.read('unknown'),{code:'HWMAC_ARGUMENT'});assert.throws(()=>session.read(42),{code:'HWMAC_ARGUMENT'});assert.throws(()=>native.open({}),{code:'HWMAC_ARGUMENT'});
	session.close();session.close();assert.throws(()=>session.read('public'),{code:'HWMAC_CLOSED'});
});
test('slow optional reads do not prevent public counters; replacement sessions cannot multiply pending jobs',async()=>{
	reset();native.configure({smc:{delayMs:200}});const first=native.open(),second=native.open();
	const slow=first.read('smc');const closed=assert.rejects(slow,{code:'HWMAC_CLOSED'});
	const quick=await first.read('public');assert.ok(quick.rows[0].valid);assert.throws(()=>second.read('smc'),{code:'HWMAC_BUSY'});
	first.close();assert.throws(()=>second.read('smc'),{code:'HWMAC_BUSY'});await closed;
	native.configure({smc:{delayMs:0}});assert.ok((await second.read('smc')).rows[0].valid);second.close();reset();
});
test('the health source is a third independent read slot with its own fixture row',async()=>{
	reset();const session=native.open();
	const packet=await session.read('health');assert.equal(packet.source,'health');assert.equal(packet.operation,'health.read');
	assert.deepEqual(packet.rows.map(r=>[r.key,r.label,r.group,r.kind,r.unit,r.value,r.valid,r.operation]),[['battery-cycles','Battery cycles','Battery','count','cycles',82,true,'health.read']]);
	native.configure({health:{delayMs:200}});const slow=session.read('health');assert.throws(()=>session.read('health'),{code:'HWMAC_BUSY'});
	const quick=await Promise.all([session.read('public'),session.read('smc')]);assert.ok(quick.every(item=>item.rows[0].valid),'a slow health read never holds the other sources');assert.equal((await slow).rows[0].valid,true);
	for(const name of ['Health','healthy','health\0','heal',''])assert.throws(()=>session.read(name),{code:'HWMAC_ARGUMENT'},JSON.stringify(name));
	session.close();reset();
});
test('the production health source names only public battery and drive rows and needs no privilege',async()=>{
	assert.notEqual(process.getuid(),0,'run as the logged-in user, never root');
	const session=production.open();let packet;try{packet=await session.read('health');}finally{session.close();}
	assert.equal(packet.source,'health');assert.equal(packet.error,0);assert.equal(packet.operation,'health.read');
	const allowed={'battery-cycles':['Battery cycles','Battery','count','cycles'],'battery-health':['Battery health','Battery','percent','%'],'battery-charge':['Battery charge','Battery','percent','%'],'battery-time-to-empty':['Time to empty','Battery','minutes','min'],'battery-time-to-full':['Time to full','Battery','minutes','min'],'ssd-temperature':['SSD SMART','Storage','temperature','°C']};
	assert.equal(new Set(packet.rows.map(row=>row.key)).size,packet.rows.length);
	for(const row of packet.rows){assert.deepEqual([row.label,row.group,row.kind,row.unit],allowed[row.key],row.key);if(row.valid)assert.ok(Number.isFinite(row.value)&&row.continuousMs<=packet.continuousMs,row.key);else assert.notEqual(row.error,0,row.key);}
	// The measured Mac17,9 has an internal battery and one SMART drive, and all three rows answered in every sample of the 1.0.2
	// 24-hour observation. Each value lies inside the range the provider accepts (src/mac/provider.ts KIND), the cycle count is a
	// whole number, and the drive inside the 10 to 120 C window the provider trusts for a whole-Mac temperature.
	if(packet.model!=='Mac17,9')return;
	const value=key=>packet.rows.find(row=>row.key===key&&row.valid)?.value;
	// The two times are readings only while macOS has an estimate for the state the battery is in, so their validity is checked against pmset below.
	assert.deepEqual(packet.rows.map(row=>row.key),['battery-cycles','battery-health','battery-charge','battery-time-to-empty','battery-time-to-full','ssd-temperature']);
	for(const key of ['battery-cycles','battery-health','battery-charge','ssd-temperature'])assert.equal(packet.rows.find(row=>row.key===key).valid,true,key);
	assert.ok(Number.isInteger(value('battery-cycles'))&&value('battery-cycles')>=0,String(value('battery-cycles')));
	assert.ok(value('battery-health')>0&&value('battery-health')<=200,String(value('battery-health')));
	assert.ok(value('ssd-temperature')>=10&&value('ssd-temperature')<=120,String(value('ssd-temperature')));
});
test('on the qualified Mac17,9 a health read stays a small part of the 25 ms acquisition budget',async t=>{
	// The drive is found among block storage devices; matching the SMART property over the whole registry took 2 to 9 ms there.
	// Reads are spaced as the provider spaces them (at least 1.5 s apart, shortened here): back-to-back reads are faster than real ones.
	const HEALTH_P50_LIMIT_MS=3,READS=11,SPACING_MS=200;const session=production.open(),durations=[];let model='';
	try{for(let i=0;i<READS;i++){const packet=await session.read('health');model=packet.model;durations.push(packet.durationMs);await new Promise(resolve=>setTimeout(resolve,SPACING_MS));}}finally{session.close();}
	const median=[...durations].sort((a,b)=>a-b)[Math.floor(READS/2)];t.diagnostic(`${model}: health read median ${median.toFixed(3)} ms over ${READS} reads`);
	if(model!=='Mac17,9'){t.skip(`the ${HEALTH_P50_LIMIT_MS} ms limit was measured on Mac17,9; this is ${model}`);return;}
	assert.ok(median<=HEALTH_P50_LIMIT_MS,`median ${median} ms`);
});
test('a delayed successful response retains its acquisition age',async()=>{
	reset();native.configure({smc:{delayMs:150}});const session=native.open();const before=native.now(),packet=await session.read('smc');session.close();
	assert.ok(packet.rows[0].continuousMs>=before);assert.ok(native.now()-packet.rows[0].continuousMs>=140);assert.equal(packet.code,'HWMAC_OK');reset();
});
test('every deterministic source fault reaches the caller without invented success',async()=>{
	for(let fault=1;fault<=5;fault++) {
		reset();native.configure({smc:{fault}});const session=native.open();const packet=await session.read('smc');session.close();
		if(fault===1)assert.equal(packet.error,10);if(fault===2)assert.ok(Number.isNaN(packet.rows[0].value));if(fault===3)assert.ok(packet.rows[0].value>1e20);if(fault===4)assert.equal(packet.fontAvailable,false);if(fault===5)assert.equal(packet.rows[0].valid,false);
	}
	reset();
});
test('environment teardown while work is queued/running retains resources until completion',async()=>{
	const worker=new Worker(`const {parentPort}=require('node:worker_threads');const n=require(${JSON.stringify(nativePath)});n.configure({smc:{delayMs:200}});const s=n.open();s.read('smc').catch(()=>{});parentPort.postMessage('queued');`,{eval:true});
	await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});
	const code=await worker.terminate();assert.equal(code,1);
});
test('10000 reads and 2000 open/close cycles remain inside explicit RSS and descriptor bounds',async()=>{
	reset();const fdCount=()=>execFileSync('/usr/sbin/lsof',['-nP','-p',String(process.pid),'-F','f'],{encoding:'utf8'}).split('\n').filter(line=>/^f[0-9]+/.test(line)).length;
	const session=native.open();for(let i=0;i<100;i++)await session.read('public');global.gc?.();
	const baseline={rss:process.memoryUsage().rss,fds:fdCount()};let peak=baseline.rss;
	for(let i=0;i<10000;i++){await session.read(['public','smc','health'][i%3]);if(i%100===0)peak=Math.max(peak,process.memoryUsage().rss);}
	session.close();for(let i=0;i<2000;i++){const s=native.open();s.close();}peak=Math.max(peak,process.memoryUsage().rss);global.gc?.();await new Promise(resolve=>setImmediate(resolve));global.gc?.();
	const final={rss:process.memoryUsage().rss,fds:fdCount()},record={architecture:process.arch,reads:10000,cycles:2000,baseline,sampledPeakRss:Math.max(peak,final.rss),lifetimePeakRss:process.resourceUsage().maxRSS*1024,final,bounds:{rssGrowth:64*1024*1024,descriptorGrowth:2}};
	fs.mkdirSync('build/native-test-results',{recursive:true});fs.writeFileSync(`build/native-test-results/hygiene-${arch}.json`,JSON.stringify(record,null,2)+'\n');
	assert.ok(final.rss-baseline.rss<=record.bounds.rssGrowth,JSON.stringify(record));assert.ok(final.fds-baseline.fds<=2,JSON.stringify(record));
});
