// The readings a Mac's panels list, and the panel scripts they run, for the panel tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {MacProvider} from '../../src/mac/provider';
import type {NativeBridge,NativePacket,NativeRow,NativeSource} from '../../src/mac/native-api';
import {buildSensorTree} from '../../src/pi-protocol';
import type {PollerStatus} from '../../src/poller';
import {stagePanels} from '../../scripts/stage-panels.mjs';

export type CatalogRow={key:string;label:string;group:string;type:string;scope:string;variants?:string[]};
export type SensorGroups=ReturnType<typeof buildSensorTree>['groups'];

/** Every staged panel file's text, the bytes a Mac panel runs (scripts/stage-panels.mjs applies core-patches/panel-stage.json). */
export function staged():Record<string,string> {
	const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mac-panel-text-'));
	try {return Object.fromEntries(stagePanels(temp,'0.9.90.0-mac1').map(({file})=>[file,fs.readFileSync(path.join(temp,file),'utf8')]));}
	finally{fs.rmSync(temp,{recursive:true,force:true});}
}
/** The staged panel models, loaded as a panel loads them. */
export function stagedModels(text=staged()):{hwModel:Record<string,unknown>;hwStripModel:Record<string,unknown>} {
	const scope:Record<string,Record<string,unknown>>={};
	for(const name of ['pi-model.js','pi-strip-model.js'])new Function('self',text[name]!)(scope);
	return {hwModel:scope.hwModel!,hwStripModel:scope.hwStripModel!};
}
export const catalog=(JSON.parse(fs.readFileSync('native/hwmac/catalog.json','utf8')) as {rows:CatalogRow[]}).rows;
const collectors=fs.readFileSync('native/hwmac/collectors.c','utf8');
export const nativeNamed=[...collectors.matchAll(/(?:system_value|new_row)\(packet, "([a-z0-9-]+)", "([^"]+)", "([A-Za-z]+)"(?:, "([a-z]+)", "([^"]+)")?/g)].map(([,key,label,group,kind,unit])=>({key:key!,label:label!,group:group!,kind:kind??'other',unit:unit??'B'}));
/** A value inside each kind's range: bytes for the counters, a percent, the normal pressure level, minutes and cycles. */
const fixtureValue=(kind:string):number=>kind==='other'?1e9:kind==='count'?1:50;
const isHealth=(key:string):boolean=>key.startsWith('battery')||key.startsWith('ssd');
const UNITS:Record<string,string>={temperature:'°C',fan:'RPM',voltage:'V',current:'A',power:'W'};
/** The SMC keys that answered on the measured Mac17,9 in 1.0.2, plus the battery gauge 1.1 adds. */
const answered=new Set([...(JSON.parse(fs.readFileSync('test/mac/fixtures/mac17-9-readings-1.0.2.json','utf8')) as {readings:{identity:string}[]}).readings.map(r=>/^mac:v1:smc:Mac17%2C9:([0-9a-f]{8}):/.exec(r.identity)?.[1]).filter((hex):hex is string=>hex!==undefined).map(hex=>Buffer.from(hex,'hex').toString('ascii')),'TG0B']);
/** Logical CPUs of the measured Mac17,9. */
const CPUS=18;
const at=(continuousMs:number)=>({continuousMs,wallSeconds:1.7e9+continuousMs/1000,error:0,systemCode:0,valid:true});
const row=(key:string,label:string,group:string,kind:string,unit:string,value:number,time=1000):NativeRow=>({key,label,group,kind,unit,value,...at(time)});
function publicPacket(continuousMs:number,ticks:number,bytes:number):NativePacket {
	return {source:'public',rows:nativeNamed.filter(entry=>!isHealth(entry.key)).map(entry=>row(entry.key,entry.label,entry.group,entry.kind,entry.unit,fixtureValue(entry.kind),continuousMs)),continuousMs,awakeMs:continuousMs,wallSeconds:1.7e9+continuousMs/1000,durationMs:1,error:0,code:'HWMAC_OK',systemCode:0,operation:'fixture',model:'Mac17,9',chip:'t6050',cpu:'Apple M5 Pro',table:'m5',tableMeasured:true,appleSilicon:1,translated:0,translationError:0,fontAvailable:true,cpuValid:true,cpuTicks:Array.from({length:CPUS},()=>[ticks,0,ticks,0]),networkValid:true,networkIn:String(bytes),networkOut:String(bytes),networkMembers:'1',storageValid:true,storageRead:String(bytes),storageWrite:String(bytes),storageMembers:'1'} as NativePacket;
}
/** The measured Mac17,9's readings through the production provider, then the sensor list a panel receives. */
export async function macSensorList():Promise<SensorGroups> {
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
