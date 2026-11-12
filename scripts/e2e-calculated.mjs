import './lib/no-active-soak.mjs';
// Mac port of the sibling's 1.8 scripts/e2e-calculated.mjs at 9d2d471e: calculated readings end to end, driving the built Mac
// test plugin (build/test-plugin) over the Mac mock host, which plays both the app and the settings panel.
//
// Legs:
//   listing and previewing write nothing; a refused draft and a stale basis write nothing
//   one Save is one shared settings write that keeps every other global field and mints a calc: id, in the documented shape
//   the new reading is in force at once (the app never echoes a plugin's own write): drawn on a key, listed under
//   "Calculated (plugin)" in the sensor tree
//   a definition may use an earlier one, and deleting one another definition uses is refused
//   a key follows an edit of its definition; delete in order; a deleted reading's key shows the missing face, never zero
//   no key's own settings are written at any point
//
// How the sibling's readings map here. The sibling combines two voltages (Core 0 and Core 1 VID, fixed by its producer). The fake
// reader of the test build has no voltage; its only two inputs of one unit are rates: Network in and Network out (B/s), counters
// derived from one public packet (src/mac/provider.ts counterRows), so both come from the same read. They move with every read
// (native/hwmac/addon.c advances the counters per read), so nothing here types a value: each check reads what the plugin's own
// sensor tree reports for the inputs at that moment, and a panel answer is held to the tree read just before and just after it
// (equal trees: one observation). A key's value is held to the frames the keys drawing Network in and Network out sent in the
// same tick. Mac: the sibling's "a sum of voltages is refused" has no exact counterpart, as no two test readings share a unit
// that forbids a sum. The closest is a sum held to the Battery temperature, refused by the same rule and reason (op-not-allowed:
// the first input's unit decides, src/hwinfo/calculated.ts parseRow), with sum left out of the panel's allowed operations for
// that unit; a draft over Battery (°C) and RAM total (B) is refused too (input-units). Neither writes anything.
// Run with `npm run e2e:calculated` (after `npm run build:test`).
import { isDeepStrictEqual } from 'node:util';
import { startMock, sleep, decodeSvg } from './lib/mock-host.mjs';
import { formatMeasurement } from '../src/ui/measure.ts';

const MISSING_ID = 'calc:ZZZZZZZZZZZZZZZZZZZZZZ';
const CALCULATED_SOURCE = 'Calculated (plugin)'; // src/hwinfo/calculated.ts CALCULATED_SOURCE_NAME
const GLOBALS = { theme: 'void', pollIntervalMs: '250', futureGlobal: { keep: 'mine' }, readingLinks: [] };
/** The key whose settings panel is open; every panel request goes through it, as the sibling's do. */
const PANEL = 'missing-calc';
/** The sibling's waits: the source live 10 s, a face 6 s, a panel answer 8 s. */
const LIVE_MS = 10000;
const FACE_MS = 6000;
const REPLY_MS = 8000;
/** How many times a panel answer is bracketed by two tree reads before the run gives up on one observation. */
const SAME_OBSERVATION_TRIES = 20;
/** Frames sent within this of each other belong to one tick (a tick is 250 ms here). */
const SAME_TICK_MS = 100;
/** A key draws two decimals; every wrong operation here is at least a third away. */
const FACE_TOLERANCE = 0.01;
/** Exact arithmetic over one observation, with room for the order of floating-point operations. */
const VALUE_TOLERANCE = 1e-9;

