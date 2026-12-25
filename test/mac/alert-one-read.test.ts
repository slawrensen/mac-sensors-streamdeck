import assert from 'node:assert/strict';
import {test} from 'node:test';
import {FRESH_TRACK,shown,stepAlert} from '../../src/alerts/engine';
import {KeyAlerts} from '../../src/alerts/key-alerts';
import {AlertStore} from '../../src/alerts/store';
import {SensorType,type Reading,type SensorSnapshot} from '../../src/hwinfo/types';
import type {PollerStatus} from '../../src/poller';

const LIMITS={warn:80,crit:90,below:false,hyst:0},DWELL_MS=2000;
/** Steps [ms, value, read] and says what shows after each. */
function levels(steps:readonly (readonly [number,number,number?])[],dwellMs=DWELL_MS):string[] {
	let track=FRESH_TRACK;
	return steps.map(([at,value,revision])=>{track=stepAlert(track,revision===undefined?{valid:true,value}:{valid:true,value,revision},LIMITS,at,dwellMs);return shown(track).level;});
}
test('Alert after is never completed by repeats of one read, and is by a second read past the limit',()=>{
	assert.deepEqual(levels([[0,85,1],[2500,85,1],[9000,85,1],[10_000,40,2]]),['normal','normal','normal','normal']);
	assert.deepEqual(levels([[0,85,1],[1900,85,1],[2000,85,2]]),['normal','normal','warn'],'the wait still counts from the first read');
	assert.deepEqual(levels([[0,85,1],[1000,85,2],[2000,85,2]]),['normal','normal','warn'],'two reads past it: a repeat may end the wait');
	assert.deepEqual(levels([[0,85,1],[1000,95,2],[3000,95,2],[5000,95,3]]),['normal','normal','warn','crit'],'each level needs its own second read');
});
test('Immediately and a producer that counts no reads are as before',()=>{
	assert.deepEqual(levels([[0,85,1],[0,95,1]],0),['warn','crit']);
	assert.deepEqual(levels([[0,85],[2000,85]]),['normal','warn']);
});
test('a key that appears again or is saved between two reads does not alert on the one before it',()=>{
	let revision=0;
	const status=(value:number):PollerStatus=>{revision++;const row:Reading={key:'core',label:'Perf core 1',unit:'°C',value,type:SensorType.Temperature,sensorIndex:0,id:0,valueMin:value,valueMax:value,valueAvg:value,observationRevision:revision,observationTime:revision};return {state:'ok',source:'mac',snapshot:{pollTime:revision,version:1,revision:1,sensors:[],readings:[row],byKey:new Map([['core',row]])} as SensorSnapshot};};
	for(const again of ['appear','update'] as const) {
		const alerts=new KeyAlerts(new AlertStore()),settings={readingKey:'core',warnValue:'80',alertDwellMs:'5000'};
		alerts.appear('k',settings,status(40),1000);const spike=status(90);alerts.tick(spike,3000);
		alerts[again]('k',{...settings},spike,8500);assert.equal(alerts.view('k').face.level,'normal',again);
		alerts.tick(status(90),8600);assert.equal(alerts.view('k').face.level,'warn',`${again}: the next read confirms it`);
	}
});
