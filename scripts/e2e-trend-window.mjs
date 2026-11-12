import './lib/no-active-soak.mjs';
// Mac port of the sibling's 1.8 scripts/e2e-trend-window.mjs at 9d2d471e: a Sensor Reading key on a 1-minute Trend window
// and a two-row Sensor Dial on the same window, driving the built Mac test plugin (build/test-plugin) over the Mac mock host,
// whose fixture sets what the isolated fake addon reports. It asserts on the frames the plugin actually sends:
//
//   readings live             -> both draw a time-axis line at least 4 s long, ending at the right edge of its strip or row
//   every source fails        -> "No sensor data" on both
//   the sources answer again  -> the line comes back after a gap of at least 2.5 s
//   every source stops answering (held)
//                             -> the last values and the end dot stay up until the 15 s reading TTL has passed, then
//                                "No sensor data"
//   the sources answer again  -> the held reads, older than the TTL by then, are no sample: no face draws their value and the
//                                line comes back after a gap as long as the hold
//   page away past the release grace and back
//                             -> the "Reading sensors" screens on the first frame, never the last values drawn live, and the
//                                line comes back after a gap as long as the time away
//   the °F display switch     -> the same runs, now labeled °F (a display conversion is not a new measurement)
//
// and that every windowed frame stays small and nothing writes settings. The dial row's time axis is found through the
// renderer's own two-row columns (twoRowColumns), checked against the value and unit anchors of each face, so its run length,
// right edge and gaps are measured in that row's seconds.
//
// How the sibling's legs map here. The sibling's "Test Temp" is the fixture temperature (smc.value) and its "Test Fan", the dial's
// second row, is RAM total (a constant, as the fan is). The sibling freezes its producer's poll time for "Not updating"; the
// Mac poller has no stale state (src/mac/poller.ts never sets one; a reading lives TTL_MS after its own acquisition, then
// leaves), so a frozen source here is a reader fault on every source, whose screen is "No sensor data" (src/mac/provider.ts
// current, no-readable-sensors). The sibling's producer exiting and its start-the-app screen have no Mac counterpart (there is no
// producer process to start); the closest Mac state is every source going silent, held by the fixture: the provider keeps the
// last rows for TTL_MS, then has none, the same "hold the last values for the stale window, then the status screen" claim. The
// sibling's backdated stamp is the held reads themselves: each was acquired when the hold began and settles only on release, by
// then past the TTL, which src/mac/provider.ts accept refuses as a sample. A page change cannot carry an old read on the Mac
// (the next reading generation opens its own session), so the page leg proves the first-frame claim and that a gap the size of
// the time away stays a gap. It stays away past the 5 s tick gap floor (src/history/store.ts MIN_TICK_GAP_MS): a shorter
// absence while the source answers is one brief boundary, drawn joined on both platforms. The sibling's unit flip in its
// producer has no counterpart (macOS reports temperatures in °C only, and the fake reader's row is fixed at °C,
// native/hwmac/addon.c FAKE_ROWS); its closest Mac state is the action's own °F switch, which must keep every run.
// Run with `npm run e2e:trend-window` (after `npm run build:test`).
import { startMock, sleep, decodeSvg } from './lib/mock-host.mjs';
import { dialBackgroundTraits } from '../src/ui/dial-background.ts';
import { twoRowColumns } from '../src/ui/dial-renderer.ts';
import { TTL_MS } from '../src/mac/provider.ts';

