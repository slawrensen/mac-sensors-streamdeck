import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {MacProvider} from '../../src/mac/provider';
import type {NativeBridge,NativePacket,NativeRow,NativeSource} from '../../src/mac/native-api';
import {buildSensorTree} from '../../src/pi-protocol';
import type {PollerStatus} from '../../src/poller';

type CatalogRow={key:string;label:string;group:string;type:string;scope:string;variants?:string[]};
type Built={id:string;name:string;style:string;series:string[];labels:string[];group:{unit?:string}|null};
type StripModel={proposeScreens:(groups:unknown,options:{slots:number})=>Built[];proposeSplits:(groups:unknown,options:{slots:number})=>{id:string}[]};

/** The staged panel model, the bytes a Mac panel runs (scripts/stage-panels.mjs applies core-patches/panel-stage.json). */
function stagedStripModel():StripModel {
	const scope:{hwStripModel?:StripModel}={};
	for(const name of ['pi-model.js','pi-strip-model.js'])new Function('self',fs.readFileSync(`build/plugin/ui/${name}`,'utf8'))(scope);
	return scope.hwStripModel!;
}
const catalog=(JSON.parse(fs.readFileSync('native/hwmac/catalog.json','utf8')) as {rows:CatalogRow[]}).rows;
const collectors=fs.readFileSync('native/hwmac/collectors.c','utf8');
const nativeNamed=[...collectors.matchAll(/(?:system_value|new_row)\(packet, "([a-z0-9-]+)", "([^"]+)", "([A-Za-z]+)"(?:, "([a-z]+)", "([^"]+)")?/g)].map(([,key,label,group,kind,unit])=>({key:key!,label:label!,group:group!,kind:kind??'other',unit:unit??'B'}));
/** A value inside each kind's range: bytes for the counters, a percent, the normal pressure level, minutes and cycles. */
const fixtureValue=(kind:string):number=>kind==='other'?1e9:kind==='count'?1:50;
const isHealth=(key:string):boolean=>key.startsWith('battery')||key.startsWith('ssd');
const UNITS:Record<string,string>={temperature:'°C',fan:'RPM',voltage:'V',current:'A',power:'W'};
/** The SMC keys that answered on the measured Mac17,9 in 1.0.2, plus the battery gauge 1.1 adds. */
const answered=new Set([...(JSON.parse(fs.readFileSync('test/mac/fixtures/mac17-9-readings-1.0.2.json','utf8')) as {readings:{identity:string}[]}).readings.map(r=>/^mac:v1:smc:Mac17%2C9:([0-9a-f]{8}):/.exec(r.identity)?.[1]).filter((hex):hex is string=>hex!==undefined).map(hex=>Buffer.from(hex,'hex').toString('ascii')),'TG0B']);
const at=(continuousMs:number)=>({continuousMs,wallSeconds:1.7e9+continuousMs/1000,error:0,systemCode:0,valid:true});
const row=(key:string,label:string,group:string,kind:string,unit:string,value:number,time=1000):NativeRow=>({key,label,group,kind,unit,value,...at(time)});
function publicPacket(continuousMs:number,ticks:number,bytes:number):NativePacket {
	return {source:'public',rows:nativeNamed.filter(entry=>!isHealth(entry.key)).map(entry=>row(entry.key,entry.label,entry.group,entry.kind,entry.unit,fixtureValue(entry.kind),continuousMs)),continuousMs,awakeMs:continuousMs,wallSeconds:1.7e9+continuousMs/1000,durationMs:1,error:0,code:'HWMAC_OK',systemCode:0,operation:'fixture',model:'Mac17,9',chip:'t6050',cpu:'Apple M5 Pro',table:'m5',tableMeasured:true,appleSilicon:1,translated:0,translationError:0,fontAvailable:true,cpuValid:true,cpuTicks:[[ticks,0,ticks,0]],networkValid:true,networkIn:String(bytes),networkOut:String(bytes),networkMembers:'1',storageValid:true,storageRead:String(bytes),storageWrite:String(bytes),storageMembers:'1'} as NativePacket;
}
/** The measured Mac17,9's readings through the production provider, then the sensor list a panel receives. */
async function macSensorList():Promise<unknown> {
	const smcRows=catalog.filter(entry=>answered.has(entry.key)&&(['common','apple','Mac17,9'].includes(entry.scope)||(entry.scope==='m5'&&(!entry.variants||entry.variants.includes('pro'))))).map((entry,index)=>row(entry.key,entry.label,entry.group,entry.type,UNITS[entry.type]!,entry.type==='fan'?2000:40+index%20));
	const health=nativeNamed.filter(entry=>isHealth(entry.key)).map(entry=>row(entry.key,entry.label,entry.group,entry.kind,entry.unit,50));
	const pending=new Map<NativeSource,(packet:NativePacket)=>void>(),clock={now:0};
	const bridge:NativeBridge={getBuildInfo:()=>({protocol:1,napi:8,version:'test',sourceId:'test',arch:process.arch,platform:'darwin',testHooks:true}),now:()=>clock.now,open:()=>({read:(source)=>new Promise(resolve=>pending.set(source,resolve)),close:()=>{}})};
	const provider=new MacProvider(bridge,()=>{});
	const answer=async(source:NativeSource,packet:NativePacket)=>{pending.get(source)?.(packet);pending.delete(source);await new Promise(resolve=>setImmediate(resolve));};
	provider.read();await answer('public',publicPacket(0,10,1000));
	clock.now=1000;provider.read();await answer('public',publicPacket(1000,30,5000));
	await answer('smc',{...publicPacket(1000,0,0),source:'smc',rows:smcRows});
	await answer('health',{...publicPacket(1000,0,0),source:'health',rows:health});
	return buildSensorTree({state:'ok',snapshot:provider.current()!,source:'mac'} as PollerStatus).groups;
}

test('Build screens on the measured Mac17,9 proposes what its sensors fill, and Cooling shows only the speeds the fans turn at',async()=>{
	const groups=await macSensorList(),model=stagedStripModel();
	for(const slots of [4,6]){
		const screens=model.proposeScreens(groups,{slots});
		assert.deepEqual(screens.map(screen=>screen.id),['cpu','gpu','cpu-gpu','cooling','temps']);
		const byId=Object.fromEntries(screens.map(screen=>[screen.id,screen]));
		assert.deepEqual(byId.cpu!.labels,['CPU average','CPU usage'],'no CPU power key answers on the M5 Pro');
		assert.deepEqual(byId.gpu!.labels,['GPU region 1']);
		// A meter for each fan, never a target, minimum, maximum or Fan average.
		assert.deepEqual([byId.cooling!.style,byId.cooling!.labels],['meters',['Fan 1','Fan 2']]);
		assert.deepEqual([byId.temps!.style,byId.temps!.group?.unit],['ambient','°C']);
		// RAM usage is a percentage and GPU usage a load, so the two pairs that need them are offered: CPU and RAM usage, and Temperature and load.
		assert.deepEqual(model.proposeSplits(groups,{slots}).map(pair=>pair.id),['cpu-ram','cpu-gpu','temp-load','cpu-cooling']);
	}
});