let failures = 0;
const checksRun = [];
/** One named check, printed as the sibling's suites print them, so a missing leg is visible by name. */
const check = (name, ok, detail = '') => {
	checksRun.push(name);
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `: ${detail}`}`);
	if (!ok) failures += 1;
};
/** Polls until the condition holds or the time runs out, and says which, so a leg reports instead of throwing. */
async function waitFor(condition, ms) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (condition()) return true;
		await sleep(50);
	}
	return condition();
}
const near = (actual, expected, tolerance) => Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= tolerance * Math.max(Math.abs(expected), 1e-12);
/** A key face's value and unit: the bold value text and the text after it. */
function faceValue(svg) {
	const m = (svg ?? '').match(/font-weight="700"[^>]*>([^<]+)<\/text><text[^>]*>([^<]+)<\/text>/);
	if (m === null) return null;
	const number = Number(m[1].replace(/,/g, ''));
	return Number.isFinite(number) ? { text: m[1], number, unit: m[2] } : null;
}

let scenarioError = null;
let host = null;
try {
	host = await startMock({ globals: structuredClone(GLOBALS) });
	const panelSince = (from, event) => host.messages.slice(from).filter((m) => m.event === 'sendToPropertyInspector' && m.payload?.event === event).map((m) => m.payload);
	const writesSince = (from) => host.messages.slice(from).filter((m) => m.event === 'setGlobalSettings' || m.event === 'setSettings');
	const globalWritesSince = (from) => host.messages.slice(from).filter((m) => m.event === 'setGlobalSettings');
	/** Every key frame so far, stamped with the time the mock host received it. */
	let scanned = 0;
	let carried = 0;
	const frames = [];
	const collect = () => {
		for (; scanned < host.messages.length; scanned++) {
			const message = host.messages[scanned];
			if (message.event !== 'setImage' && message.event !== 'setFeedback') continue;
			const at = host.traffic[carried++]?.at ?? Date.now();
			frames.push({ index: scanned, at, context: message.context, svg: decodeSvg(message.payload?.image ?? message.payload?.canvas) ?? '' });
		}
		return frames;
	};
	const facesSince = (from, context) => collect().filter((f) => f.index >= from && f.context === context);
	/** One panel request through the open panel, and its answer. */
	async function piRequest(payload, replyEvent) {
		const from = host.messages.length;
		host.request(PANEL, payload);
		const match = (p) => payload.requestId === undefined || p.requestId === payload.requestId;
		await waitFor(() => panelSince(from, replyEvent).some(match), REPLY_MS);
		const reply = panelSince(from, replyEvent).find(match);
		if (reply === undefined) throw new Error(`no answer to ${payload.event}`);
		return reply;
	}
	/** A panel answer and the sensor tree of the observation it was made over: a tree read just before and just after it, equal. */
	async function inOneObservation(payload, replyEvent) {
		for (let attempt = 0; attempt < SAME_OBSERVATION_TRIES; attempt++) {
			const from = host.messages.length;
			host.request(PANEL, { event: 'getSensorTree' });
			host.request(PANEL, payload);
			host.request(PANEL, { event: 'getSensorTree' });
			const ready = () => panelSince(from, 'sensorTree').length >= 2 && panelSince(from, replyEvent).some((p) => p.requestId === payload.requestId);
			await waitFor(ready, REPLY_MS);
			if (!ready()) throw new Error(`no answer to ${payload.event} between two tree reads`);
			const [before, after] = panelSince(from, 'sensorTree');
			if (JSON.stringify(before.groups) === JSON.stringify(after.groups)) return { tree: before, reply: panelSince(from, replyEvent).find((p) => p.requestId === payload.requestId) };
		}
		throw new Error(`${payload.event}: no two tree reads around it saw one observation in ${SAME_OBSERVATION_TRIES} tries`);
	}
	const readingsOf = (tree) => (tree?.groups ?? []).flatMap((g) => g.readings.map((r) => ({ ...r, group: g.name })));
	const readingIn = (tree, key) => readingsOf(tree).find((r) => r.key === key);
	/**
	 * A frame of `context` since `from` whose value `expected` accepts, given the faces the reference keys drew in the same tick
	 * (the frame of each nearest in time, within SAME_TICK_MS), all in one unit. Null while there is none.
	 */
	function tickFace(context, from, references, expected) {
		const all = collect();
		for (const frame of all.filter((f) => f.index >= from && f.context === context)) {
			const value = faceValue(frame.svg);
			if (value === null) continue;
			const paired = references.map((reference) => {
				let best = null;
				for (const f of all) if (f.context === reference && (best === null || Math.abs(f.at - frame.at) < Math.abs(best.at - frame.at))) best = f;
				return best !== null && Math.abs(best.at - frame.at) <= SAME_TICK_MS ? faceValue(best.svg) : null;
			});
			if (paired.some((p) => p === null || p.unit !== value.unit)) continue;
			const want = expected(...paired.map((p) => p.number));
			if (near(value.number, want, FACE_TOLERANCE)) return { frame, value, paired, want };
		}
		return null;
	}

	host.appear(PANEL, 'reading', { readingKey: MISSING_ID, label: 'NO DEF', decimals: '2' }, 0);
	host.pi(PANEL);
	await waitFor(() => panelSince(0, 'preview').some((p) => p.state === 'ok'), LIVE_MS);
	const livePreview = panelSince(0, 'preview').find((p) => p.state === 'ok');
	check('the sensor source is live', livePreview !== undefined);
	await waitFor(() => facesSince(0, PANEL).some((f) => /missing/i.test(f.svg)), FACE_MS);
	const missingFace = facesSince(0, PANEL).findLast((f) => /missing/i.test(f.svg))?.svg ?? facesSince(0, PANEL).at(-1)?.svg ?? '';
	check('a key saved with an undefined calculated id shows the missing-reading face, never zero', /missing/i.test(missingFace) && !/>0(?:\.00)?</.test(missingFace), missingFace.slice(0, 200));
	/** The deck's data unit preference, as the panel's own preview reports it: the editor formats with it. */
	const dataUnits = livePreview?.effective?.dataUnits;

	// The inputs, read from the plugin's own sensor tree once its rates are in (they need a second read); reference keys draw them
	// for the face checks.
	let first = null;
	const ratesIn = () => ['Network in', 'Network out'].every((label) => readingsOf(first).some((r) => r.label === label));
	for (const end = Date.now() + REPLY_MS; Date.now() < end && !ratesIn(); await sleep(250)) first = await piRequest({ event: 'getSensorTree' }, 'sensorTree');
	const byLabel = (label) => readingsOf(first).find((r) => r.label === label);
	const NET_IN = byLabel('Network in');
	const NET_OUT = byLabel('Network out');
	const BATTERY = byLabel('Battery');
	const CYCLES = byLabel('Battery cycles');
	const RAM = byLabel('RAM total');
	check('the sensor tree offers two inputs of one unit and the readings the refusals use', NET_IN !== undefined && NET_OUT !== undefined && NET_IN.unit === NET_OUT.unit && NET_IN.key !== NET_OUT.key && BATTERY?.unit === '°C' && CYCLES !== undefined && RAM !== undefined && RAM.unit !== BATTERY.unit, JSON.stringify(readingsOf(first).map((r) => [r.label, r.unit])));
	if (NET_IN === undefined || NET_OUT === undefined || BATTERY === undefined || CYCLES === undefined || RAM === undefined) throw new Error('the inputs are not in the sensor tree');
	const INPUTS = [NET_IN.key, NET_OUT.key];
	host.appear('ref-in', 'reading', { readingKey: NET_IN.key, label: 'IN', decimals: '2' }, 2);
	host.appear('ref-out', 'reading', { readingKey: NET_OUT.key, label: 'OUT', decimals: '2' }, 3);
	const GENERATED = `Average of ${NET_IN.label} and ${NET_OUT.label}`;

	let mark = host.messages.length;
	const empty = await piRequest({ event: 'getCalculated', requestId: 'c-1' }, 'calculated');
	check('the list starts empty, room for 32', Array.isArray(empty.workspace?.rows) && empty.workspace.rows.length === 0 && empty.workspace.max === 32, JSON.stringify(empty.workspace?.rows));
	const refused = await piRequest({ event: 'previewCalculated', requestId: 'c-2', draft: { op: 'sum', inputs: [BATTERY.key, CYCLES.key] } }, 'calculatedPreview');
	check('Mac: a sum held to a temperature is refused in the preview, and sum is not offered for it', refused.preview?.ok === false && refused.preview.reason === 'op-not-allowed' && Array.isArray(refused.preview.allowedOps) && refused.preview.allowedOps.length > 0 && !refused.preview.allowedOps.includes('sum'), JSON.stringify(refused.preview));
	const units = await piRequest({ event: 'previewCalculated', requestId: 'c-2b', draft: { op: 'avg', inputs: [BATTERY.key, RAM.key] } }, 'calculatedPreview');
	check('Mac: inputs in two units are refused in the preview', units.preview?.ok === false && units.preview.reason === 'input-units', JSON.stringify(units.preview));
	const { tree: atPreview, reply: avg } = await inOneObservation({ event: 'previewCalculated', requestId: 'c-3', draft: { op: 'avg', inputs: INPUTS } }, 'calculatedPreview');
	const inNow = readingIn(atPreview, NET_IN.key);
	const outNow = readingIn(atPreview, NET_OUT.key);
	const expectedAvg = formatMeasurement((0 + inNow.value + outNow.value) / 2, NET_IN.unit, { decimals: 'auto', fahrenheit: false, dataUnits });
	const expectedText = `${expectedAvg.valueText} ${expectedAvg.unitText}`.trim();
	check(`the preview evaluates the draft with the production code (${avg.preview?.display}, inputs ${inNow.display} and ${outNow.display})`, avg.preview?.ok === true && avg.preview.generatedLabel === GENERATED && avg.preview.display === expectedText, JSON.stringify({ preview: avg.preview, expectedText }));
	check('the preview names the inputs and the unit', avg.preview?.expression?.includes(NET_IN.label) === true && avg.preview.expression.includes(NET_OUT.label) && avg.preview.unit === NET_IN.unit, JSON.stringify({ expression: avg.preview?.expression, unit: avg.preview?.unit }));
	check('listing and previewing write nothing', writesSince(mark).length === 0, JSON.stringify(writesSince(mark).map((m) => m.event)));
	const stale = await piRequest({ event: 'applyCalculated', requestId: 'c-4', op: 'create', draft: { op: 'avg', inputs: INPUTS }, baseSignature: 'stale' }, 'calculatedApplied');
	check('a stale basis is refused and writes nothing', stale.ok === false && stale.reason === 'stale-basis' && writesSince(mark).length === 0, JSON.stringify({ ok: stale.ok, reason: stale.reason, writes: writesSince(mark).length }));
	const created = await piRequest({ event: 'applyCalculated', requestId: 'c-5', op: 'create', draft: { op: 'avg', inputs: INPUTS }, baseSignature: empty.workspace.signature }, 'calculatedApplied');
	const createWrites = globalWritesSince(mark);
	check('one Save is one shared settings write and mints a calc: id', created.ok === true && /^calc:[A-Za-z0-9_-]{22}$/.test(created.id ?? '') && createWrites.length === 1, JSON.stringify({ ok: created.ok, reason: created.reason, id: created.id, writes: createWrites.length }));
	const id = created.id;
	const doc = createWrites[0]?.payload ?? {};
	const others = Object.fromEntries(Object.entries(doc).filter(([field]) => field !== 'calculatedReadings'));
	check('every other shared field rides along unchanged', isDeepStrictEqual(others, GLOBALS), JSON.stringify(others));
	check('the stored row is the documented shape', JSON.stringify(doc.calculatedReadings) === JSON.stringify([{ id, op: 'avg', inputs: INPUTS, unit: NET_IN.unit, sensorType: NET_IN.type }]), JSON.stringify(doc.calculatedReadings));

	let since = host.messages.length;
	host.appear('calc-key', 'reading', { readingKey: id, label: 'AVG', decimals: '2' }, 1);
	let shown = null;
	await waitFor(() => (shown = tickFace('calc-key', since, ['ref-in', 'ref-out'], (a, b) => (a + b) / 2)) !== null, FACE_MS);
	check('a key drawing the new reading shows its value at once, without an echo', shown !== null && !/missing/i.test(shown.frame.svg), shown === null ? `last: ${facesSince(since, 'calc-key').at(-1)?.svg.slice(0, 200) ?? 'no frame'}` : `${shown.value.text} ${shown.value.unit} beside ${shown.paired.map((p) => p.text).join(' and ')}`);
	const listedTree = await piRequest({ event: 'getSensorTree' }, 'sensorTree');
	const group = listedTree.groups?.find((g) => g.name === CALCULATED_SOURCE);
	const listedCalc = group?.readings.find((r) => r.key === id);
	check('the sensor tree lists it under Calculated (plugin), the name detail filters match', group?.matchName === CALCULATED_SOURCE && listedCalc?.label === GENERATED, JSON.stringify(group));
	const listedIn = readingIn(listedTree, NET_IN.key);
	const listedOut = readingIn(listedTree, NET_OUT.key);
	check('Mac: in the tree it is the average of its inputs in the same observation', listedCalc !== undefined && near(listedCalc.value, (listedIn.value + listedOut.value) / 2, VALUE_TOLERANCE) && listedCalc.unit === NET_IN.unit, JSON.stringify({ calc: listedCalc?.value, in: listedIn?.value, out: listedOut?.value }));

	mark = host.messages.length;
	const listed = await piRequest({ event: 'getCalculated', requestId: 'c-6' }, 'calculated');
	const nested = await piRequest({ event: 'applyCalculated', requestId: 'c-7', op: 'create', draft: { op: 'diff', inputs: [id, NET_OUT.key] }, baseSignature: listed.workspace.signature }, 'calculatedApplied');
	const { tree: atNested, reply: nestedList } = await inOneObservation({ event: 'getCalculated', requestId: 'c-7-list' }, 'calculated');
	const nestedRow = nestedList.workspace.rows.find((row) => row.id === nested.id);
	const nestedNow = readingIn(atNested, nested.id);
	const outerNow = readingIn(atNested, id);
	check(`a definition may use an earlier one (${nestedRow?.display}: ${outerNow?.display} - ${readingIn(atNested, NET_OUT.key)?.display})`, nested.ok === true && nestedRow?.state === 'ok' && nestedNow !== undefined && nestedRow.display === nestedNow.display && near(nestedNow.value, outerNow.value - readingIn(atNested, NET_OUT.key).value, VALUE_TOLERANCE), JSON.stringify({ ok: nested.ok, reason: nested.reason, row: nestedRow, tree: nestedNow }));
	const blocked = await piRequest({ event: 'applyCalculated', requestId: 'c-8', op: 'delete', id, baseSignature: nested.workspace.signature }, 'calculatedApplied');
	check('deleting a definition another one uses is refused', blocked.ok === false && blocked.reason === 'referenced', JSON.stringify({ ok: blocked.ok, reason: blocked.reason }));
	check('the refusal wrote nothing', globalWritesSince(mark).length === 1, `${globalWritesSince(mark).length} shared writes since the list`);

	since = host.messages.length;
	const edited = await piRequest({ event: 'applyCalculated', requestId: 'c-9', op: 'update', id, draft: { op: 'max', inputs: INPUTS, label: 'Higher rate' }, baseSignature: nested.workspace.signature }, 'calculatedApplied');
	check('an edit of the stored inputs saves', edited.ok === true, JSON.stringify({ ok: edited.ok, reason: edited.reason }));
	let edit = null;
	await waitFor(() => (edit = tickFace('calc-key', since, ['ref-in', 'ref-out'], (a, b) => Math.max(a, b))) !== null, FACE_MS);
	check('the key follows the edited definition at once', edit !== null, edit === null ? `last: ${facesSince(since, 'calc-key').at(-1)?.svg.slice(0, 200) ?? 'no frame'}` : `${edit.value.text} ${edit.value.unit} beside ${edit.paired.map((p) => p.text).join(' and ')}`);
	const stored = host.messages.filter((m) => m.event === 'setGlobalSettings').at(-1)?.payload?.calculatedReadings;
	check('the edit replaced its row in place', JSON.stringify(stored?.[0]) === JSON.stringify({ id, op: 'max', inputs: INPUTS, unit: NET_IN.unit, sensorType: NET_IN.type, label: 'Higher rate' }), JSON.stringify(stored));

	let basis = edited.workspace.signature;
	const dropNested = await piRequest({ event: 'applyCalculated', requestId: 'c-10', op: 'delete', id: nested.id, baseSignature: basis }, 'calculatedApplied');
	check('the dependent definition deletes', dropNested.ok === true, JSON.stringify({ ok: dropNested.ok, reason: dropNested.reason }));
	basis = dropNested.workspace.signature;
	since = host.messages.length;
	const dropped = await piRequest({ event: 'applyCalculated', requestId: 'c-11', op: 'delete', id, baseSignature: basis }, 'calculatedApplied');
	const left = host.messages.filter((m) => m.event === 'setGlobalSettings').at(-1)?.payload?.calculatedReadings;
	check('then the definition itself deletes', dropped.ok === true && JSON.stringify(left) === '[]', JSON.stringify({ ok: dropped.ok, reason: dropped.reason, left }));
	await waitFor(() => facesSince(since, 'calc-key').some((f) => /missing/i.test(f.svg)), FACE_MS);
	const gone = facesSince(since, 'calc-key').findLast((f) => /missing/i.test(f.svg))?.svg ?? facesSince(since, 'calc-key').at(-1)?.svg ?? '';
	check('a key showing a deleted calculated reading says the reading is missing', /missing/i.test(gone) && faceValue(gone) === null && !/>0(?:\.00)?</.test(gone), gone.slice(0, 200));
	check("no key's own settings were written at any point", host.messages.filter((m) => m.event === 'setSettings').length === 0, JSON.stringify(host.messages.filter((m) => m.event === 'setSettings').map((m) => m.context)));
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
	'the sensor source is live',
	'a key saved with an undefined calculated id shows the missing-reading face, never zero',
	'the list starts empty, room for 32',
	'Mac: a sum held to a temperature is refused in the preview, and sum is not offered for it',
	'the preview names the inputs and the unit',
	'listing and previewing write nothing',
	'a stale basis is refused and writes nothing',
	'one Save is one shared settings write and mints a calc: id',
	'every other shared field rides along unchanged',
	'the stored row is the documented shape',
	'a key drawing the new reading shows its value at once, without an echo',
	'the sensor tree lists it under Calculated (plugin), the name detail filters match',
	'deleting a definition another one uses is refused',
	'the refusal wrote nothing',
	'an edit of the stored inputs saves',
	'the key follows the edited definition at once',
	'the edit replaced its row in place',
	'the dependent definition deletes',
	'then the definition itself deletes',
	'a key showing a deleted calculated reading says the reading is missing',
	"no key's own settings were written at any point"
]) {
	if (!checksRun.includes(required)) {
		console.log(`FAIL  required leg did not run: ${required}`);
		failures += 1;
	}
}
for (const prefix of ['the preview evaluates the draft with the production code', 'a definition may use an earlier one']) {
	if (!checksRun.some((name) => name.startsWith(prefix))) {
		console.log(`FAIL  required leg did not run: ${prefix}`);
		failures += 1;
	}
}
console.log(failures === 0 ? `\nCALCULATED E2E: ALL ${checksRun.length} CHECKS PASSED` : `\nCALCULATED E2E: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