const TEMP = 'mac:v1:smc:Mac17%2C9:54423154:temp.v1'; // the fixture temperature: "Battery", °C
const RAM = 'mac:v1:system:memory-total'; // RAM total in bytes, a constant
const KEY_SETTINGS = { readingKey: TEMP, displayMode: 'sparkline', historyWindow: '1m', decimals: '1' };
const DIAL_SETTINGS = { dialView: 'tworow', readingKey: TEMP, rotationKeys: [TEMP, RAM], dialHistoryWindow: '1m' };
const EVERY_SOURCE = ['public', 'smc', 'health'];
const LIVE_VALUE = 30;
const RETURN_VALUE = 41;
/** Clears every source's fault: the fake addon keeps a source's last configured fault until it is set again. */
const live = (value) => ({ public: { fault: 0 }, smc: { fault: 0, value }, health: { fault: 0 } });
/** src/mac/poller.ts RELEASE_GRACE_MS: reading continues this long after the last action leaves. */
const RELEASE_GRACE_MS = 2000;
/** src/history/store.ts MIN_TICK_GAP_MS: a tick gap above this (at a 500 ms interval) ends every run as "stopped". */
const MIN_TICK_GAP_MS = 5000;
const PAGE_AWAY_MS = MIN_TICK_GAP_MS + 1000;
/** The key's strip: x 8..136 for 60 s, newest column centred at 135.5. */
const KEY_PX_PER_S = 128 / 60;
const KEY_LAST_COLUMN_X = 135.5;
const KEY_RIGHT = 136;
const KEY_BUDGET = 3072;
const DIAL_BUDGET = 4096;
/** The dial's default (Theme) background, as the harness never sets one. */
const DIAL_OVERFLOW_RECTS = dialBackgroundTraits(undefined).overflowRects;
const NO_DATA = 'No sensor data';
const PENDING = 'Reading sensors';

