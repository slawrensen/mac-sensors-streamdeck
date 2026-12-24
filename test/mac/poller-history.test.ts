import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { SessionStatsStore } from '../../src/stats';
import { tickSignature } from '../../src/detail/tick-signature';
import { MacPoller } from '../../src/mac/poller';
import { HwinfoError, SensorType, type Reading, type SensorSnapshot } from '../../src/hwinfo/types';
import type { PollerStatus } from '../../src/poller';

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

// The shipped poller's history, wake, interval and calculated-reading wiring. The same cases in test/history-poller.test.ts and
// test/poller-calculated.test.ts drive src/poller.ts, which the Mac bundle does not carry. One hand-moved monotonic clock; no timers.
let mono = 0;
beforeEach(() => { mono = 100_000; mock.method(performance, 'now', () => mono); });
afterEach(() => mock.restoreAll());
const CALC = 'calc:AAAAAAAAAAAAAAAAAAAAAA';
const SMC2 = 'mac:v1:smc:Mac17%2C9:54423254:temp.v1';
/** A provider double that observes its readings anew on every read; `state` lets a test fail the reads or change the SMC unit. Made at 100 s on the test clock, as the history store dates a watched window from then. */
function wired(): { poller: MacPoller; state: { fail: HwinfoError | null; unit: string }; reads: () => number; emits: PollerStatus[]; tickAt: (at: number) => void } {
	const state: { fail: HwinfoError | null; unit: string } = { fail: null, unit: '°C' };
	let revision = 0, reads = 0;
	mono = 100_000;
	const reading = (key: string, value: number): Reading => ({ key, type: key === MEM ? SensorType.Other : SensorType.Temperature, sensorIndex: 0, id: 0, label: key, unit: key === MEM ? 'B' : state.unit, value, valueMin: value, valueMax: value, valueAvg: value, observationRevision: revision, observationTime: revision });
	const snapshot = (): SensorSnapshot => {
		if (state.fail) throw state.fail;
		const readings = [reading(SMC, 40 + revision), reading(SMC2, 50 + revision), reading(MEM, 1e9 + revision)];
		return { pollTime: 1, version: 1, revision: 1, valueRevision: 1, catalogRevision: 1, sensors: [], readings, byKey: new Map(readings.map((item) => [item.key, item])) };
	};
	const poller = new MacPoller(() => ({ read: () => { reads++; revision++; return snapshot(); }, current: () => snapshot(), untilExpiry: () => null, age: () => 0, close: () => {} }), 0);
	poller.history.setInterest('test', [{ savedKey: SMC, window: '1m' }]);
	const emits: PollerStatus[] = [];
	poller.onTick((status) => emits.push(status));
	return { poller, state, reads: () => reads, emits, tickAt: (at) => { mono = at; poller.checkAgain(); } };
}
/** Starts reading at `at`: the first retain reads once. */
const startAt = (w: ReturnType<typeof wired>, at: number): void => { mono = at; w.poller.retain(); };
function viewOf(poller: MacPoller, now = mono) {
	const view = poller.history.view(SMC, '1m', 60, now);
	assert.ok(view);
	return view;
}
const reasons = (poller: MacPoller, now = mono): Array<string | null> => viewOf(poller, now).segments.map((segment) => segment.endReason ?? null);

test('the Trend gap threshold follows Read every: reads 5.1 s apart at 5 s stay one run, and at 1 s they end it', () => {
	const slow = wired();
	slow.poller.setIntervalMs(5000);
	startAt(slow, 100_000); slow.tickAt(105_100); slow.tickAt(110_200);
	assert.deepEqual(reasons(slow.poller), [null], '5.1 s is inside 3 x 5 s');
	assert.equal(viewOf(slow.poller).cols.n, 3);
	slow.poller.release();
	const fast = wired();
	startAt(fast, 100_000); fast.tickAt(105_100);
	assert.deepEqual(reasons(fast.poller), ['sleep', null], 'at 1 s the same gap is longer than the 5 s floor');
	fast.poller.release();
});

test('moving Read every from 5 s to 1 s late in a cycle keeps the run, and empties only the sparkline', () => {
	const w = wired();
	w.poller.subscribeSeries(SMC);
	w.poller.setIntervalMs(5000);
	startAt(w, 100_000);
	for (let at = 105_000; at <= 130_000; at += 5000) w.tickAt(at);
	assert.equal(w.poller.getSeries(SMC)?.length, 7);
	mono = 134_900;
	w.poller.setIntervalMs(1000);
	assert.deepEqual(w.poller.getSeries(SMC), [], 'the index-spaced sparkline cannot span a cadence change');
	w.tickAt(135_900); w.tickAt(136_900);
	assert.deepEqual(reasons(w.poller, 137_000), [null], '5.9 s after the last 5 s read is still the same run');
	assert.equal(viewOf(w.poller, 137_000).cols.n, 9);
	w.poller.release();
});

