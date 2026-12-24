// A joined strip under the Mac's status copy (#platform/status is src/mac/state-screens.ts here): while the source is down
// every slice names the cause and the step, as an independent dial does, and a push during a screen wipe draws when the wipe ends.
// The real StripController, registry, scheduler, scene, slicer and HistoryStore over fake dials and a fake clock.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JsonValue } from '@elgato/utils';
import { deriveCapabilities } from '../../src/devices';
import { HistoryStore } from '../../src/history/store';
import { SensorType } from '../../src/hwinfo/types';
import type { PollerStatus } from '../../src/poller';
import { statusDialText, stripStatusText } from '../../src/mac/state-screens';
import { StripController, type StripDialHandle, type StripHost } from '../../src/strip/controller';
import { MIN_FRAME_MS, type SchedulerClock } from '../../src/strip/scheduler';
import { setMemoryCalculations } from '../../src/ui/reading-format';
import { snap, type Spec } from '../strip-rule-runtime';

class FakeClock implements SchedulerClock {
	t = 1_000_000;
	private seq = 0;
	private readonly timers = new Map<number, { at: number; fn: () => void }>();
	now(): number { return this.t; }
	setTimeout(fn: () => void, ms: number): unknown { const id = ++this.seq; this.timers.set(id, { at: this.t + Math.max(0, ms), fn }); return id; }
	clearTimeout(handle: unknown): void { this.timers.delete(handle as number); }
	advance(ms: number): void {
		const end = this.t + ms;
		for (;;) {
			let next: [number, { at: number; fn: () => void }] | undefined;
			for (const entry of this.timers) if (entry[1].at <= end && (next === undefined || entry[1].at < next[1].at)) next = entry;
			if (next === undefined) break;
			this.timers.delete(next[0]);
			this.t = Math.max(this.t, next[1].at);
			next[1].fn();
		}
		this.t = end;
	}
}
type Sent = { at: number; svg: string };
class Dial implements StripDialHandle {
	readonly sent: Sent[] = [];
	readonly coordinates: { column: number; row: number };
	constructor(readonly id: string, readonly device: { readonly id: string }, column: number, private readonly clock: FakeClock) { this.coordinates = { column, row: 0 }; }
	setFeedback(feedback: { canvas: string }): Promise<void> { this.sent.push({ at: this.clock.t, svg: decodeURIComponent(feedback.canvas.slice('data:image/svg+xml,'.length)) }); return Promise.resolve(); }
	setTriggerDescription(): Promise<void> { return Promise.resolve(); }
	setSettings(): Promise<void> { return Promise.resolve(); }
	get last(): string { return this.sent.at(-1)?.svg ?? ''; }
}
const SPECS: Spec[] = [
	{ sensor: 'CPU', label: 'CPU Package', unit: '°C', value: 60, type: SensorType.Temperature },
	{ sensor: 'CPU', label: 'Core 0 Clock', unit: 'MHz', value: 4800 },
	{ sensor: 'CPU', label: 'Core 1 Clock', unit: 'MHz', value: 4700 },
	{ sensor: 'GPU', label: 'GPU Temperature', unit: '°C', value: 55, type: SensorType.Temperature },
	{ sensor: 'GPU', label: 'GPU Power', unit: 'W', value: 200, type: SensorType.Power },
	{ sensor: 'Calculated', label: 'Larger', unit: 'B', value: 62e9 }
];
const KEY = Object.fromEntries(snap(SPECS).readings.map((reading) => [reading.label, reading.key])) as Record<string, string>;
const CPU = KEY['CPU Package']!;
type Op = Record<string, unknown>;
const set = (path: string, value: unknown): Op => ({ op: 'set', path, value });
/** Three screens: CPU Package as a Trend, the clocks as a Group filter, the GPU readings as Meters. */
const THREE: Op[] = [set('panes.0.series', [{ key: CPU }]), { op: 'addScreen', at: 1 }, set('screens.0.group', { from: 'filter', filter: '*clock*', keys: [], view: 'auto' }), { op: 'addScreen', at: 2 }, set('screens.1.style', 'meters'), set('screens.1.series', [{ key: KEY['GPU Temperature'] }, { key: KEY['GPU Power'] }])];
const words = (svg: string): string[] => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]!);

