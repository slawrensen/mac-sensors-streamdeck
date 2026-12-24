import { SensorType, type Reading, type RestingPlace, type SensorSnapshot, type SensorSource } from '../hwinfo/types';
import type { SnapshotProvider } from '../hwinfo/provider';
import { NATIVE_SOURCES, type NativeBridge, type NativePacket, type NativeRow, type NativeSession, type NativeSource } from './native-api';
import { constants } from 'node:os';
import { MacSensorError } from './bridge';
/** How long a reading stays live after its own acquisition; past it the reading is removed, never shown as current. */
export const TTL_MS=15_000;
/** Shown while no reading is live yet, and again when every live reading lapsed before a full read completed. */
export const PENDING_MESSAGE='Readings appear after the first successful sample.';
/** Shortest offered Read every, and the target start of the rebaseline read counted from the first read's request, so CPU usage and rates appear this soon instead of one full interval later. */
const COUNTER_REBASELINE_MS=250;
/** Shortest counter window between two system counter reads. The kernel counts CPU time in 10 ms ticks (kern.clockrate hz 100), so 200 ms holds about twenty. The native read takes CPU ticks first, network and storage counters after its other system rows and its font check last, so the rebaseline read never starts sooner than this after the first read completed, and a read that would follow a kept sample by less than this reads only the SMC and, when due, health. At the 500 ms setting the regular tick keeps its read when the first read finishes within 100 ms. */
const MIN_COUNTER_WINDOW_MS=200;
/** sysctl.proc_translated is absent (ENOENT) on Intel Macs; Apple's Rosetta documentation treats that as a native process. */
const TRANSLATION_ABSENT_ERRNO=constants.errno.ENOENT;
/**
 * Shortest time between two health read requests. Battery cycles and health change over days and the SSD temperature over
 * seconds, and every read sends the drive one SMART command, so health is read about as often as TG Pro's 2 s default:
 * every second read at the 1 s default, with half a read of room for timer jitter. Far inside the TTL, so its readings stay live.
 */
export const HEALTH_MIN_SPACING_MS=1500;
/** Most that one gap between two finds of a blocked source counts toward its stuck notice: the longest Read every (POLL_INTERVAL_MAX_MS in poller.ts). */
const STUCK_STEP_CAP_MS=5000;
/** Native when the sysctl says 0 or does not exist; translated only on 1; anything else, including other errors, stays unknown. */
function translationOf(translated:number,translationError:number):ProviderFacts['translation'] {return translated===0||(translated<0&&translationError===TRANSLATION_ABSENT_ERRNO)?'native':translated===1?'translated':'unknown';}
const MAX_ESTIMATE_MINUTES=100*60;
const GROUPS:Record<string,number>={CPU:1,GPU:2,Memory:3,Storage:4,Network:5,Battery:6,Fans:7,System:8};
const KIND:Record<string,{type:SensorType;meaning:string;minimum:number;maximum:number}>={
	temperature:{type:SensorType.Temperature,meaning:'temp.v1',minimum:-50,maximum:150},
	voltage:{type:SensorType.Voltage,meaning:'voltage.v1',minimum:0,maximum:100},
	fan:{type:SensorType.Fan,meaning:'rpm.v1',minimum:0,maximum:30000},
	current:{type:SensorType.Current,meaning:'current.v1',minimum:-500,maximum:500},
	power:{type:SensorType.Power,meaning:'power.v1',minimum:-1000,maximum:2000},
	usage:{type:SensorType.Usage,meaning:'usage.v1',minimum:0,maximum:100},
	count:{type:SensorType.Other,meaning:'count.v1',minimum:0,maximum:Number.MAX_SAFE_INTEGER},
	// A new battery's nominal capacity can read a little above its design capacity; twice the design capacity is not a battery.
	percent:{type:SensorType.Other,meaning:'percent.v1',minimum:0,maximum:200},
	// A battery estimate in whole minutes; macOS shows it in hours and minutes, and 100 hours is past any Mac's battery.
	minutes:{type:SensorType.Other,meaning:'minutes.v1',minimum:0,maximum:MAX_ESTIMATE_MINUTES},
	other:{type:SensorType.Other,meaning:'other.v1',minimum:0,maximum:Number.MAX_SAFE_INTEGER}
};
/** Health rows: one internal battery and one internal drive per Mac, so the name alone identifies them, as system counters do. */
const HEALTH_KEYS=new Set(['battery-cycles','battery-health','battery-charge','battery-time-to-empty','battery-time-to-full','ssd-temperature']);
const SYSTEM_KEYS=new Set(['cpu-total','cpu-busiest','gpu-usage','memory-total','memory-used','memory-usage','memory-pressure','memory-free','memory-active','memory-inactive','memory-wired','memory-compressed','swap-used','disk-root-total','disk-root-available','network-receive','network-send','storage-read','storage-write']);
/** Most logical CPUs that each get a Core N usage row. A Mac with more keeps CPU usage and Busiest core, so the reading list stays one a person can scan. */
export const MAX_CORE_USAGE_ROWS=64;
/** Core N usage, N counting the kernel's logical CPUs from 1 (host_processor_info order). The number names no cluster and no SMC core sensor. */
const CORE_USAGE_KEY=/^cpu-core-([1-9][0-9]?)$/;
/** A reading this provider computes from other readings of one SMC packet. */
interface ComputedSpec { name:string; label:string; group:string; kind:'temperature'|'fan'; unit:string; reduce:'mean'|'max'; inputs:readonly string[]; }
/**
 * Mac17,9 core keys, as named in native/hwmac/catalog.json: Super core 1 to 6, then Perf core 1 to 12. Measured against TG Pro's
 * own log through a load swing, and by loading each CPU cluster alone: every Tp key warms with the super cores, the Tm keys are the performance cores.
 */
const M5_PRO_CORES=['Tp04','Tp0G','Tp0R','Tp0a','Tp0j','Tp0u','Tm04','Tm0G','Tm0R','Tm0a','Tm0j','Tm0u','Tm1Q','Tm1c','Tm1o','Tm21','Tm2D','Tm2P'] as const;
/**
 * TG Pro's whole-Mac set on Mac17,9: the cores, its four GPU regions, battery, airflow, trackpad, power, ports, wireless and SSD.
 * TG Pro averages three battery columns, Battery, Battery Gas Gauge and Battery Management Unit, and TB1T stands for all three, so it
 * counts three times. They are not one value: in TG Pro's logs Gas Gauge differs from Battery in 41,107 of 43,207 rows on 2026-09-03
 * and 365 of 25,137 on 2026-11-10, and Battery equals the higher of BMU and Battery Proximity in every row of both days. TB1T rounds
 * to all three in at least 98.6 % of 21,600 paired samples on 2026-11-10 and 11. Its 38th column, SSD (NAND I/O), equals its SMART drive column in 99.7 % of 24,882 rows on
 * 2026-11-10: Mac Sensors reads that value from the health source, and a computed reading uses one SMC read only.
 */
