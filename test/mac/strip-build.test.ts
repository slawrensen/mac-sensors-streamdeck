import assert from 'node:assert/strict';
import {test} from 'node:test';
import {macSensorList,stagedModels} from './sensor-list';

type Built={id:string;count:number;unit?:string;name:string;style:string;series:string[];labels:string[];group:{unit?:string}|null};
type StripModel={proposeScreens:(groups:unknown,options:{slots:number})=>Built[];proposeSplits:(groups:unknown,options:{slots:number})=>{id:string}[]};

test('Build screens on the measured Mac17,9 proposes what its sensors fill, and Cooling shows only the speeds the fans turn at',async()=>{
	const groups=await macSensorList(),model=stagedModels().hwStripModel as StripModel;
	for(const slots of [4,6]){
		const screens=model.proposeScreens(groups,{slots});
		assert.deepEqual(screens.map(screen=>screen.id),['cpu','cores','gpu','cpu-gpu','cooling','temps']);
		const byId=Object.fromEntries(screens.map(screen=>[screen.id,screen]));
		assert.deepEqual(byId.cpu!.labels,['CPU average','CPU usage'],'no CPU power key answers on the M5 Pro');
		assert.deepEqual([byId.cores!.count,byId.cores!.unit],[18,'%'],'a ring for each core, never Busiest core or CPU usage');
		assert.deepEqual(byId.gpu!.labels,['GPU region 1']);
		// A meter for each fan, never a target, minimum, maximum or Fan average.
		assert.deepEqual([byId.cooling!.style,byId.cooling!.labels],['meters',['Fan 1','Fan 2']]);
		assert.deepEqual([byId.temps!.style,byId.temps!.group?.unit],['ambient','°C']);
		// RAM usage is a percentage and GPU usage a load, so the two pairs that need them are offered: CPU and RAM usage, and Temperature and load.
		assert.deepEqual(model.proposeSplits(groups,{slots}).map(pair=>pair.id),['cpu-ram','cpu-gpu','temp-load','cpu-cooling']);
	}
});