function rig(device: 'xl' | 'plus', patch: Op[]) {
	const clock = new FakeClock(), encoders = device === 'plus' ? 4 : 6;
	const caps = deriveCapabilities(device === 'plus' ? { type: 7, columns: 4, rows: 2 } : { type: 13, columns: 9, rows: 4 });
	const settings = new Map<string, Record<string, unknown>>(), history = new HistoryStore({ now: () => clock.t }), panel: JsonValue[] = [];
	let status: PollerStatus = { state: 'ok', snapshot: snap(SPECS), source: 'mac' };
	let watching: string | undefined;
	const host: StripHost = {
		settingsOf: (context) => settings.get(context), stored: (context, doc) => settings.set(context, doc), claimChanged: () => {}, status: () => status,
		history: { setInterest: (id, entries, options) => history.setInterest(id, entries, options), dropInterest: (id) => history.dropInterest(id), view: (key, window, width, now, linked) => history.view(key, window, width, now, linked), refused: (key, window) => history.refused(key, window), get revision() { return history.revision; } },
		panelContext: () => watching, sendToPanel: (payload) => panel.push(payload)
	};
	const ctl = new StripController(host, { clock, capabilities: { get: () => caps }, mintId: () => '0123456789abcdef0123456789abcdef' });
	const dials = Array.from({ length: encoders }, (_, column) => new Dial(`d${column}`, { id: 'dev' }, column, clock));
	for (const dial of dials) { settings.set(dial.id, { readingKey: CPU }); ctl.appear(dial, { readingKey: CPU }); }
	ctl.handlePi('d0', { event: 'stripCreate', opId: 'c', layout: 'whole', columns: dials.map((dial) => dial.coordinates.column), patch });
	assert.equal((panel.find((payload) => (payload as { event?: string }).event === 'stripEditResult') as { ok?: boolean } | undefined)?.ok, true, 'the strip was made');
	clock.advance(MIN_FRAME_MS * 3);
	let poll = 1;
	return {
		clock, ctl, dials,
		/** One read of `specs` with new evidence, `ms` after the last. */
		tick(ms = 1000, specs = SPECS): void {
			poll++; clock.advance(ms);
			const snapshot = snap(specs, { pollTime: poll, valueRevision: poll });
			history.ingest({ kind: 'ok', at: clock.t, snapshot, source: 'mac', evidence: true, stampAdvanced: true, evidenceAgeMs: 0 });
			status = { state: 'ok', snapshot, source: 'mac' }; ctl.onTick(status);
		},
		/** The source goes down for `reason`, `ms` after the last read. */
		down(reason: Extract<PollerStatus, { state: 'unavailable' }>['reason'], ms = 1000): PollerStatus {
			clock.advance(ms);
			status = { state: 'unavailable', reason, message: 'fixture' }; ctl.onTick(status); clock.advance(MIN_FRAME_MS * 3);
			return status;
		},
		turn(column: number, ticks: number): void { ctl.input(`d${column}`, { kind: 'dialRotate', column, at: clock.t + 1, ticks, pressed: false }); },
		press(column: number): void { ctl.input(`d${column}`, { kind: 'dialDown', column, at: clock.t }); clock.advance(60); ctl.input(`d${column}`, { kind: 'dialUp', column, at: clock.t }); },
		text: (): string[] => dials.flatMap((dial) => words(dial.last)),
		/** The settings panel of one dial opens. */
		watch(context: string): void { watching = context; },
		/** The words on each slice of the last strip state sent to the panel. */
		panelSlices(): string[][] {
			const state = panel.filter((payload) => (payload as { event?: string }).event === 'stripState').at(-1) as { preview?: { slices?: string[] } } | undefined;
			return (state?.preview?.slices ?? []).map(words);
		}
	};
}

test('the strip face for a source that is down is the independent dial text, and nothing while reading starts', () => {
	assert.equal(stripStatusText({ state: 'unavailable', reason: 'pending', message: '' }), null, 'a start, a page return or a wake never flashes a message');
	assert.equal(stripStatusText({ state: 'ok', source: 'mac', snapshot: snap(SPECS) }), null);
	for (const reason of ['busy', 'no-readable-sensors', 'access-denied', 'unsupported-platform', 'bridge-failed', 'font-missing', 'source-error'] as const) {
		const status: PollerStatus = { state: 'unavailable', reason, message: '' };
		assert.deepEqual(stripStatusText(status), statusDialText(status), reason);
	}
});