const M5_PRO_WHOLE_MAC=[...M5_PRO_CORES,'Tg08','Tg12','Tg29','Tg3B','TB1T','TB1T','TB1T','TB2T','TaLP','TaRF','TaTP','Ts0P','Ts1P','TCHP','TPSP','TaLT','TaRT','TW0P','TH0x'] as const;
/**
 * The two battery temperature sensors on Mac17,9. TG Pro's Battery column is the higher of its Battery Management Unit and Battery
 * Proximity columns in 4,932,673 of 4,932,674 rows of its logs from 2026-07-14 to 2026-11-10, and the higher of these two keys rounds
 * to that column in 21,600 of 21,600 paired samples on 2026-11-10 and 11. TG Pro reads the same sensors by two paths and changed
 * path once without a restart, so in the 1,200 samples before that the match was 98.9 %.
 */
const M5_PRO_BATTERY=['TB1T','TB2T'] as const;
/**
 * Computed readings exist only where their input set is qualified, as the native model tables are: a fixed
 * list of keys per model and chip, so a missing input can never quietly change what an average covers.
 * The mean of these 18 is within 1 °C of TG Pro's CPU Average in 94.7 % of 530 samples taken through CPU and GPU load swings, where it
 * logs whole degrees 2 seconds apart. Its Fan Average covers the two actual speeds. Fan target, minimum and maximum are never inputs.
 */
const COMPUTED_TABLES:ReadonlyArray<{model:string;chip:string;readings:readonly ComputedSpec[]}>=[{model:'Mac17,9',chip:'t6050',readings:[
	{name:'cpu-average',label:'CPU average',group:'CPU',kind:'temperature',unit:'°C',reduce:'mean',inputs:M5_PRO_CORES},
	{name:'cpu-hottest',label:'Hottest core',group:'CPU',kind:'temperature',unit:'°C',reduce:'max',inputs:M5_PRO_CORES},
	{name:'fan-average',label:'Fan average',group:'Fans',kind:'fan',unit:'RPM',reduce:'mean',inputs:['F0Ac','F1Ac']},
	{name:'battery-hottest',label:'Battery hottest',group:'Battery',kind:'temperature',unit:'°C',reduce:'max',inputs:M5_PRO_BATTERY},
	{name:'computer-average',label:'Mac average',group:'System',kind:'temperature',unit:'°C',reduce:'mean',inputs:M5_PRO_WHOLE_MAC},
	{name:'hottest-sensor',label:'Hottest sensor',group:'System',kind:'temperature',unit:'°C',reduce:'max',inputs:M5_PRO_WHOLE_MAC}
]}];
/**
 * How a chip family or model table names a CPU core temperature (native/hwmac/catalog.json; test/mac/provider.test.ts pins the match):
 * Super, Perf or Eff core N for a sensor named after one core, Super, Perf or Eff zone N for another sensor on that core cluster, and
 * CPU sensor N where neither is known. On a chip family table CPU average and Hottest core cover all of them.
 */
export const CORE_LABEL=/^(?:(?:Super|Perf|Eff) (?:core|zone)|CPU sensor) [1-9][0-9]?$/;
const FAN_SPEED_KEY=/^F[0-7]Ac$/;
/** On a Mac without a fixed list, a temperature counts toward a whole-Mac reading only inside this window: Stats drops a sensor that reads 0 and one above 110 °C, and treats a CPU sensor outside 10 to 120 °C as broken (Modules/Sensors/readers.swift). */
const WHOLE_MAC_TEMPERATURE_C=[10,120] as const;
/** A reading computed over whichever accepted rows of one SMC packet qualify; `least` is how many it needs to mean anything. */
interface AcceptedSpec { name:string; label:string; group:string; kind:'temperature'|'fan'; unit:string; reduce:'mean'|'max'; least:number; takes:(row:NativeRow)=>boolean; }
const isCore=(row:NativeRow):boolean=>row.kind==='temperature'&&row.unit==='°C'&&row.group==='CPU'&&CORE_LABEL.test(row.label);
const isFanSpeed=(row:NativeRow):boolean=>row.kind==='fan'&&FAN_SPEED_KEY.test(row.key);
const isMacTemperature=(row:NativeRow):boolean=>row.kind==='temperature'&&row.unit==='°C'&&row.value>=WHOLE_MAC_TEMPERATURE_C[0]&&row.value<=WHOLE_MAC_TEMPERATURE_C[1];
/** On a Mac whose model has no fixed input list, the rows a chip family table gives are not known ahead, so these cover what answered. */
const FAMILY_COMPUTED:readonly AcceptedSpec[]=[
	{name:'cpu-average',label:'CPU average',group:'CPU',kind:'temperature',unit:'°C',reduce:'mean',least:1,takes:isCore},
	{name:'cpu-hottest',label:'Hottest core',group:'CPU',kind:'temperature',unit:'°C',reduce:'max',least:1,takes:isCore}
];
/** Fan average needs two fans to say anything a Fan reading does not. Fan target, minimum and maximum are never inputs. */
const FAN_COMPUTED:readonly AcceptedSpec[]=[{name:'fan-average',label:'Fan average',group:'Fans',kind:'fan',unit:'RPM',reduce:'mean',least:2,takes:isFanSpeed}];
/** Every Mac without a fixed list. TG Pro's Computer Average rounds to the mean of its 38 temperature columns, 37 from the SMC and the SSD's SMART value, in 96.0 % of 24,882 log rows on Mac17,9 on 2026-11-10, and its other whole-Mac reading is the highest sensor. */
const WHOLE_MAC_COMPUTED:readonly AcceptedSpec[]=[
	{name:'computer-average',label:'Mac average',group:'System',kind:'temperature',unit:'°C',reduce:'mean',least:2,takes:isMacTemperature},
	{name:'hottest-sensor',label:'Hottest sensor',group:'System',kind:'temperature',unit:'°C',reduce:'max',least:2,takes:isMacTemperature}
];
type Reduced=Pick<ComputedSpec,'name'|'label'|'group'|'kind'|'unit'|'reduce'>;
function reduced(spec:Reduced,present:readonly NativeRow[]):NativeRow {
	const oldest=present.reduce((a,b)=>b.continuousMs<a.continuousMs?b:a);
	const value=spec.reduce==='max'?Math.max(...present.map(row=>row.value)):present.reduce((sum,row)=>sum+row.value,0)/present.length;
	return {key:spec.name,label:spec.label,group:spec.group,kind:spec.kind,unit:spec.unit,value,valid:Number.isFinite(value),continuousMs:oldest.continuousMs,wallSeconds:oldest.wallSeconds,error:0,systemCode:0};
}
function overAccepted(specs:readonly AcceptedSpec[],inputs:readonly NativeRow[]):NativeRow[] {
	const rows:NativeRow[]=[];
	for(const spec of specs){const present=inputs.filter(spec.takes);if(present.length>=spec.least)rows.push(reduced(spec,present));}
	return rows;
}
/**
 * Computed rows from the rows accepted out of one SMC packet, keyed by their SMC key. They are never computed from a
 * stale or failed value, and each is as old as its oldest input, so it expires no later than that input.
 *
 * On a model with a fixed input list, measured on this Mac's own core layout (measured: the packet's tableMeasured), a reading
 * is produced only when every input was accepted from that packet. The same model and chip with another core layout takes the
 * chip family path below, since its cores are not the ones the list names.
 * On any other Mac that reads a chip family table (familyTable true) the table lists a fixed set of core rows, which
 * of them a chip has is not known ahead, and a core can fail a read on its own, so CPU average and Hottest core
 * cover the per-core temperatures accepted from that packet, and are left out when none was. Fan average and the
 * whole-Mac readings likewise cover what was accepted on any Mac without a fixed list.
 */
