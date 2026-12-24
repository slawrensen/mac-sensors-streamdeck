// A joined strip with the Mac modules, for the tests of what it draws and for the documentation boards: the real StripController, scene, slicer and HistoryStore over
// fake dials and a fake clock.
import type {JsonValue} from '@elgato/utils';
import {deriveCapabilities} from '../../src/devices';
import {HistoryStore} from '../../src/history/store';
import {SensorType,type Reading,type SensorSnapshot} from '../../src/hwinfo/types';
import type {PollerStatus} from '../../src/poller';
import {StripController,type StripDialHandle,type StripHost} from '../../src/strip/controller';
import {MIN_FRAME_MS} from '../../src/strip/scheduler';

export type Row={key:string;label:string;unit:string;value:number};
const TYPES:Record<string,SensorType>={'°C':SensorType.Temperature,RPM:SensorType.Fan,W:SensorType.Power,A:SensorType.Current,V:SensorType.Voltage,'%':SensorType.Usage};
/** A sensor list of one group holding `rows`, in order. */
export function snapshotOf(rows:readonly Row[],pollTime=1):SensorSnapshot {
	const readings:Reading[]=rows.map((row,id)=>({key:row.key,type:TYPES[row.unit]??SensorType.Other,sensorIndex:0,id,label:row.label,unit:row.unit,value:row.value,valueMin:row.value,valueMax:row.value,valueAvg:row.value}));
	return {pollTime,version:1,revision:1,valueRevision:pollTime,sensors:[{index:0,id:0,instance:0,name:'CPU'}],readings,byKey:new Map(readings.map(reading=>[reading.key,reading]))};
}
/** Rows by name, each with a key and a value of its own. */
export const rowsOf=(labels:readonly string[],unit:string):Row[]=>labels.map((label,at)=>({key:`k:${label}`,label,unit,value:41.2+at*1.3}));
/** A longer past than five steady reads: how many reads, one a second, and each row's value at a read; and settings of the strip beside its pane. */
export type StripPast={reads?:number;valueAt?:(row:Row,read:number,reads:number)=>number;strip?:Record<string,unknown>};
export type StripPanel={slices:string[];words:string[];autoNames:string[]};
/** What a whole strip draws for `pane` after five reads of `rows`, on a + (4 dials) or a + XL (6), and then one more read that gives `next`. */
export function drawStrip(rows:readonly Row[],pane:Record<string,unknown>,dials:4|6,next?:SensorSnapshot,past:StripPast={}):StripPanel {
	let now=1_000_000,seq=0;
	const timers=new Map<number,{at:number;fn:()=>void}>();
	const clock={now:()=>now,setTimeout:(fn:()=>void,ms:number):unknown=>{timers.set(++seq,{at:now+Math.max(0,ms),fn});return seq;},clearTimeout:(id:unknown):void=>{timers.delete(id as number);}};
	const advance=(ms:number):void=>{
		const end=now+ms;
		for(;;) {
			const next=[...timers].filter(([,timer])=>timer.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;
			timers.delete(next[0]);now=Math.max(now,next[1].at);next[1].fn();
		}
		now=end;
	};
	const settings=new Map<string,Record<string,unknown>>(),history=new HistoryStore({now:()=>now}),panel:JsonValue[]=[],last:string[]=[];
	let status:PollerStatus={state:'ok',snapshot:snapshotOf(rows),source:'mac'};
	const host:StripHost={
		settingsOf:context=>settings.get(context),stored:(context,doc)=>settings.set(context,doc),claimChanged:()=>{},status:()=>status,
		history:{setInterest:(id,entries,options)=>history.setInterest(id,entries,options),dropInterest:id=>history.dropInterest(id),view:(key,window,width,at,linked)=>history.view(key,window,width,at,linked),refused:(key,window)=>history.refused(key,window),get revision(){return history.revision;}},
		panelContext:()=>'d0',sendToPanel:payload=>panel.push(payload)
	};
	const caps=deriveCapabilities(dials===4?{type:7,columns:4,rows:2}:{type:13,columns:9,rows:4});
	const controller=new StripController(host,{clock,capabilities:{get:()=>caps},mintId:()=>'0123456789abcdef0123456789abcdef'});
	const columns=Array.from({length:dials},(_,column)=>column);
	for(const column of columns) {
		const readingKey=rows[0]!.key,handle:StripDialHandle={id:`d${column}`,device:{id:'dev'},coordinates:{column,row:0},
			setFeedback:feedback=>{last[column]=decodeURIComponent(feedback.canvas.slice('data:image/svg+xml,'.length));return Promise.resolve();},setTriggerDescription:()=>Promise.resolve(),setSettings:()=>Promise.resolve()};
		settings.set(handle.id,{readingKey});controller.appear(handle,{readingKey});
	}
	controller.handlePi('d0',{event:'stripCreate',opId:'c',layout:'whole',columns,patch:[...Object.entries(past.strip??{}).map(([path,value])=>({op:'set',path,value})),...Object.entries(pane).map(([path,value])=>({op:'set',path:`panes.0.${path}`,value}))]} as never);
	const made=panel.find(payload=>(payload as {event?:string}).event==='stripEditResult') as {ok?:boolean}|undefined;
	if(made?.ok!==true)throw new Error(`the strip was not made: ${JSON.stringify(made)}`);
	const reads=past.reads??5,at=past.valueAt;
	for(let read=2;read<reads+2;read++) {
		advance(1000);
		const snapshot=snapshotOf(at===undefined?rows:rows.map(row=>({...row,value:at(row,read-2,reads)})),read);
		history.ingest({kind:'ok',at:now,snapshot,source:'mac',evidence:true,stampAdvanced:true,evidenceAgeMs:0});
		status={state:'ok',snapshot,source:'mac'};controller.onTick(status);
	}
	advance(MIN_FRAME_MS*3);
	if(next!==undefined) {
		advance(1000);history.ingest({kind:'ok',at:now,snapshot:next,source:'mac',evidence:true,stampAdvanced:true,evidenceAgeMs:0});
		status={state:'ok',snapshot:next,source:'mac'};controller.onTick(status);advance(MIN_FRAME_MS*3);
	}
	controller.handlePi('d0',{event:'stripGet',requestId:'r'} as never);
	const state=panel.filter(payload=>(payload as {event?:string}).event==='stripState').at(-1) as {group?:{screens?:{autoName:string}[]}}|undefined;
	const slices=columns.map(column=>last[column]??'');
	return {slices,words:slices.flatMap(svg=>[...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(match=>match[1]!)),autoNames:(state?.group?.screens??[]).map(screen=>screen.autoName)};
}