test('the wake event ends the run when no read gap did; after a read gap it keeps the run since the wake', () => {
	const short = wired();
	startAt(short, 100_000); short.tickAt(101_000);
	mono = 101_500; short.poller.noteWake();
	short.tickAt(102_000);
	assert.deepEqual(reasons(short.poller), ['sleep', null]);
	short.poller.release();
	const long = wired();
	startAt(long, 100_000);
	// The overdue read on resume, then the app's wake event.
	long.tickAt(100_000 + 3_600_000);
	assert.equal(viewOf(long.poller, 130_000).segments[0]?.endReason, 'sleep');
	long.tickAt(100_000 + 3_601_000);
	long.poller.noteWake();
	long.tickAt(100_000 + 3_602_000);
	const view = viewOf(long.poller, mono + 500);
	assert.deepEqual(view.segments.map((segment) => [segment.open, segment.endReason ?? null]), [[true, null]], 'no pen-up inside the run since the wake');
	assert.equal(view.cols.n, 3);
	long.poller.release();
});

test('a failed read ends the run as unavailable, never as a brief miss, and empties the sparkline', () => {
	const w = wired();
	w.poller.subscribeSeries(SMC);
	startAt(w, 100_000);
	w.state.fail = new HwinfoError('source-error', 'fixture');
	w.tickAt(101_000);
	assert.equal(w.emits.at(-1)?.state, 'unavailable');
	assert.deepEqual(w.poller.getSeries(SMC), []);
	assert.equal(w.poller.getRawObservation(), null);
	w.state.fail = null;
	w.tickAt(102_000);
	const view = viewOf(w.poller);
	assert.deepEqual(view.segments.map((segment) => [segment.endReason ?? null, segment.brief ?? false]), [['unavailable', false], [null, false]]);
	w.poller.release();
});

test('a page change keeps the run; a stop longer than the read gap ends it as stopped', () => {
	const w = wired();
	startAt(w, 100_000);
	mono = 100_200; w.poller.release();
	startAt(w, 100_205);
	assert.equal(viewOf(w.poller).segments.length, 1);
	mono = 101_000; w.poller.release();
	startAt(w, 120_000);
	assert.deepEqual(reasons(w.poller), ['stopped', null]);
	w.poller.release();
});

test('a calculated reading is published from the held read at once, with no read and no new sample; the same list again does nothing', () => {
	const w = wired();
	const definition = { id: CALC, op: 'max', inputs: [SMC, SMC2], unit: '°C', sensorType: SensorType.Temperature };
	w.poller.history.setInterest('test', [{ savedKey: SMC, window: '1m' }, { savedKey: CALC, window: '1m' }]);
	startAt(w, 100_000);
	const before = { reads: w.reads(), emits: w.emits.length, samples: viewOf(w.poller).cols.n };
	mono = 100_400;
	w.poller.setCalculatedReadings([definition]);
	assert.equal(w.reads(), before.reads, 'no read');
	assert.equal(w.emits.length, before.emits + 1, 'consumers told once');
	const status = w.emits.at(-1);
	assert.equal(status?.state === 'ok' && status.snapshot.byKey.get(CALC)?.value, 51);
	assert.equal(w.poller.getRawObservation()?.snapshot.byKey.has(CALC), false, 'the provider snapshot is never touched');
	assert.equal(viewOf(w.poller).cols.n, before.samples, 'a recalculation is not a sample');
	w.poller.setCalculatedReadings([{ sensorType: SensorType.Temperature, unit: '°C', inputs: [SMC, SMC2], op: 'max', id: CALC, future: 1 }]);
	assert.equal(w.emits.length, before.emits + 1, 'the same meaning (key order, an unknown field) is not a change');
	w.tickAt(101_000);
	assert.equal(w.poller.history.view(CALC, '1m', 60, mono)?.cols.n, 1, 'the calculated reading samples with its inputs at the next read');
	w.poller.release();
});