export function computedRows(model:string,chip:string,inputs:ReadonlyMap<string,NativeRow>,familyTable=false,measured=false):NativeRow[] {
	const accepted=[...inputs.values()],table=measured?COMPUTED_TABLES.find(item=>item.model===model&&item.chip===chip):undefined;
	if(!table)return overAccepted([...(familyTable?FAMILY_COMPUTED:[]),...FAN_COMPUTED,...WHOLE_MAC_COMPUTED],accepted);
	const rows:NativeRow[]=[];
	for(const spec of table.readings) {
		const values=spec.inputs.map(key=>inputs.get(key));
		if(values.some(row=>row===undefined||row.kind!==spec.kind||row.unit!==spec.unit))continue;
		rows.push(reduced(spec,values as NativeRow[]));
	}
	return rows;
}
/** The SMC firmware status for a key this Mac's SMC does not have; such a key answers it to every key information request. */
const SMC_KEY_NOT_FOUND=0x84;
/** HWMAC_FIRMWARE in native/hwmac/addon.c: the SMC answered with a firmware status. */
const NATIVE_FIRMWARE_ERROR=5;
/** Native row error 13 in native/hwmac/collectors.c: the read worked and its answer was refused as no usable value (undecodable, out of range, a parked core's placeholder, a System total of 0 W). */
const NATIVE_REFUSED_ERROR=13;
/** collectors.c drive(): the SMART client would not open (11), as while another app reads the drive, or its read failed (3). */
const SSD_BUSY_ERRORS=new Set([3,11]);
/** The health rows macOS answers only at times, which the reader adds only on a Mac whose battery is present. Every other health row has a value at all times, so one without it stays missing. */
const RESTING_HEALTH_KEYS=new Set(['battery-time-to-empty','battery-time-to-full']);
/** How the saved keys of each source begin (measurementKey, computedKey), so a key is not called missing before its source has answered. */
const SOURCE_KEY_STARTS:Record<NativeSource,readonly string[]>={public:['mac:v1:system:'],smc:['mac:v1:smc:','mac:v1:computed:'],health:['mac:v1:health:']};
/** The same for the readings that compare two public reads (counterRows). */
const COUNTER_KEY_STARTS=['mac:v1:system:cpu-','mac:v1:system:network-','mac:v1:system:storage-'] as const;
/** Where this Mac's SMC rows come from: a model table measured on this model, chip and core layout, a chip family table not measured on this Mac, or the common keys only. */
export type SmcTableEvidence='measured'|'source'|'none';
/** Catalog keys of one SMC read by outcome, space separated: accepted, not on this Mac's SMC, and present but failed or out of range. Key names only, never values. */
export interface SmcKeyFacts { answered:string; absent:string; withheld:string; }
/** Minimum, maximum and running mean of one reading's accepted values since its row last appeared: every gap deletes the row, so it starts over. */
interface Session { min: number; max: number; mean: number; count: number; }
/**
 * source is the packet that produced the row, so a failed or expired read of it removes computed readings too. order is the row's place
 * in that packet, which is catalog order for SMC rows (the native reader walks native/hwmac/catalog.json in order), or in the computed list.
 */
interface Accepted { row: NativeRow; reading: Reading; source: NativeSource; session: Session; computed: boolean; order: number; }
/** A row its read has but got no value for: what an Accepted row needs to be named and put in its place in the list. */
interface RestingRow { label:string; unit:string; group:string; order:number; computed:boolean; }
/** Inside a group the list reads system counters, then computed readings, then the SMC in catalog order, then battery and drive health. */
const SOURCE_ORDER={public:0,computed:1,smc:2,health:3} as const;
const listOrder=(item:Pick<Accepted,'computed'|'source'>):number=>SOURCE_ORDER[item.computed?'computed':item.source];
export interface ProviderFacts { model:string;chip:string;cpu:string;cores:string;smcTable:string;smcTableEvidence:SmcTableEvidence;smcKeys:SmcKeyFacts;appleSilicon:boolean|null;translation:'native'|'translated'|'unknown';translationError:number;sourceRows:Record<NativeSource,number>;computedRows:number; sourceErrors:Partial<Record<NativeSource,{code:string;operation:string;systemCode:number}>>; }
export function encodeModel(model:string): string | null {
	if(!model||model.length>128||[...model].some(character=>character.charCodeAt(0)<32||character.charCodeAt(0)===127)||Buffer.from(model,'utf8').toString('utf8')!==model)return null;
	return [...Buffer.from(model,'utf8')].map(byte=>/[A-Za-z0-9._~-]/.test(String.fromCharCode(byte))?String.fromCharCode(byte):'%'+byte.toString(16).toUpperCase().padStart(2,'0')).join('');
}
/** encodeModel's answer for the last model seen: every SMC row of a packet, and every packet on one Mac, carries the same model, and encoding it per row was about half of the provider's per-read CPU and allocation (2026-10-17 review bench). */
let lastModel:{model:string;encoded:string|null}|null=null;
/**
 * Set once GPU usage has read above 0. Until then a 0 is withheld: on a Mac Studio M5 Ultra the accelerator reports 0 % at full load
 * (Stats issue 3812), and a reading that only ever says 0 is not a measurement. After one real value, 0 is an idle GPU, and that is a
 * fact about this Mac: it outlives the provider, which closes when a page without sensors shows for longer than the release grace.
 */