let failures = 0;
const checksRun = [];
/** One named check, printed as the sibling's suites print them, so a missing leg is visible by name. */
const check = (name, ok, detail = '') => {
	checksRun.push(name);
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `: ${detail}`}`);
	if (!ok) failures += 1;
};

/** Every stroked run of every trend in a face: [{ x, y }...] per subpath. */
function runs(svg) {
	const out = [];
	for (const m of svg.matchAll(/<path d="([^"]*)" fill="none" stroke=/g)) {
		let x = 0;
		let y = 0;
		for (const [, cmd, args] of m[1].matchAll(/([MLHVZmlhvz])([^MLHVZmlhvz]*)/g)) {
			const n = [...args.matchAll(/-?(?:\d+(?:\.\d*)?|\.\d+)/g)].map((v) => Number(v[0]));
			const rel = cmd === cmd.toLowerCase();
			const upper = cmd.toUpperCase();
			if (upper === 'Z') continue;
			for (let i = 0; i < n.length; ) {
				if (upper === 'H') x = (rel ? x : 0) + n[i++];
				else if (upper === 'V') y = (rel ? y : 0) + n[i++];
				else {
					x = (rel ? x : 0) + n[i++];
					y = (rel ? y : 0) + n[i++];
				}
				if (upper === 'M' && i <= 2) out.push([]);
				out.at(-1).push({ x, y });
			}
		}
	}
	return out;
}
const lastX = (run) => run.at(-1).x;
const firstX = (run) => run[0].x;
/** A face that draws a trend. A status face's icon is a stroked path too, so a status word rules it out. */
const status = (svg) => svg.includes(NO_DATA) || svg.includes(PENDING) || svg.includes('Sensor missing');
const windowed = (svg) => !status(svg) && /<path d="M[^"]*" fill="none" stroke=/.test(svg);
/** The dial's temperature row: the first trend, drawn in the top row. */
const topRuns = (svg) => runs(svg).filter((run) => run[0].y < 50);
/** The dial's RAM row: the second trend, in the bottom row. */
const bottomRuns = (svg) => runs(svg).filter((run) => run[0].y >= 50);

const unescapeXml = (text) => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]);

/**
 * Where a dial face's rows keep their time axis: the renderer's own two-row columns for the value and unit texts this face
 * draws. Null when the face is not a two-row face, or its value and unit anchors are not where those columns put them (then
 * nothing below would mean anything).
 */
function dialAxis(svg) {
	const rows = [];
	for (const y of [40, 82]) {
		const m = svg.match(new RegExp(`<text x="([^"]*)" y="${y}" text-anchor="end"[^>]*font-weight="700"[^>]*>([^<]*)</text>(?:<text x="([^"]*)" y="${y}" text-anchor="start"[^>]*>([^<]*)</text>)?`));
		if (m !== null) rows.push({ valueX: m[1], valueText: unescapeXml(m[2]), unitX: m[3], unitText: m[4] === undefined ? '' : unescapeXml(m[4]) });
	}
	if (rows.length === 0) return null;
	const columns = twoRowColumns(rows, DIAL_OVERFLOW_RECTS);
	if (!rows.every((row) => row.valueX === columns.valueEndX.toFixed(1) && (row.unitText === '' || row.unitX === columns.unitX.toFixed(1)))) return null;
	const { x, w } = columns.trend;
	const count = Math.floor(w);
	return { right: x + w, lastColumnX: x + ((count - 0.5) * w) / count, pxPerS: w / 60, values: rows.map((row) => row.valueText) };
}

/** A run whose newest point sits in the strip's or row's last column. */
const endsAtRight = (run, lastColumnX, right) => lastX(run) >= lastColumnX - 1.5 && lastX(run) <= right;
const keyEndsAtRight = (run) => endsAtRight(run, KEY_LAST_COLUMN_X, KEY_RIGHT);

/** A list of runs whose newest two are split by at least `seconds`. */
function gapAtLeast(list, seconds, pxPerS) {
	if (list.length < 2) return false;
	const gap = firstX(list.at(-1)) - lastX(list.at(-2));
	return gap >= seconds * pxPerS;
}

/** The dial's temperature row as a time axis, or null on any other face. */
function dialTop(svg) {
	if (!windowed(svg)) return null;
	const axis = dialAxis(svg);
	return axis === null ? null : { ...axis, runs: topRuns(svg), ram: bottomRuns(svg) };
}

let scenarioError = null;
let host = null;
try {
	// The sibling's deck settings: a theme already chosen (nothing for a migration to write) and a 500 ms Read every.
	host = await startMock({ fixture: live(LIVE_VALUE), globals: { theme: 'void', pollIntervalMs: '500' } });
	const keyFrames = [];
	const keyTimes = [];
	const dialFrames = [];
	const dialTimes = [];
	let scanned = 0;
	let carried = 0;
	/** Moves every new frame message into the per-context lists, stamped with the time the mock host received it. */
	const collect = () => {
		for (; scanned < host.messages.length; scanned++) {
			const message = host.messages[scanned];
			if (message.event !== 'setImage' && message.event !== 'setFeedback') continue;
			const at = host.traffic[carried++]?.at ?? Date.now();
			const svg = decodeSvg(message.payload?.image ?? message.payload?.canvas);
			if (svg === null) continue;
			if (message.context === 'ctx-key') {
				keyFrames.push(svg);
				keyTimes.push(at);
			} else if (message.context === 'ctx-dial') {
				dialFrames.push(svg);
				dialTimes.push(at);
			}
		}
	};
	/** Waits for a frame, counted from now, that satisfies `predicate`, and reports the leg either way. */
	const expectFrame = async (frames, name, predicate, timeoutMs) => {
		collect();
		const start = Date.now();
		let from = frames.length;
		while (Date.now() - start < timeoutMs) {
			collect();
			for (; from < frames.length; from++) {
				if (predicate(frames[from])) {
					check(name, true, `after ${((Date.now() - start) / 1000).toFixed(1)} s`);
					return;
				}
			}
			await sleep(150);
		}
		check(name, false, `no matching frame within ${timeoutMs / 1000} s (last: ${frames.at(-1)?.slice(0, 160) ?? 'none'})`);
	};
	/** Waits for a key frame and a dial frame that satisfy `keyOk` / `dialOk`, both counted from now: a dial sends a status face
	 * once (identical frames are deduped), so it may land while the key is still being waited for. */
	const expectBoth = (name, keyOk, dialOk, timeoutMs) => Promise.all([expectFrame(keyFrames, `key: ${name}`, keyOk, timeoutMs), expectFrame(dialFrames, `dial: ${name}`, dialOk, timeoutMs)]);
	const settingsWrites = () => host.messages.filter((m) => m.event === 'setSettings' || m.event === 'setGlobalSettings');
	const appearBoth = () => {
		host.appear('ctx-key', 'reading', KEY_SETTINGS, 0);
		host.appear('ctx-dial', 'dial', DIAL_SETTINGS, 0);
	};
	appearBoth();

	// 1. Live: a line that grows from the right edge, on the key's strip and on both dial rows, measured in each one's own seconds.
	await expectBoth(
		'live -> a time-axis line at least 4 s long, ending at the right edge',
		(svg) => windowed(svg) && runs(svg).length === 1 && keyEndsAtRight(runs(svg)[0]) && lastX(runs(svg)[0]) - firstX(runs(svg)[0]) >= 4 * KEY_PX_PER_S,
		(svg) => {
			const d = dialTop(svg);
			return d !== null && d.runs.length === 1 && d.ram.length === 1 && endsAtRight(d.runs[0], d.lastColumnX, d.right) && endsAtRight(d.ram[0], d.lastColumnX, d.right) && lastX(d.runs[0]) - firstX(d.runs[0]) >= 4 * d.pxPerS;
		},
		10000
	);

	// 2. Every source fails: the status screens. Held at least 3 s, so the gap below is the outage and not the detection.
	const faultAt = Date.now();
	host.setFixture({ public: { fault: 1 }, smc: { fault: 1, value: LIVE_VALUE }, health: { fault: 1 } });
	await expectBoth('every source fails -> the status screens', (svg) => svg.includes(NO_DATA), (svg) => svg.includes(NO_DATA), 12000);
	await sleep(Math.max(1000, faultAt + 3000 - Date.now()));

	// 3. The sources answer again: the line returns with a gap where nothing came in.
	host.setFixture(live(LIVE_VALUE));
	await expectBoth(
		'the sources answer again -> two runs with a gap of at least 2.5 s between them, the newest at the right edge',
		(svg) => windowed(svg) && gapAtLeast(runs(svg), 2.5, KEY_PX_PER_S) && runs(svg).at(-1).length >= 2 && keyEndsAtRight(runs(svg).at(-1)),
		(svg) => {
			const d = dialTop(svg);
			return d !== null && gapAtLeast(d.runs, 2.5, d.pxPerS) && d.runs.at(-1).length >= 2 && endsAtRight(d.runs.at(-1), d.lastColumnX, d.right);
		},
		10000
	);
	await sleep(2000);

	// 4. Every source stops answering. The provider keeps the last rows for TTL_MS after their own acquisition, so the last values
	//    (end dot on) stay up until then; only then does the status screen come.
	collect();
	const keyBeforeHold = keyFrames.length;
	const dialBeforeHold = dialFrames.length;
	const holdAt = Date.now();
	host.setFixture({ ...live(LIVE_VALUE), hold: EVERY_SOURCE });
	await expectBoth('every source silent -> the status screens', (svg) => svg.includes(NO_DATA), (svg) => svg.includes(NO_DATA), TTL_MS + 5000);
	collect();
	for (const [who, frames, times, from, dot] of [['key', keyFrames, keyTimes, keyBeforeHold, 'r="5"'], ['dial', dialFrames, dialTimes, dialBeforeHold, 'r="3.5"']]) {
		const gone = frames.findIndex((svg, i) => i >= from && svg.includes(NO_DATA));
		const held = gone > 0 ? frames[gone - 1] : '';
		const heldMs = gone > 0 ? times[gone] - holdAt : Number.NaN;
		check(
			`${who}: every source silent -> the last values and the end dot stay up for the reading TTL first`,
			heldMs >= TTL_MS - 1000 && windowed(held) && held.includes(dot),
			`${NO_DATA} ${(heldMs / 1000).toFixed(1)} s after the hold; the face before it ${windowed(held) ? 'drew the line' : 'drew no line'}${held.includes(dot) ? ' with the end dot' : ' without the end dot'}`
		);
	}
	await sleep(1000);

	// 5. The sources answer again. The held reads settle first, acquired when the hold began and so past the TTL now: no sample.
	//    The fixture moves to a new value at the release, so a held read taken as a sample would draw the old one.
	collect();
	const keyBeforeRelease = keyFrames.length;
	const dialBeforeRelease = dialFrames.length;
	const releaseAt = Date.now();
	host.setFixture(live(RETURN_VALUE));
	const quietS = (releaseAt - holdAt) / 1000 - 1.5;
	await expectBoth(
		`the sources answer again -> the line returns after a second gap of at least ${quietS.toFixed(1)} s`,
		(svg) => windowed(svg) && runs(svg).length >= 3 && gapAtLeast(runs(svg), quietS, KEY_PX_PER_S) && runs(svg).at(-1).length >= 2 && keyEndsAtRight(runs(svg).at(-1)),
		(svg) => {
			const d = dialTop(svg);
			return d !== null && d.runs.length >= 3 && gapAtLeast(d.runs, quietS, d.pxPerS) && d.runs.at(-1).length >= 2 && endsAtRight(d.runs.at(-1), d.lastColumnX, d.right);
		},
		12000
	);
	collect();
	const oldValue = `${LIVE_VALUE.toFixed(1)}`;
	const keyAfter = keyFrames.slice(keyBeforeRelease);
	const dialAfter = dialFrames.slice(dialBeforeRelease);
	check(
		'key: the held reads, past the TTL, are no sample: no frame after the release draws their value',
		keyAfter.length > 0 && keyAfter.every((svg) => !svg.includes(`>${oldValue}<`)),
		`${keyAfter.filter((svg) => svg.includes(`>${oldValue}<`)).length} of ${keyAfter.length} frames draw ${oldValue}`
	);
	check(
		'dial: the held reads, past the TTL, are no sample: no frame after the release draws their value',
		dialAfter.length > 0 && dialAfter.every((svg) => !(dialAxis(svg)?.values ?? []).includes(oldValue)),
		`${dialAfter.filter((svg) => (dialAxis(svg)?.values ?? []).includes(oldValue)).length} of ${dialAfter.length} frames draw ${oldValue}`
	);
	await sleep(1500);

	// 6. A page change away and back, past the release grace, so the reading generation ends and the next one starts. The first
	//    frame back is the status screen, never the last values drawn live, and once data comes again the line restarts after
	//    a gap as long as the whole time away.
	const disappearAt = Date.now();
	host.event('ctx-key', 'willDisappear');
	host.event('ctx-dial', 'willDisappear');
	await sleep(Math.max(RELEASE_GRACE_MS + 500, PAGE_AWAY_MS));
	collect();
	const keyBack = keyFrames.length;
	const dialBack = dialFrames.length;
	appearBoth();
	await expectBoth('page back after the release grace -> the status screens', (svg) => svg.includes(PENDING), (svg) => svg.includes(PENDING), 4000);
	collect();
	check('key: page back -> its first frame is the status screen, never the last values drawn live', keyFrames[keyBack]?.includes(PENDING) === true, keyFrames[keyBack]?.slice(0, 160) ?? 'no frame');
	check('dial: page back -> its first frame is the status screen, never the last values drawn live', dialFrames[dialBack]?.includes(PENDING) === true, dialFrames[dialBack]?.slice(0, 160) ?? 'no frame');
	// Slack: the last read before the page change (one Read every) and a column of rounding at each end.
	const awayS = (Date.now() - disappearAt) / 1000 - 1.5;
	await expectBoth(
		`live again -> the line restarts at the right edge after a gap of at least ${awayS.toFixed(1)} s`,
		(svg) => windowed(svg) && runs(svg).length >= 4 && gapAtLeast(runs(svg), awayS, KEY_PX_PER_S) && runs(svg).at(-1).length >= 2 && keyEndsAtRight(runs(svg).at(-1)),
		(svg) => {
			const d = dialTop(svg);
			return d !== null && d.runs.length >= 4 && gapAtLeast(d.runs, awayS, d.pxPerS) && d.runs.at(-1).length >= 2 && endsAtRight(d.runs.at(-1), d.lastColumnX, d.right);
		},
		10000
	);
	await sleep(1500);

	// 7. The °F display switch, the Mac's only unit change: the same runs in the same shape (each trend self-normalizes, so a
	//    positive affine map draws the same y), now labeled °F.
	collect();
	const keyBefore = runs(keyFrames.at(-1) ?? '');
	const dialBefore = dialTop(dialFrames.at(-1) ?? '');
	const sameShape = (a, b) => a.length === b.length && a.every((run, i) => run.map((p) => p.y).join() === b[i].map((p) => p.y).join());
	host.settings('ctx-key', { ...KEY_SETTINGS, fahrenheit: true });
	host.settings('ctx-dial', { ...DIAL_SETTINGS, fahrenheit: true });
	await expectFrame(keyFrames, 'key: °F display -> the same runs in the same shape, labeled °F', (svg) => svg.includes('°F') && windowed(svg) && sameShape(runs(svg), keyBefore), 5000);
	await expectFrame(dialFrames, 'dial: °F display -> the temperature row keeps its runs in the same shape, labeled °F', (svg) => {
		const d = dialTop(svg);
		return svg.includes('°F') && d !== null && dialBefore !== null && sameShape(d.runs, dialBefore.runs);
	}, 5000);
	check('key: before the switch it drew more than one °C run', keyBefore.length >= 4, `${keyBefore.length} runs`);

	// Payload and settings across the whole run.
	collect();
	const keyMax = Math.max(...keyFrames.filter(windowed).map((svg) => svg.length));
	const dialMax = Math.max(...dialFrames.filter(windowed).map((svg) => svg.length));
	check(`every windowed key frame <= ${KEY_BUDGET} characters`, keyMax <= KEY_BUDGET, `largest ${keyMax}`);
	check(`every windowed dial frame <= ${DIAL_BUDGET} characters`, dialMax <= DIAL_BUDGET, `largest ${dialMax}`);
	check('no action or global settings written (appear, ticks, outages, a page change, a unit switch)', settingsWrites().length === 0, JSON.stringify(settingsWrites().map((m) => ({ event: m.event, context: m.context }))));
	check('the plugin process survived the run', host.exit() === undefined, JSON.stringify(host.exit() ?? null));
} catch (error) {
	scenarioError = error;
} finally {
	await host?.stop();
}

if (scenarioError) {
	console.error(scenarioError);
	failures += 1;
}
for (const required of [
	'key: live -> a time-axis line at least 4 s long, ending at the right edge',
	'dial: live -> a time-axis line at least 4 s long, ending at the right edge',
	'key: every source fails -> the status screens',
	'dial: every source fails -> the status screens',
	'key: every source silent -> the last values and the end dot stay up for the reading TTL first',
	'dial: every source silent -> the last values and the end dot stay up for the reading TTL first',
	'key: the held reads, past the TTL, are no sample: no frame after the release draws their value',
	'dial: the held reads, past the TTL, are no sample: no frame after the release draws their value',
	'key: page back -> its first frame is the status screen, never the last values drawn live',
	'dial: page back -> its first frame is the status screen, never the last values drawn live',
	'key: °F display -> the same runs in the same shape, labeled °F',
	'dial: °F display -> the temperature row keeps its runs in the same shape, labeled °F'
]) {
	if (!checksRun.includes(required)) {
		console.log(`FAIL  required leg did not run: ${required}`);
		failures += 1;
	}
}
console.log(failures === 0 ? `\nTREND WINDOW E2E: ALL ${checksRun.length} CHECKS PASSED` : `\nTREND WINDOW E2E: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
