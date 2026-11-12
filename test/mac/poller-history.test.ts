import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MacPoller } from '../../src/mac/poller';
import type { Reading, SensorSnapshot } from '../../src/hwinfo/types';

const SMC = 'mac:v1:smc:Mac17%2C9:54423154:temp.v1';
const MEM = 'mac:v1:system:memory-free';
/** A sparkline window wide enough that every sample of this test lands in its own column. */
const WIDTH_PX = 128;

/** A provider double whose two sources observe independently: each reading carries its own source's observation revision. */
function rig(): { poller: MacPoller; set: (smc: number, mem: number) => void; opened: () => number } {
	let smcRevision = 1, memRevision = 1, opened = 0;
	const reading = (key: string, value: number, observationRevision: number): Reading => ({ key, type: 1, sensorIndex: 0, id: 0, label: key, unit: key === SMC ? '°C' : 'B', value, valueMin: value, valueMax: value, valueAvg: value, observationRevision, observationTime: observationRevision });
	const snapshot = (): SensorSnapshot => {
		const readings = [reading(SMC, 40 + smcRevision, smcRevision), reading(MEM, 1e9 + memRevision, memRevision)];
		return { pollTime: 1, version: 1, revision: 1, valueRevision: 1, catalogRevision: 1, sensors: [], readings, byKey: new Map(readings.map((item) => [item.key, item])) };
	};
	const poller = new MacPoller(() => { opened++; return { read: () => snapshot(), current: () => snapshot(), untilExpiry: () => null, age: () => 0, close: () => {} }; }, 0);
	return { poller, set: (smc, mem) => { smcRevision = smc; memRevision = mem; }, opened: () => opened };
}
const revisionOf = (poller: MacPoller, key: string): number => poller.history.view(key, '1m', WIDTH_PX, performance.now())?.revision ?? -1;

test('a held source adds no history sample while another source keeps reading', () => {
	const r = rig();
	r.poller.history.setInterest('test', [{ savedKey: SMC, window: '1m' }, { savedKey: MEM, window: '1m' }]);
	r.poller.retain();
	const smc0 = revisionOf(r.poller, SMC), mem0 = revisionOf(r.poller, MEM);
	r.set(1, 2); r.poller.checkAgain();
	assert.equal(revisionOf(r.poller, SMC), smc0, 'the SMC reading was held: its value is not a new sample');
	assert.ok(revisionOf(r.poller, MEM) > mem0, 'the memory reading observed again and samples');
	r.set(3, 3); r.poller.checkAgain();
	assert.ok(revisionOf(r.poller, SMC) > smc0, 'the SMC reading samples again once its own source observes');
	r.poller.release();
});

test('a reader started again after a stop samples from its first read', () => {
	const r = rig();
	r.poller.history.setInterest('test', [{ savedKey: SMC, window: '1m' }]);
	r.poller.retain(); r.set(5, 5); r.poller.checkAgain();
	r.poller.release();
	// The next provider numbers its observations from 1 again.
	r.set(1, 1); r.poller.retain();
	assert.equal(r.opened(), 2, 'a new reading generation');
	const before = revisionOf(r.poller, SMC);
	r.set(2, 2); r.poller.checkAgain();
	assert.ok(revisionOf(r.poller, SMC) > before, 'revision 2 of the new reader is new evidence, though the old reader had reached 5');
	r.poller.release();
});