let gpuSeenBusy=false;
export function measurementKey(source:NativeSource,row:NativeRow,model:string):string|null {
	if(source==='public')return SYSTEM_KEYS.has(row.key)||CORE_USAGE_KEY.test(row.key)?`mac:v1:system:${row.key}`:null;
	if(source==='health'){const kind=KIND[row.kind];return HEALTH_KEYS.has(row.key)&&kind?`mac:v1:health:${row.key}:${kind.meaning}`:null;}
	if(lastModel===null||lastModel.model!==model)lastModel={model,encoded:encodeModel(model)};
	const encoded=lastModel.encoded,kind=KIND[row.kind];
	if(encoded===null||!/^[\x20-\x7e]{4}$/.test(row.key)||!kind)return null;
	return `mac:v1:smc:${encoded}:${Buffer.from(row.key,'ascii').toString('hex')}:${kind.meaning}`;
}
/** Computed readings depend on the model's input table, so their key carries the model like an SMC key does. */
export function computedKey(row:NativeRow,model:string):string|null {
	const encoded=encodeModel(model),kind=KIND[row.kind];
	return encoded!==null&&kind&&/^[a-z0-9-]{1,32}$/.test(row.key)?`mac:v1:computed:${encoded}:${row.key}:${kind.meaning}`:null;
}
function counter(value:string):bigint|null { if(!/^(0|[1-9][0-9]{0,19})$/.test(value))return null;const result=BigInt(value);return result<=18446744073709551615n?result:null; }
function derived(packet:NativePacket,key:string,label:string,group:string,kind:string,unit:string,value:number):NativeRow {
	return {key,label,group,kind,unit,value,valid:Number.isFinite(value),continuousMs:packet.continuousMs,wallSeconds:packet.wallSeconds,error:0,systemCode:0};
}
/** How far the two clocks of one read can drift apart between two reads while the Mac stays awake. */
const AWAKE_CLOCK_DRIFT_MS=50;
/** How long the Mac slept between two reads, by the clock that counts sleep against the one that does not. */
function asleepMs(previous:NativePacket,packet:NativePacket):number {
	return (packet.continuousMs-previous.continuousMs)-(packet.awakeMs-previous.awakeMs);
}
export function counterRows(previous:NativePacket|null,packet:NativePacket):NativeRow[] {
	if(!previous)return [];
	const seconds=(packet.continuousMs-previous.continuousMs)/1000;
	if(!(seconds>0)||!Number.isFinite(seconds)||!(Math.abs(asleepMs(previous,packet))<=AWAKE_CLOCK_DRIFT_MS))return [];
	const rows:NativeRow[]=[];
	if(packet.cpuValid&&previous.cpuValid&&packet.cpuTicks.length>0&&packet.cpuTicks.length===previous.cpuTicks.length) {
		let total=0,idle=0,valid=true;
		// Each logical CPU's own ticks and idle ticks over the window, for the per-core rows.
		const own:[total:number,idle:number][]=[];
		for(let cpu=0;cpu<packet.cpuTicks.length;cpu++) {
			const mine:[number,number]=[0,0];own.push(mine);
			for(let state=0;state<4;state++) {
				const next=packet.cpuTicks[cpu]?.[state],last=previous.cpuTicks[cpu]?.[state];
				if(next===undefined||last===undefined||!Number.isInteger(next)||!Number.isInteger(last)||next<last||next>0xffffffff||last<0){valid=false;continue;}
				const delta=next-last;total+=delta;mine[0]+=delta;if(state===2){idle+=delta;mine[1]+=delta;}
			}
		}
		if(valid&&total>0) {
			rows.push(derived(packet,'cpu-total','CPU usage','CPU','usage','%',100*(total-idle)/total));
			// A CPU with no tick of its own in the window has no usage to state, so its row has no value (it rests, accept) and cannot be the busiest.
			const shares=own.map(([ticks,idleTicks])=>ticks>0?100*(ticks-idleTicks)/ticks:null),known=shares.filter((share):share is number=>share!==null);
			if(known.length>0)rows.push(derived(packet,'cpu-busiest','Busiest core','CPU','usage','%',Math.max(...known)));
			if(shares.length<=MAX_CORE_USAGE_ROWS)shares.forEach((share,cpu)=>rows.push(derived(packet,`cpu-core-${cpu+1}`,`Core ${cpu+1} usage`,'CPU','usage','%',share??NaN)));
		}
	}
	for(const [valid,oldValid,membership,oldMembership,fields] of [
		[packet.networkValid,previous.networkValid,packet.networkMembers,previous.networkMembers,[['network-receive','Network in','Network',packet.networkIn,previous.networkIn],['network-send','Network out','Network',packet.networkOut,previous.networkOut]]],
		[packet.storageValid,previous.storageValid,packet.storageMembers,previous.storageMembers,[['storage-read','Storage read','Storage',packet.storageRead,previous.storageRead],['storage-write','Storage write','Storage',packet.storageWrite,previous.storageWrite]]]
	] as const) {
		if(!valid||!oldValid||membership!==oldMembership||counter(membership)===null)continue;
		const parsed=fields.map(([key,label,group,next,last])=>({key,label,group,next:counter(next),last:counter(last)}));
		if(parsed.some(item=>item.next===null||item.last===null||item.next<item.last))continue;
		for(const item of parsed)rows.push(derived(packet,item.key,item.label,item.group,'other','B/s',Number(item.next!-item.last!)/seconds));
	}
	return rows;
}
export class MacProvider implements SnapshotProvider {
	readonly source='mac' as const;
	private readonly session:NativeSession;
	private readonly startedAt:number;
	private closed=false;
	private readonly rows=new Map<string,Accepted>();
	/** Per source, the readings its newest read has but got no value for, by saved key, and when it was read: they rest as long as a row of that read would live. */
	private readonly resting=new Map<NativeSource,{at:number;rows:ReadonlyMap<string,RestingRow>}>();
	private readonly pending=new Set<NativeSource>();
	private readonly retries=new Map<NativeSource,NodeJS.Timeout>();
	private readonly seenNotices=new Set<string>();
	private noticesQueue:string[]=[];
	private previousPublic:NativePacket|null=null;
	/** The pending counter rebaseline read; a tick read that comes first replaces it. */
	private rebaseline:NodeJS.Timeout|null=null;
	/** Set once the rebaseline is armed, so a generation gets at most one extra read even after a public failure resets the baseline. */
	private rebaselined=false;
	/** When the newest public read was requested: read() keeps the next one MIN_COUNTER_WINDOW_MS away, and the rebaseline delay counts from it. */
	private publicRequestedAt:number|null=null;
	/** When the last health read was requested; the next read asks health again only HEALTH_MIN_SPACING_MS later. */
	private healthRequestedAt:number|null=null;
	/** When each source's newest read was requested. */
	private readonly requestedAt=new Map<NativeSource,number>();
	/** When this provider found its last current row expired; null while a row is current, and when the rows went another way (a failed read, a clock fault). */
	private lapsedAt:number|null=null;
	/** Per source, how long reads have found it unable to start (still out, or the addon busy) and when that was last seen. */
	private readonly blocked=new Map<NativeSource,{seenAt:number;ms:number}>();
	private fontKnown=false;
	private fontAvailable=false;
	private readonly completed=new Set<NativeSource>();
	/** How the saved keys begin whose value is one read away, and since when: the counter readings from the start and after every lost baseline (a sleep, a failed read, a changed set of interfaces), and every system reading once its read outlived a sleep. */
	private readonly waits=new Map<string,number>();
	/** When a source's last row expired with no read of its own hung: its readings are on their way with the next answer, not missing. */
	private readonly lapses=new Map<NativeSource,number>();
	/** The SSD row kept through a blocked SMART read, and when its source last answered: when it runs out then, that source is no lapse. */
	private heldRow:{key:string;at:number}|null=null;
	private observation=0;
	private valueRevision=0;
	private freshnessRevision=0;
	private snapshot:SensorSnapshot|null=null;
	private dirty=true;
	private catalogDirty=true;
	private catalogRevision=0;
	private factsValue:ProviderFacts={model:'unknown',chip:'unknown',cpu:'unknown',cores:'',smcTable:'',smcTableEvidence:'none',smcKeys:{answered:'',absent:'',withheld:''},appleSilicon:null,translation:'unknown',translationError:0,sourceRows:{public:0,smc:0,health:0},computedRows:0,sourceErrors:{}};
	constructor(private readonly native:NativeBridge,private readonly ready:()=>void,private readonly report:(facts:ProviderFacts)=>void=()=>{}) {this.startedAt=native.now();for(const start of COUNTER_KEY_STARTS)this.waits.set(start,this.startedAt);this.session=native.open();}
	facts():ProviderFacts{return structuredClone(this.factsValue);}
	/** Reads requested and not yet settled; the poller publishes a read once none remain. */
	inFlight():number{return this.closed?0:this.pending.size;}
	/** The reads' own monotonic clock in ms, so the poller can tell how long a read's sources settle apart. */
	now():number{return this.closed?NaN:this.native.now();}
	notices():string[]{const messages=this.noticesQueue;this.noticesQueue=[];return messages;}
	private notice(message:string):void {if(this.seenNotices.has(message))return;if(this.seenNotices.size>=32)return;this.seenNotices.add(message);this.noticesQueue.push(message);}
	/** Replaces what rests in one source, and publishes only when that changes what a face or the panel's list says. */
	private rest(source:NativeSource,rows:ReadonlyMap<string,RestingRow>,at:number):void {
		const before=this.resting.get(source)?.rows??new Map<string,RestingRow>();
		if(rows.size)this.resting.set(source,{at,rows});else this.resting.delete(source);
		if(before.size!==rows.size||[...rows].some(([key,row])=>before.get(key)?.label!==row.label)){this.dirty=true;this.catalogDirty=true;}
	}
	/** Removes every row past the TTL, or acquired after `now`, and what rests by the same rule. The moment that leaves no row is the lapse awaitingLapse() counts from. */
	private expire(now:number):void {
		if(!Number.isFinite(now))return;
		for(const [source,{at}] of this.resting)if(now-at>=TTL_MS||now<at)this.rest(source,new Map(),at);
		if(!this.rows.size)return;
		const lost=new Set<NativeSource>();
		for(const [key,item] of this.rows)if(now-item.row.continuousMs>=TTL_MS||now<item.row.continuousMs){this.rows.delete(key);if(key!==this.heldRow?.key||now-this.heldRow.at>=TTL_MS)lost.add(item.source);this.dirty=true;this.catalogDirty=true;}
		for(const item of this.rows.values())lost.delete(item.source);
		// A read asked less than TTL_MS ago and still out was hung while the Mac was awake: that source stopped.
		for(const source of lost)if(!(this.pending.has(source)&&now-(this.requestedAt.get(source)??-Infinity)<TTL_MS))this.lapses.set(source,now);
		if(!this.rows.size)this.lapsedAt=now;
	}
	/**
	 * Whether an empty row set is only a lapse that reads can still end, so the status is pending, whoever asks first: the rows
	 * were found expired less than TTL_MS ago, and some source has a read out or has not been asked since. A read asked less than
	 * TTL_MS before the lapse and still out was hung while the Mac was awake (awake, the newest row's own source was asked again
	 * after that row): that is a source that stopped, never a wait, and it stays one when the hung read settles late.
	 */
	private awaitingLapse(now:number):boolean {
		const lapsed=this.lapsedAt;
		if(lapsed===null||!(now-lapsed<TTL_MS))return false;
		let open=false;
		for(const source of NATIVE_SOURCES) {
			const at=this.requestedAt.get(source)??-Infinity,out=this.pending.has(source);
			if(out&&at<lapsed&&lapsed-at<TTL_MS){this.lapsedAt=null;return false;}
			if(out||at<lapsed)open=true;
		}
		return open;
	}
	private removeSource(source:NativeSource):void {this.lapses.delete(source);this.rest(source,new Map(),0);for(const [key,item] of this.rows)if(item.source===source){this.rows.delete(key);this.dirty=true;this.catalogDirty=true;}}
	private accept(source:NativeSource,packet:NativePacket):void {
		if(this.closed)return;
		this.completed.add(source);
		// The addon names the error and the operation that failed (addon.c source_error_code), so the report carries its words.
		if(packet.error!==0)this.factsValue.sourceErrors[source]={code:packet.code,operation:packet.operation,systemCode:packet.systemCode};
		else delete this.factsValue.sourceErrors[source];
		const now=this.native.now();
		// A read that settles after a long sleep can land before current() has expired the rows it would continue: expire them first, so a gap always starts a new session.
		this.expire(now);
		if(packet.source!==source||packet.error!==0||!Number.isFinite(now)||!Number.isFinite(packet.continuousMs)||packet.continuousMs>now||now-packet.continuousMs>=TTL_MS||packet.rows.length>128){this.removeSource(source);if(source==='public')this.losePublic(packet.source===source&&packet.error===0&&now-packet.continuousMs>=TTL_MS?now:null);if(source==='smc')this.factsValue.smcKeys={answered:'',absent:'',withheld:''};if(packet.source===source&&packet.error===0&&now-packet.continuousMs>=TTL_MS)this.lapses.set(source,now);this.notice(`${source} readings unavailable; other sources continue.`);return;}
		this.lapses.delete(source);
		if(source==='public'){this.fontKnown=true;this.fontAvailable=packet.fontAvailable===true;}
		if(source==='public'&&packet.rows.some(row=>row.key==='gpu-usage'&&row.valid&&row.value>0))gpuSeenBusy=true;
		const rows=[...(gpuSeenBusy?packet.rows:packet.rows.filter(row=>row.key!=='gpu-usage')),...(source==='public'?counterRows(this.previousPublic,packet):[])];
		if(source==='public'){
			if(this.previousPublic===null&&!this.rebaselined)this.armRebaseline(now);
		}
		// One key per row, shared by the duplicate count and the acceptance pass.
		const keys=rows.map(row=>measurementKey(source,row,packet.model));
		if(source==='public')this.countFrom(packet,keys,now);
		const counts=new Map<string,number>();
		for(const key of keys)if(key)counts.set(key,(counts.get(key)??0)+1);
		const accepted=new Map<string,Accepted>(),inputs=new Map<string,NativeRow>();
		const computed=(from:ReadonlyMap<string,NativeRow>):NativeRow[]=>computedRows(packet.model,packet.chip,from,Boolean(packet.table),packet.tableMeasured===true);
		for(let index=0;index<rows.length;index++){const key=keys[index];if(key&&counts.get(key)===1)this.admit(key,rows[index]!,source,now,false,index,accepted);}
		// The Mac slept in the middle of this read: what it read before the sleep is too old to show, and the next read brings it.
		if(rows.some(row=>row.valid&&now-row.continuousMs>=TTL_MS))this.lapses.set(source,now);
		// Computed readings see only what this packet just had accepted, never a row kept from an earlier read.
		if(source==='smc'){
			for(const item of accepted.values())inputs.set(item.row.key,item.row);
			computed(inputs).forEach((row,index)=>{const key=computedKey(row,packet.model);if(key)this.admit(key,row,source,now,true,index,accepted);});
		}
		// Another app reading the drive makes one SMART read fail. The last temperature stays, at its own age, until its TTL ends, so the key keeps its face and its statistics.
		const held=source==='health'?rows.findIndex(row=>row.key==='ssd-temperature'&&!row.valid&&SSD_BUSY_ERRORS.has(row.error)):-1,heldKey=held<0?null:keys[held];
		if(source==='health')this.heldRow=heldKey?{key:heldKey,at:packet.continuousMs}:null;
		for(const [key,item] of this.rows)if(item.source===source&&key!==heldKey&&!accepted.has(key)){this.rows.delete(key);this.dirty=true;this.catalogDirty=true;}
		for(const [key,item] of accepted)this.rows.set(key,item);
		if(this.rows.size)this.lapsedAt=null;
		const resting=new Map<string,RestingRow>();
		for(let index=0;index<rows.length;index++) {
			const row=rows[index]!,key=keys[index];
			if(!key||accepted.has(key))continue;
			const refused=!row.valid&&row.error===NATIVE_REFUSED_ERROR;
			// An estimate admit() refused as past MAX_ESTIMATE_MINUTES is no estimate either.
			// The one public row that rests here is a CPU with no tick in the window (counterRows).
			if(source==='smc'?refused:source==='health'?RESTING_HEALTH_KEYS.has(row.key)&&(refused||row.valid):CORE_USAGE_KEY.test(row.key)&&!row.valid){
				resting.set(key,{label:row.label,unit:row.unit,group:row.group,order:index,computed:false});
				inputs.set(row.key,{...row,value:WHOLE_MAC_TEMPERATURE_C[0],valid:true});
			}
		}
		// With a stand-in value for every resting input, a computed reading that appears now is missing only because of them, so it rests too. No stand-in is ever published.
		if(source==='smc'&&resting.size)computed(inputs).forEach((row,index)=>{const key=computedKey(row,packet.model);if(key&&!accepted.has(key))resting.set(key,{label:row.label,unit:row.unit,group:row.group,order:index,computed:true});});
		// GPU usage withheld above: macOS answered, with a 0 that is no measurement yet.
		const gpu=source==='public'?packet.rows.findIndex(row=>row.key==='gpu-usage'&&row.valid&&row.value===0):-1,gpuKey=gpu<0?null:measurementKey(source,packet.rows[gpu]!,packet.model);
		if(gpuKey&&!accepted.has(gpuKey))resting.set(gpuKey,{label:packet.rows[gpu]!.label,unit:packet.rows[gpu]!.unit,group:packet.rows[gpu]!.group,order:gpu,computed:false});
		this.rest(source,resting,packet.continuousMs);
		const evidence:SmcTableEvidence=packet.tableMeasured===true?'measured':packet.table?'source':'none';
		let smcKeys=this.factsValue.smcKeys;
		if(source==='smc') {
			const answered:string[]=[],absent:string[]=[],withheld:string[]=[];
			for(let index=0;index<packet.rows.length;index++) {
				const row=packet.rows[index]!,key=keys[index];
				if(key&&accepted.has(key))answered.push(row.key);
				else if(row.error===NATIVE_FIRMWARE_ERROR&&row.firmwareCode===SMC_KEY_NOT_FOUND&&row.operation==='smc.keyInfo')absent.push(row.key);
				else withheld.push(row.key);
			}
			smcKeys={answered:answered.join(' '),absent:absent.join(' '),withheld:withheld.join(' ')};
		}
		this.factsValue={model:packet.model||'unknown',chip:packet.chip||'unknown',cpu:packet.cpu||'unknown',cores:(packet.perfCores??[]).join(' '),smcTable:packet.table||'',smcTableEvidence:evidence,smcKeys,appleSilicon:packet.appleSilicon<0?null:packet.appleSilicon===1,translation:translationOf(packet.translated,packet.translationError),translationError:packet.translationError,sourceErrors:this.factsValue.sourceErrors,sourceRows:this.factsValue.sourceRows,computedRows:this.factsValue.computedRows};
		if(packet.translated===1)this.notice('Node is running under translation; sensor interfaces follow the detected hardware.');
		if(source==='smc'&&evidence==='source')this.notice(`This Mac reads the ${packet.table} chip family sensor table, which has not been measured on this Mac.`);
		if(source==='smc'&&evidence==='none')this.notice('This model uses common typed sensors; its generation-specific catalog is not qualified.');
		this.rebuild();
	}
	/** Drops the counter baseline with its read. A read that failed has nothing on its way; one only too old by `late` was asked before a sleep, so the next one brings every system reading back. */
	private losePublic(late:number|null):void {
		this.previousPublic=null;this.waits.clear();
		if(late!==null)for(const start of SOURCE_KEY_STARTS.public)this.waits.set(start,late);
	}
	/** Makes `packet` the counter baseline. Counters it reads but gives no rate for had no usable baseline, so the next read brings them: they are waited for, not missing. A packet that lost the baseline itself starts that wait again, so a Mac that sleeps after every single read never runs it out; counters that give no rate for another reason keep the time their wait began. */
	private countFrom(packet:NativePacket,keys:readonly (string|null)[],now:number):void {
		const first=this.previousPublic===null,slept=this.previousPublic!==null&&asleepMs(this.previousPublic,packet)>AWAKE_CLOCK_DRIFT_MS,lost=first||slept,valid=[packet.cpuValid,packet.networkValid,packet.storageValid];
		this.previousPublic=packet;
		// The Mac slept since the last public read: a source with a read still out and nothing to show waits for that read, however old it is.
		if(slept)for(const source of this.pending)if(source!=='public'&&![...this.rows.values()].some(item=>item.source===source))this.lapses.set(source,now);
		for(const start of SOURCE_KEY_STARTS.public)this.waits.delete(start);
		COUNTER_KEY_STARTS.forEach((start,index)=>{
			if(!valid[index]&&!first||keys.some(key=>key?.startsWith(start)))this.waits.delete(start);
			else if(lost||!this.waits.has(start))this.waits.set(start,now);
		});
	}
	/** Accepts one keyed row of the current packet into `accepted` when it is valid, in range and inside the TTL; anything else is withheld. */
	private admit(key:string,row:NativeRow,source:NativeSource,now:number,computed:boolean,order:number,accepted:Map<string,Accepted>):void {
		const kind=KIND[row.kind];
		if(!kind||!row.valid||!Number.isFinite(row.value)||row.value<kind.minimum||row.value>kind.maximum||!Number.isFinite(row.continuousMs)||row.continuousMs<0||row.continuousMs>now||now-row.continuousMs>=TTL_MS||!Number.isFinite(row.wallSeconds))return;
		const previous=this.rows.get(key);
		// macOS reports current values only, so the session statistics are this provider's own: a unit or kind change starts them over.
		const prior=previous&&previous.reading.unit===row.unit&&previous.reading.type===kind.type?previous.session:null;
		const count=(prior?.count??0)+1,session:Session={min:Math.min(prior?.min??row.value,row.value),max:Math.max(prior?.max??row.value,row.value),mean:prior?prior.mean+(row.value-prior.mean)/count:row.value,count};
		const reading:Reading={key,type:kind.type,sensorIndex:0,id:0,label:row.label,unit:row.unit,value:row.value,valueMin:session.min,valueMax:session.max,valueAvg:session.mean,statistics:'producer',observationTime:row.continuousMs,observationRevision:++this.observation};
		if(previous&&previous.reading.value!==reading.value)this.freshnessRevision++;
		const changedCatalog=!previous||previous.reading.unit!==reading.unit||previous.reading.type!==reading.type||previous.reading.label!==reading.label||previous.row.group!==row.group||previous.order!==order;
		if(changedCatalog)this.catalogDirty=true;
		// A repeated value cannot move the minimum or maximum, but it can move the mean, which an AVG face shows.
		if(changedCatalog||previous?.reading.value!==reading.value||previous.reading.valueAvg!==reading.valueAvg)this.dirty=true;
		accepted.set(key,{row,reading,source,session,computed,order});
	}
	/**
	 * Once per generation: the first accepted public packet only sets the counter baseline, so read public again
	 * COUNTER_REBASELINE_MS after its request, never sooner than MIN_COUNTER_WINDOW_MS after it completed (now).
	 * A missing or non-finite request time leaves the full delay.
	 */
	private armRebaseline(now:number):void {
		this.rebaselined=true;
		const sinceRequest=now-(this.publicRequestedAt??NaN),elapsed=Number.isFinite(sinceRequest)?Math.max(0,sinceRequest):0;
		this.rebaseline=setTimeout(()=>{this.rebaseline=null;this.expire(this.native.now());this.request('public');},Math.max(MIN_COUNTER_WINDOW_MS,COUNTER_REBASELINE_MS-elapsed)).unref();
	}
	/**
	 * A read found this source unable to start. A gap between two such finds counts for at most STUCK_STEP_CAP_MS, so a sleep
	 * with a read in flight (the clock counts sleep) raises nothing; TTL_MS of it raises one log notice per generation.
	 */
	private noteBlocked(source:NativeSource):void {
		const now=this.native.now(),state=this.blocked.get(source);
		if(!state){this.blocked.set(source,{seenAt:now,ms:0});return;}
		const step=now-state.seenAt;if(step>0)state.ms+=Math.min(step,STUCK_STEP_CAP_MS);
		if(Number.isFinite(now))state.seenAt=now;
		if(state.ms>=TTL_MS)this.notice(`${source} read has not returned for ${TTL_MS/1000} seconds; its readings return when it does.`);
	}
	private request(source:NativeSource):void {
		if(this.closed||this.retries.has(source))return;
		if(this.pending.has(source)){this.noteBlocked(source);return;}
		try {
			// One clock call per request: the stamps of one read agree.
			const promise=this.session.read(source),at=this.native.now();this.pending.add(source);this.requestedAt.set(source,at);this.blocked.set(source,{seenAt:at,ms:0});if(source==='public')this.publicRequestedAt=at;if(source==='health')this.healthRequestedAt=at;
			void promise.then(packet=>{if(!this.closed)this.accept(source,packet);}).catch(()=>{if(!this.closed){this.completed.add(source);this.removeSource(source);if(source==='public')this.losePublic(null);this.notice(`${source} read failed; retrying.`);}}).finally(()=>{this.pending.delete(source);if(!this.closed)this.ready();}).catch(()=>{if(!this.closed)this.notice('A sensor update could not be delivered.');});
		} catch(error) {
			if((error as {code?:string}).code==='HWMAC_BUSY') {
				const retry=setTimeout(()=>{this.retries.delete(source);this.request(source);},250).unref();this.retries.set(source,retry);this.noteBlocked(source);
			} else {this.completed.add(source);this.removeSource(source);this.notice(`${source} could not start; retrying.`);}
		}
	}
	read():SensorSnapshot|null {
		if(this.closed)throw new MacSensorError('pending',PENDING_MESSAGE);
		// Rows that lapsed are found before the requests are stamped, so these reads count as asked after the lapse.
		this.expire(this.native.now());
		// Counters are only meaningful over a real window: two public reads a few ms apart give CPU usage and rates from almost no ticks or bytes.
		// So a read that would follow a kept sample too closely (Check again beside a tick, a tick beside the rebaseline read) keeps that sample,
		// and any other read replaces the pending rebaseline.
		if(!(this.previousPublic!==null&&this.native.now()-(this.publicRequestedAt??-Infinity)<MIN_COUNTER_WINDOW_MS)) {
			if(this.rebaseline){clearTimeout(this.rebaseline);this.rebaseline=null;}
			this.request('public');
		}
		this.request('smc');
		// A missing or non-finite clock asks health every read rather than never.
		if(!(this.native.now()-(this.healthRequestedAt??-Infinity)<HEALTH_MIN_SPACING_MS))this.request('health');
		return this.current();
	}
	/** How the saved keys begin whose value can still be on its way: for TTL_MS after the start, or after its wait began, at most, so a source that never answers does not hold a face. */
	private awaiting(now:number):string[] {
		const unanswered=now-this.startedAt<TTL_MS?NATIVE_SOURCES.filter(source=>!this.completed.has(source)):[];
		return [...new Set([...unanswered.flatMap(source=>SOURCE_KEY_STARTS[source]),...[...this.lapses].filter(([,since])=>now-since<TTL_MS).flatMap(([source])=>SOURCE_KEY_STARTS[source]),...[...this.waits].filter(([,since])=>now-since<TTL_MS).map(([start])=>start)])];
	}
	private rebuild():void {
		const awaiting=this.awaiting(this.native.now());
		if(awaiting.length!==(this.snapshot?.awaiting?.length??0))this.dirty=true;
		if(this.catalogDirty){this.catalogRevision++;this.catalogDirty=false;}
		this.factsValue.sourceRows={public:0,smc:0,health:0};this.factsValue.computedRows=0;for(const item of this.rows.values())if(item.computed)this.factsValue.computedRows++;else this.factsValue.sourceRows[item.source]++;
		this.report(this.facts());
		if(this.dirty){this.valueRevision++;this.dirty=false;}
		const groupOf=(group:string):string=>Object.hasOwn(GROUPS,group)?group:'System';
		const groups=[...new Set([...this.rows.values()].map(item=>groupOf(item.row.group)))].sort((a,b)=>GROUPS[a]!-GROUPS[b]!);
		const sensors:SensorSource[]=groups.map((name,index)=>({index,id:GROUPS[name]!,instance:0,name}));
		// Group, then source, then the row's own order, so numbered rows read 1, 2, 3; the identity only breaks a tie it never has.
		// A resting reading is sorted with them, so a dial on it knows its own place, and is listed apart.
		const ordered=[
			...[...this.rows].map(([key,item])=>({key,group:groupOf(item.row.group),rank:listOrder(item),order:item.order,reading:item.reading,label:item.reading.label})),
			...[...this.resting].flatMap(([source,{rows}])=>[...rows].map(([key,row])=>({key,group:groupOf(row.group),rank:listOrder({source,computed:row.computed}),order:row.order,reading:null,label:row.label,unit:row.unit})))
		].sort((a,b)=>GROUPS[a.group]!-GROUPS[b.group]!||a.rank-b.rank||a.order-b.order||a.key.localeCompare(b.key));
		const readings:Reading[]=[],resting=new Map<string,RestingPlace>();
		for(const item of ordered){const sensorIndex=groups.indexOf(item.group);if(item.reading)readings.push({...item.reading,sensorIndex});else resting.set(item.key,{name:item.label,unit:item.unit,sensorIndex,at:readings.length});}
		let latest:Accepted|undefined;for(const item of this.rows.values())if(!latest||item.row.continuousMs>latest.row.continuousMs)latest=item;
		this.snapshot={catalogRevision:this.catalogRevision,pollTime:latest?.row.wallSeconds??0,valueRevision:this.valueRevision,freshnessRevision:this.freshnessRevision,version:1,revision:1,sensors,readings,byKey:new Map(readings.map(reading=>[reading.key,reading])),resting,...(awaiting.length?{awaiting}:{})};
	}
	current():SensorSnapshot|null {
		if(this.closed)throw new MacSensorError('pending',PENDING_MESSAGE);
		const now=this.native.now();
		if(!Number.isFinite(now)){this.rows.clear();this.resting.clear();this.lapsedAt=null;this.dirty=true;this.catalogDirty=true;this.rebuild();throw new MacSensorError('source-error','The measurement clock is unavailable.');}
		this.expire(now);
		if(this.dirty||(this.snapshot&&this.awaiting(now).length!==(this.snapshot.awaiting?.length??0)))this.rebuild();
		if(this.fontKnown&&!this.fontAvailable)throw new MacSensorError('font-missing','macOS did not return Tahoma Bold.');
		if(!this.fontKnown&&this.completed.size<NATIVE_SOURCES.length){if(now-this.startedAt>=TTL_MS)throw new MacSensorError('busy','The first read has not finished after 15 seconds.');return null;}
		if(!this.fontKnown)throw new MacSensorError('source-error','No system counter read has succeeded, so the font check has not run.');
		// Rows that lapsed (a sleep longer than the TTL) are pending until the reads asked since settle, not a Mac without sensors.
		if(this.rows.size===0&&this.completed.size===NATIVE_SOURCES.length&&!this.awaitingLapse(now))throw new MacSensorError('no-readable-sensors','Every source answered, but no reading is current.');
		return this.rows.size?this.snapshot:null;
	}
	/** Ms until the next row expires, or until a lapse stops being a wait. No deadline while the clock is not finite: current() has already cleared the rows, and the interval tick rechecks, so a NaN clock cannot drive a 1 ms expiry loop. */
	untilExpiry():number|null {if(this.closed)return null;const now=this.native.now();if(!Number.isFinite(now))return null;if(!this.rows.size)return !this.fontKnown&&this.completed.size<NATIVE_SOURCES.length&&now-this.startedAt<TTL_MS?this.startedAt+TTL_MS-now:this.lapsedAt!==null&&this.awaitingLapse(now)?this.lapsedAt+TTL_MS-now:null;return Math.max(0,Math.min(...[...this.rows.values()].map(item=>item.row.continuousMs+TTL_MS-now),...[...this.resting.values()].map(item=>item.at+TTL_MS-now)));}
	age():number|null {if(this.closed||!this.rows.size)return null;const now=this.native.now();return Number.isFinite(now)?Math.max(...[...this.rows.values()].map(item=>now-item.row.continuousMs)):null;}
	close():void {if(this.closed)return;this.closed=true;for(const retry of this.retries.values())clearTimeout(retry);this.retries.clear();if(this.rebaseline)clearTimeout(this.rebaseline);this.rebaseline=null;this.rows.clear();this.resting.clear();this.snapshot=null;this.previousPublic=null;this.factsValue.sourceRows={public:0,smc:0,health:0};this.factsValue.computedRows=0;this.report(this.facts());this.session.close();}
}