for (const device of ['xl', 'plus'] as const) {
	test(`${device}: a joined strip names the cause and the step on every slice while the source is down, and its panes return with the next read`, () => {
		const t = rig(device, [set('panes.0.series', [{ key: CPU }]), set('window', '1m')]);
		for (let read = 0; read < 5; read++) t.tick();
		const live = t.text();
		assert.ok(live.includes('CPU Package') && !live.includes('unavailable'), JSON.stringify(live));
		for (const reason of ['bridge-failed', 'no-readable-sensors', 'source-error', 'busy', 'access-denied'] as const) {
			const dial = statusDialText(t.down(reason))!;
			for (const slice of t.dials) assert.deepEqual(words(slice.last), [dial.title, dial.value], `${reason}, dial ${slice.coordinates.column}`);
		}
		t.tick(); t.clock.advance(MIN_FRAME_MS * 3);
		const back = t.text();
		assert.ok(back.includes('CPU Package') && !back.includes('Access denied'), JSON.stringify(back));
	});

	test(`${device}: without Tahoma every slice is the fixed setup picture, never text`, () => {
		const t = rig(device, [set('panes.0.series', [{ key: CPU }])]);
		t.tick();
		const picture = statusDialText(t.down('font-missing'))!.rasterSVG;
		assert.ok(picture);
		for (const slice of t.dials) { assert.equal(slice.last, picture); assert.doesNotMatch(slice.last, /<text/); assert.match(slice.last, /<image /); }
		t.tick(); t.clock.advance(MIN_FRAME_MS * 3);
		assert.ok(t.text().includes('CPU Package'));
	});

	test(`${device}: a strip that is only waiting for its first reading keeps its panes`, () => {
		const t = rig(device, [set('panes.0.series', [{ key: CPU }])]);
		t.tick(); t.down('pending');
		const text = t.text();
		assert.ok(text.includes('CPU Package') && text.includes('unavailable') && !text.includes('Reading sensors'), JSON.stringify(text));
	});

	test(`${device}: a source that goes down during a screen wipe ends the wipe on the status face`, () => {
		const t = rig(device, [...THREE, set('window', '1m')]);
		for (let read = 0; read < 70; read++) t.tick();
		t.turn(t.dials.length - 1, 1); t.clock.advance(50);
		const dial = statusDialText(t.down('bridge-failed', 0))!;
		for (const slice of t.dials) assert.deepEqual(words(slice.last), [dial.title, dial.value]);
		const sent = t.dials.reduce((count, slice) => count + slice.sent.length, 0);
		t.clock.advance(2000);
		assert.equal(t.dials.reduce((count, slice) => count + slice.sent.length, 0), sent, 'no wipe frame follows');
	});

	test(`${device}: a push during a screen wipe is drawn when the wipe ends, not at the next reading`, () => {
		const t = rig(device, [...THREE, set('window', '1m')]);
		for (let read = 0; read < 70; read++) t.tick();
		t.turn(t.dials.length - 1, 1); t.clock.advance(1000);
		t.turn(t.dials.length - 1, -1); t.clock.advance(1000);
		const start = t.clock.t;
		t.turn(t.dials.length - 1, 1); t.clock.advance(50);
		t.press(1);
		// No reading arrives. One frame per slice, then the paused view.
		t.clock.advance(MIN_FRAME_MS * (t.dials.length + 3));
		const paused = t.dials.flatMap((slice) => slice.sent).filter((frame) => frame.at >= start && words(frame.svg).some((word) => /PAUSED/i.test(word))).map((frame) => frame.at - start);
		assert.ok(paused.length > 0, `PAUSED within ${t.clock.t - start} ms of the turn: ${JSON.stringify(t.text())}`);
	});

	test(`${device}: an open settings panel's preview follows the deck to the status face`, () => {
		const t = rig(device, [set('panes.0.series', [{ key: CPU }]), set('window', '1m')]);
		t.watch('d0');
		for (let read = 0; read < 5; read++) t.tick();
		assert.ok(t.panelSlices().flat().includes('CPU Package'), JSON.stringify(t.panelSlices()));
		const dial = statusDialText(t.down('bridge-failed'))!;
		t.clock.advance(3000);
		assert.deepEqual(t.panelSlices(), t.dials.map(() => [dial.title, dial.value]));
	});

	test(`${device}: a push or touch on the status face changes nothing hidden, so the strip returns live`, () => {
		const t = rig(device, [set('panes.0.series', [{ key: CPU }]), set('window', '1m')]);
		for (let read = 0; read < 20; read++) t.tick();
		const live = t.text();
		const dial = statusDialText(t.down('no-readable-sensors'))!;
		t.press(1); t.clock.advance(500);
		t.ctl.input('d2', { kind: 'touchTap', column: 2, at: t.clock.t, hold: false, tapPos: [100, 50] }); t.clock.advance(500);
		for (const slice of t.dials) assert.deepEqual(words(slice.last), [dial.title, dial.value]);
		for (let read = 0; read < 5; read++) t.tick();
		t.clock.advance(MIN_FRAME_MS * 3);
		const back = t.text();
		assert.ok(!back.some((word) => /PAUSED/i.test(word)) && !back.includes('unavailable'), JSON.stringify(back));
		assert.deepEqual(back.filter((word) => /^[A-Z ]+$/.test(word)), live.filter((word) => /^[A-Z ]+$/.test(word)), 'the same mode words as before the outage');
	});
}

