// The boards of what joins or spans a whole deck: strip displays and the plugin's own backgrounds, drawn by the shipping code.
import {compose,type ReadingSettings} from '../../src/actions/sensor-reading';
import {poller} from '#platform/poller';
import {artPlace,DECK_PANELS,keyRect,paintArt,sliceRect,type PanelRect} from '../../src/ui/deck-art';
import {applyGlobalThemeSettings} from '../../src/ui/theme-store';
import {docsGlobals} from './mac-scenes';
import {drawStrip,snapshotOf,type Row} from './strip-rig';

/** One face of a board: its SVG and where it sits, in the pixels of the board part that holds it. */
export type FeatureFace={id:string;svg:string;rect:PanelRect};
export type FeaturePart={id:string;caption:string;w:number;h:number;faces:FeatureFace[]};
export type FeatureBoard={id:string;title:string;subtitle:string;columns:number;partW:number;parts:FeaturePart[]};
const smc=(name:string,meaning='temp'):string=>`mac:v1:smc:Mac17%2C9:${Buffer.from(name).toString('hex')}:${meaning}.v1`;
const row=(key:string,label:string,unit:string,value:number):Row=>({key,label,unit,value});
/** Illustrative values under the keys and names a Mac17,9 lists (test/mac/docs-assets.test.ts checks both). */
const SUPER_CORES=['Tp04','Tp0G','Tp0R','Tp0a','Tp0j','Tp0u'],CORES=[62.4,58.9,64.7,60.1,57.2,66.3].map((value,index)=>row(smc(SUPER_CORES[index]!),`Super core ${index+1}`,'°C',value));
const GPU=row(smc('Tg0U'),'GPU 1','°C',54.8),FAN=row(smc('F0Ac','rpm'),'Fan 1','RPM',1820),POWER=row(smc('PSTR','power'),'System total','W',38.6);
const HOTTEST=row('mac:v1:computed:Mac17%2C9:cpu-hottest:temp.v1','Hottest core','°C',66.3),AVERAGE=row('mac:v1:computed:Mac17%2C9:cpu-average:temp.v1','CPU average','°C',61.6);
const CPU=row('mac:v1:system:cpu-total','CPU usage','%',37.5),GPU_USAGE=row('mac:v1:system:gpu-usage','GPU usage','%',24),RAM=row('mac:v1:system:memory-usage','RAM usage','%',61.8),CHARGE=row('mac:v1:health:battery-charge:percent.v1','Battery charge','%',80);
/** Core 1 to 18 usage: a few busy cores over many quiet ones. */
const USAGES=Array.from({length:18},(_,index)=>row(`mac:v1:system:cpu-core-${index+1}`,`Core ${index+1} usage`,'%',index<6?64-index*7:22-(index%5)*3));
/** Every sample reading of the boards, for the check against the catalog. */
export const featureReadings:readonly Row[]=[...CORES,GPU,FAN,POWER,HOTTEST,AVERAGE,CPU,GPU_USAGE,RAM,CHARGE,...USAGES];
/** Five minutes of one read a second. */
const READS=300;
/** A fixed past for a row: slow swells and one busy stretch, no randomness, ending at the row's own value. */
function valueAt(from:Row,read:number,reads:number):number {
	const seed=[...from.label].reduce((sum,letter)=>(sum*31+letter.charCodeAt(0))%997,7),t=read/(reads-1),left=1-t;
	const busy=Math.exp(-(((t-.25-(seed%7)*.07)/.09)**2)),swell=Math.sin(t*(9+seed%5)+seed)*.6+Math.sin(t*(23+seed%11)+seed*2)*.3+Math.sin(t*61+seed)*.1;
	const reach=from.unit==='%'?1.1:from.unit==='°C'?.13:from.unit==='W'?.9:.45;
	if(from===CHARGE)return from.value-Math.round(left*3);
	const moved=from.value*(1+reach*(busy*.8+swell*.5)*Math.min(1,left*6));
	return from.unit==='%'?Math.min(100,Math.max(1,moved)):moved;
}
const PLUS=DECK_PANELS[7]!,PLUS_DIALS=4;
/** A whole strip of a Stream Deck +, as a board part of its own. */
function stripPart(id:string,caption:string,rows:readonly Row[],pane:Record<string,unknown>):FeaturePart {
	const {slices}=drawStrip(rows,pane,PLUS_DIALS,undefined,{reads:READS,valueAt,strip:{window:'5m',background:'theme'}});
	return {id,caption,w:PLUS.strip!.w,h:PLUS.strip!.h,faces:slices.map((svg,column)=>({id:`${id}-${column+1}`,svg,rect:{...sliceRect(PLUS,column)!,y:0}}))};
}
/** A Stream Deck + with one Background on every key and on its strip, each face at its published place. */
function skyPart(id:string,caption:string,theme:string,look:string):FeaturePart {
	const status={state:'ok',snapshot:snapshotOf([...CORES,GPU,FAN,POWER,CPU,RAM,CHARGE]),source:'mac'} as const,device={id:`docs-${id}`,type:7,columns:PLUS.columns,rows:PLUS.rows},faces:FeatureFace[]=[];
	const keys:ReadingSettings[]=[
		{readingKey:CORES[0]!.key,displayMode:'sparkline'},{readingKey:CPU.key,displayMode:'ring'},{readingKey:CORES[0]!.key,keyLayout:'dual',secondaryReadingKey:GPU.key},{readingKey:FAN.key},
		{readingKey:RAM.key,displayMode:'bar'},{readingKey:POWER.key},{readingKey:GPU.key,displayMode:'sparkline'},{readingKey:CHARGE.key,displayMode:'ring'}
	];
	for(const [index,settings] of keys.entries()) {
		const column=index%PLUS.columns,line=Math.floor(index/PLUS.columns),svg=compose({...settings,theme,keyBackground:look} as ReadingSettings,status,false,0);
		faces.push({id:`${id}-key-${index+1}`,svg:paintArt(svg,artPlace(device,{column,row:line},`${id}-${index}`,false)),rect:keyRect(PLUS,column,line)!});
	}
	const {slices}=drawStrip([CORES[0]!,GPU],{style:'trend',series:[{key:CORES[0]!.key},{key:GPU.key}]},PLUS_DIALS,undefined,{reads:READS,valueAt,strip:{window:'5m',theme,background:look}});
	for(const [column,svg] of slices.entries())faces.push({id:`${id}-dial-${column+1}`,svg:paintArt(svg,artPlace(device,{column,row:0},`${id}-dial-${column}`,true)),rect:sliceRect(PLUS,column)!});
	return {id,caption,w:PLUS.w,h:PLUS.h,faces};
}
/** Seeds the graphs under the keys, which read the poller's own history. */
function seedGraphs():void {
	const series=new Map([CORES[0]!,GPU].map(item=>[item.key,Array.from({length:36},(_,read)=>valueAt(item,READS-1-(35-read)*4,READS))]));
	poller.getSeries=key=>series.get(key)??[];
}
export function composeFeatureBoards():FeatureBoard[] {
	applyGlobalThemeSettings(docsGlobals);
	const seriesOf=poller.getSeries;
	try {
		seedGraphs();
		return [
			{id:'strip-display',title:'Strip display',subtitle:'The dials of a Stream Deck + joined into one graph. Six of the graphs it can draw, over five minutes.',columns:1,partW:1152,parts:[
				stripPart('strip-trend','Trend: two temperatures',[CORES[0]!,GPU],{style:'trend',series:[{key:CORES[0]!.key},{key:GPU.key}]}),
				stripPart('strip-lanes','Lanes: three readings in three units',[CPU,POWER,FAN],{style:'lanes',series:[{key:CPU.key},{key:POWER.key},{key:FAN.key}]}),
				stripPart('strip-rows','Group as Rows: the usage of 18 cores',USAGES,{style:'group',series:[{key:USAGES[0]!.key}],group:{from:'filter',filter:'*core * usage',keys:[],view:'rows'}}),
				stripPart('strip-tiles','Group as Tiles: a small graph for each temperature',[AVERAGE,HOTTEST,...CORES],{style:'group',series:[{key:AVERAGE.key}],group:{from:'folder',keys:[],view:'tiles'}}),
				stripPart('strip-meters','Meters as Liquid: four readings now',[CPU,GPU_USAGE,RAM,CHARGE],{style:'meters',meterLook:'liquid',series:[CPU,GPU_USAGE,RAM,CHARGE].map(({key})=>({key}))}),
				stripPart('strip-ambient','Ambient: every temperature as a colored line',[...CORES,GPU,AVERAGE,HOTTEST],{style:'ambient',series:[{key:CORES[0]!.key}],group:{from:'unit',unit:'°C',keys:[],view:'auto'}})
			]},
			{id:'deck-backgrounds',title:'Stars, Dusk and Nebula',subtitle:'One picture across the deck. Each key and dial of a Stream Deck + draws its own part.',columns:2,partW:720,parts:[
				skyPart('sky-stars','Stars on Void','void','stars'),skyPart('sky-dusk','Dusk on Midnight','midnight','dusk'),
				skyPart('sky-nebula-violet','Nebula on Ultraviolet','ultraviolet','nebula'),skyPart('sky-nebula-green','Nebula on Forest','forest','nebula')
			]}
		];
	} finally {poller.getSeries=seriesOf;}
}