/** A provider double with two SMC readings on one revision and memory on its own; every publication has a new time. */
function mixed(): { poller: MacPoller; at: (smc: number, mem: number, values?: [number, number]) => SensorSnapshot } {
	let smcRevision = 1, memRevision = 1, time = 1, temperatures: [number, number] = [40, 60];
	const reading = (key: string, unit: string, value: number, revision: number): Reading => ({ key, type: unit === 'B' ? SensorType.Other : SensorType.Temperature, sensorIndex: 0, id: 0, label: key, unit, value, valueMin: value, valueMax: value, valueAvg: value, observationRevision: revision, observationTime: revision });
	const snapshot = (): SensorSnapshot => {
		const readings = [reading(SMC, '°C', temperatures[0], smcRevision), reading(SMC2, '°C', temperatures[1], smcRevision), reading(MEM, 'B', 1e9 + memRevision, memRevision)];
		return { pollTime: time, version: 1, revision: 1, valueRevision: time, catalogRevision: 1, sensors: [], readings, byKey: new Map(readings.map((item) => [item.key, item])) };
	};
	const poller = new MacPoller(() => ({ read: () => snapshot(), current: () => snapshot(), untilExpiry: () => null, age: () => 0, close: () => {} }), 0);
	return { poller, at: (smc, mem, values = temperatures) => {
		smcRevision = smc; memRevision = mem; temperatures = values; time++; mono += 1000; poller.checkAgain();
		const status = poller.getStatus(); assert.equal(status.state, 'ok'); return (status as Extract<PollerStatus, { state: 'ok' }>).snapshot;
	} };
}
const NESTED = 'calc:BBBBBBBBBBBBBBBBBBBBBA';
const calculation = (id: string, op: string, inputs: string[]): object => ({ id, op, inputs, unit: '°C', sensorType: SensorType.Temperature });

test('a calculated reading samples only when one of its own inputs was read again, in its graphs and its statistics', () => {
	const m = mixed(), stats = new SessionStatsStore(), keys = [CALC, NESTED];
	m.poller.setCalculatedReadings([calculation(CALC, 'max', [SMC, SMC2]), calculation(NESTED, 'avg', [CALC, SMC])]);
	m.poller.history.setInterest('test', keys.map((savedKey) => ({ savedKey, window: '1m' as const })));
	for (const key of keys) m.poller.subscribeSeries(key);
	m.poller.retain();
	const count = (snapshot: SensorSnapshot): number[] => keys.flatMap((key) => {
		stats.observe(snapshot.byKey.get(key)!, snapshot, 'mac');
		return [m.poller.getSeries(key)!.length, m.poller.history.view(key, '1m', WIDTH_PX, mono)!.cols.n, stats.get(key)!.count];
	});
	assert.deepEqual(count(m.at(2, 2)), [2, 2, 1, 2, 2, 1]);
	assert.deepEqual(count(m.at(2, 3)), [2, 2, 1, 2, 2, 1], 'only memory was read again');
	assert.deepEqual(count(m.at(2, 4)), [2, 2, 1, 2, 2, 1]);
	assert.deepEqual(count(m.at(5, 5)), [3, 3, 2, 3, 3, 2], 'the temperatures were read again');
	m.poller.release();
});

test('a changed calculation starts its sparkline over at once, with no sample of its own; a new name does not', () => {
	const m = mixed();
	m.poller.setCalculatedReadings([calculation(CALC, 'max', [SMC, SMC2])]);
	m.poller.subscribeSeries(CALC); m.poller.retain(); m.at(2, 2);
	assert.deepEqual(m.poller.getSeries(CALC), [60, 60]);
	m.poller.setCalculatedReadings([{ ...calculation(CALC, 'max', [SMC, SMC2]), label: 'Hotter' }]);
	assert.deepEqual(m.poller.getSeries(CALC), [60, 60]);
	const repainted: string[] = [];
	m.poller.onTick((status) => repainted.push(tickSignature(status)));
	const held = tickSignature(m.poller.getStatus());
	m.poller.setCalculatedReadings([calculation(CALC, 'min', [SMC, SMC2])]);
	assert.equal(repainted.length === 1 && repainted[0] !== held, true, 'the faces, which repaint only for a new signature, show the edit at once');
	assert.deepEqual(m.poller.getSeries(CALC), []);
	m.poller.getStatus();
	assert.deepEqual(m.poller.getSeries(CALC), [], 'the held read adds nothing');
	m.at(3, 3);
	assert.deepEqual(m.poller.getSeries(CALC), [40]);
	m.poller.release();
});

test('a unit change on the same key empties its sparkline', () => {
	const w = wired();
	w.poller.subscribeSeries(SMC);
	startAt(w, 100_000); w.tickAt(101_000);
	assert.equal(w.poller.getSeries(SMC)?.length, 2);
	w.state.unit = '°F';
	w.tickAt(102_000);
	assert.equal(w.poller.getSeries(SMC)?.length, 1, 'only the first sample in the new unit');
	w.poller.release();
});