test('a scale starts over on round ends when an edited calculated reading becomes memory', () => {
	const key = KEY['Larger']!, r = rig('plus', [set('panes.0.series', [{ key }]), set('panes.0.overlays.axes', true)]);
	const top = (): string | undefined => words(r.dials[0]!.last).find((word) => word.endsWith('GB'));
	try {
		r.tick(); r.tick();
		assert.equal(top(), '100GB');
		setMemoryCalculations([{ id: key, inputs: ['mac:v1:system:memory-used', 'mac:v1:system:swap-used'] }]);
		r.tick();
		assert.equal(top(), '100GB', 'not the old end in the new GB, 93.132');
	} finally { setMemoryCalculations([]); }
});

test('a scale starts over on round ends when the disk beside a memory reading leaves the sensor list', () => {
	const key = KEY['Larger']!, both: Spec[] = [...SPECS, { sensor: 'Disk', label: 'Disk', unit: 'B', value: 61e9 }];
	const disk = snap(both).readings.find((reading) => reading.label === 'Disk')!.key;
	setMemoryCalculations([{ id: key, inputs: ['mac:v1:system:memory-used', 'mac:v1:system:swap-used'] }]);
	try {
		for (const pane of [[set('panes.0.series', [{ key }, { key: disk }])], [set('panes.0.style', 'group'), set('panes.0.group', { from: 'list', keys: [key, disk], view: 'now' })]]) {
			const r = rig('plus', [...pane, set('panes.0.overlays.axes', true)]);
			const ends = (): string[] => r.text().filter((word) => /^[\d.]+GB$/.test(word));
			r.tick(1000, both); r.tick(1000, both);
			assert.ok(ends().includes('100GB'), JSON.stringify(r.text()));
			r.tick(); r.clock.advance(MIN_FRAME_MS * 3);
			assert.ok(ends().includes('100GB') && ends().every((word) => /^\d+GB$/.test(word)), JSON.stringify(r.text()));
		}
	} finally { setMemoryCalculations([]); }
});

test('a Group of memory with a deleted reading keeps its limit in memory GB while readings start again', () => {
	const key = KEY['Larger']!, deleted = `calc:${'G'.repeat(21)}A`;
	setMemoryCalculations([{ id: key, inputs: ['mac:v1:system:memory-used'] }]);
	try {
		const r = rig('plus', [set('panes.0.style', 'group'), set('panes.0.group', { from: 'list', keys: [key, deleted], view: 'now', limits: { warn: 48 * 1024 ** 3, unit: 'B' } })]);
		r.tick(); r.tick(); r.clock.advance(MIN_FRAME_MS * 3);
		assert.ok(r.text().includes('warn 48.0GB'), JSON.stringify(r.text()));
		r.down('pending');
		assert.ok(r.text().includes('unavailable') && r.text().includes('warn 48.0GB'), JSON.stringify(r.text()));
	} finally { setMemoryCalculations([]); }
});
