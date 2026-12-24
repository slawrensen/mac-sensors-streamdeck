// npm run test:mac:core runs the copied tests again with the Mac's own poller, status words and font measurements
// (tsconfig.mac.json); npm test runs them with the upstream ones. Every copied test runs, so a new one from a core sync does too, and a
// test that fails here must be listed below with the reason. A listed test that passes fails the run, so no entry outlives its cause.
import path from 'node:path';
import {run} from 'node:test';
import {inspect} from 'node:util';

const GOLDEN='compares bytes recorded with the upstream font measurements';
const STATUS='expects the upstream status words; test/mac/state-screens.test.ts holds the Mac ones';
const SIZES='pins sizes and cuts chosen with the upstream font measurements';
const POLLER='drives the upstream poller module, which a Mac action does not read';
const LOWER='expects the label at y=20; the Mac draws it at y=22 for its lens margin (test/mac/lens-fit.test.ts)';
const FIELD='reads a row number\'s color against the look behind it; a Mac draws the number on an alert field where the alert color alone would not show (Ember\'s amber), and test/mac/faces.test.ts holds every word to 4.5:1 on what is behind it';
const SEGOE='expects or measures Segoe UI, which a Mac never draws';
/** Whole files, where a list would say nothing: format-legacy compares recorded faces, and 264 of its 495 tests fail with the Mac measurements. */
export const NOT_ON_MAC={'test/format-legacy.test.ts':GOLDEN};
/** Tests that fail with the Mac modules, by name; * stands for a generated part. */
export const MAC_DIFFERENCES={
	'test/back-face.test.ts':{
		'status screens keep the hook on every layout\'s degraded face':STATUS,
		'a Bar or sparkline strip gets a left mask under the hook; plain faces do not':'expects a mask over the bar\'s first fifth; a Mac starts the bar right of the arrow, so a low reading stays visible (test/mac/faces.test.ts)'},
	'test/detail-faces.test.ts':{
		'stays operable through unavailable data and a missing primary':STATUS,
		'an empty slot is just the themed face; unavailable shows the status art':STATUS,
		'status screens ride every density':STATUS,
		'dual chunk':GOLDEN,'triple chunk':GOLDEN,'quad chunk with the shared badge':GOLDEN},
	'test/deck-art.test.ts':{
		'Stars and Nebula keep their pinned bytes, whatever Dusk draws':GOLDEN,
		'draw exactly the pinned SVG (Stars, Dusk and Nebula x every theme x key layouts, dial views and a strip slice, at fixed places on a + XL)':GOLDEN},
	'test/dial-background.test.ts':{
		'built-in text keeps 4.5:1 on the hardest panel (on the band for the selected two-row row), in Theme and Dim; Custom stays exact':FIELD,
		'rings dark themes in black and Paper in its background; built-in text keeps 4.5:1 against the ring':FIELD,
		'every word keeps 4.5:1 on its look\'s guaranteed surface (Glass\'s hardest panel and band, the Tint and Outline edge), in Theme and Dimmed text, with type accents on and off':FIELD,
		'keeps the alert expression: the bar fill in the single view, the value color in an overview, resolved on the look\'s surface':FIELD,
		'cuts a two-row second line to the room the value leaves, in both fonts':SEGOE,
		'draw exactly the pinned SVG (Glass, Tint, Outline and Clear; every view and a status face; Tahoma and Segoe UI; a dark and a light theme; accent words on the three looks that take them)':GOLDEN},
	'test/dial-sensor-colors.test.ts':{
		'default faces since 1.6.0: the fd1cab6 golden holds once exactly the enumerated text fills are put back':GOLDEN,
		'the docs gallery draws the golden-pinned Void faces: what the runtime composes for those settings, not a look-alike':GOLDEN},
	'test/key-background.test.ts':{
		'a Back tile\'s graph starts clear of the hook instead of under a mask':SIZES,
		'cuts a three-row label to the room its value leaves, pricing fallback glyphs at their measured width':SEGOE,
		'draw exactly the pinned SVG (four looks x every layout, the Back tile, a snoozed and an alerting face; Tahoma and Segoe UI; a dark and a light theme; accent words)':GOLDEN},
	'test/reading-format-faces.test.ts':{
		'quad: formatted cells keep their exact text at one shared, measured size':SIZES,
		'a fixed-unit quad on Glass and a pinned dual on Tint read as the format says':SIZES},
	'test/reading-format-fallback.test.ts':{
		'a whole number too wide even at 16 px takes the quad\'s four glyphs at the cell\'s normal size':SIZES,
		'a cell that takes its whole number keeps its own size; cells with their exact text share theirs':SIZES},
	'test/shared-looks.test.ts':{
		'follows a shared look exactly as its own look would draw (the pinned goldens), and its own look wins':GOLDEN,
		'follows the shared Words in the accent color, and its own false keeps plain words':GOLDEN},
	'test/strip-readout.test.ts':{'every scene draws its recorded bytes':GOLDEN},
	'test/strip-word-tabs.test.ts':{
		'Nebula, the owner\'s look, draws integration\'s bytes':GOLDEN,
		'Theme and the other art looks draw integration\'s bytes':GOLDEN,
		'a see-through frame without its tabs is integration\'s: no word, no line, no bucket moved':GOLDEN},
	'test/compat.test.ts':{
		'single key, plain (no sparkline field ever set)':GOLDEN,
		'single key with the legacy sparkline':GOLDEN,
		'single key with a stat badge, type accent and sparkline':GOLDEN,
		'dual layout defaults':GOLDEN,
		'quad layout defaults':GOLDEN,
		'quad micro-label variant (pinned at the adaptive-label change)':GOLDEN,
		'dial with no thresholds: track and fill only, exactly as before':GOLDEN,
		'dial at full bar with an inline badge':GOLDEN,
		'three-row overview defaults':GOLDEN,
		'two-row view defaults':GOLDEN},
	'test/dial-alerts-legacy.test.ts':{
		'overview*':GOLDEN,
		'two rows, scoped to °C: *':GOLDEN},
	'test/dial-alerts.test.ts':{
		'each tick steps the dial\'s alerts before the face is drawn, and a dwell lands on time alone':POLLER,
		'a unit stamp that lands on a held tick draws on that tick':POLLER,
		'a hidden dial\'s session takes the new data that comes while it is away, held ticks between':POLLER,
		'a Control reset reaches a hidden dial as it does a visible one: the held reading starts both sessions':POLLER,
		'a snooze survives a page flip within 30 minutes, and is gone past it':POLLER,
		'the snooze gesture silences what shows now, says so, and writes nothing':POLLER,
		'time away while nothing was read never counts toward Alert after: the wait starts again on return':POLLER,
		'a snooze command that reaches a hidden dial while nothing is read steps nothing on the old data':POLLER,
		'while the poller rides out a source reopen on its last values, the store is left alone':POLLER},
	'test/dial-renderer.test.ts':{
		'title truncates with an ellipsis':SIZES,
		'an opaque bg mask separates the label run from its row\'s value (estimate insurance)':SIZES,
		'labels budget per row, against their OWN value, not the widest row\'s':SIZES,
		'the stats never clip; only the context text yields (fill-to-width ellipsis)':SIZES,
		'a name in the middle band drops to 12px and stays whole (no ellipsis)':SIZES,
		'values ellipsize at 12 glyphs and units at 4; the ladder sizes the truncated text':SIZES,
		'kbps: a unit the slot already held keeps x=172 and the value keeps x=168':SIZES,
		'KB/s: a unit the slot already held keeps x=172 and the value keeps x=168':SIZES,
		'the label budget and its mask follow the moved value column':SIZES},
	'test/face-font.test.ts':{
		'follows the deck settings and repaints only when it changes':SEGOE,
		'keeps the 1.6.0 title sizes: CPU Package at 20 px, Total CPU Usage whole at 16':SIZES,
		'a three-row key draws the hardware photo\'s Core Max whole at 12 px, its unit against the value':SIZES,
		'a single key\'s value keeps its 1.6.0 size while its ink stays inside the lens span':SIZES,
		'names Segoe UI alone':SEGOE},
	'test/history-faces.test.ts':{
		'a key with a window and interest draws the timeline; a window with no tier keeps the recent-samples line':POLLER,
		'a key asks on appear, repeats harmlessly on a replay, replaces on settings and releases on disappear':POLLER,
		'a key without a window keeps the status-only tick gate; with one, history moving repaints':POLLER,
		'a two-row dial keeps interest equal to its visible rows and releases it on disappear':POLLER},
	'test/history-frames.test.ts':{'*':POLLER},
	'test/history-legacy.test.ts':{
		'key: *sparkline*':GOLDEN,
		'key: window*':GOLDEN,
		'key: bar with window':GOLDEN,
		'key: ring with window':GOLDEN,
		'key: none with window':GOLDEN,
		'key: triple with window':GOLDEN,
		'key: quad with window':GOLDEN,
		'dial: overview with window':GOLDEN,
		'dial: two rows*':GOLDEN},
	'test/i18n-pseudo.test.ts':{'Segoe UI key status faces: recorded, the fixed-size lines run off the key':SEGOE},
	'test/ink-fit.test.ts':{
		'a title takes a larger size only where the lens shows its ink or 1.6.0 drew it there':SIZES,
		'a single value keeps 1.6.0\'s size while it draws there as 1.6.0 did':SIZES,
		'status lines fit the lens, and a Back tile\'s sub-line clears the return hook':SIZES,
		'three-row labels keep a measured clear gap to their value instead of a 5 px advance gap':SIZES,
		'a quad micro-label draws at 14 px wherever its ink stays inside the cell\'s lens side':LOWER,
		'three-row dials keep 1.6.0\'s context name size, row labels and value size':SIZES},
	'test/key-press.test.ts':{
		'Alert after shows the level once it lasted, repainting while the values hold still':POLLER,
		'an opted-in key snoozes on the press that finds it alerting, and the next press acts normally':POLLER,
		'without the opt-in, a press while alerting keeps its own action':POLLER,
		'tap cycles; hold opens details: the tap snoozes, the hold still opens details':POLLER},
	'test/key-renderer.test.ts':{
		'7 chars → 32px':SIZES,
		'8 chars → 28px':SIZES,
		'9 chars → 26px':SIZES,
		'12 chars → 26px':SIZES,
		'value y=94, unit y=114, label y=32 without sparkline':SIZES,
		'value y=94, unit y=114, label y=32 with sparkline':SIZES,
		'a name whose ink fits the band renders whole at the 16 floor':SIZES,
		'the ladder floors at the pre-adaptive 16: a truly wide name is cut there, never drawn smaller':SIZES,
		'a parenthesized HWiNFO name renders whole at 16 (narrow-punct glyph class)':SIZES,
		'past the floor the label ellipsizes at the widest fitting prefix':SIZES,
		'a wide 16-char label no longer overflows the 120px band: it ellipsizes':SIZES,
		'badge sits in the shared-badge gap between title and number: bg rect 47,38 50x14, caps on 48':SIZES,
		'ring value sizes step down to keep the widest text inside the inner chord':'pins sizes by length alone; a Mac draws a value smaller where its corner would touch the arc (test/mac/faces.test.ts)',
		'a mid-width bottom label lands on the ladder\'s interior 15px step':SIZES,
		'a row badge takes its width from the label\'s band: the label yields, the badge stays whole':SIZES,
		'both rows keep their own badges, even when they match; neither value shrinks':SIZES,
		'a value\'s size depends on its own text only':SIZES,
		'gaps are characters the device engine draws, never dx (it ignores dx), kept by xml:space':SIZES,
		'default variant: 26/700 values at the four cell centers, each in its slot color':SIZES,
		'14/700 slot-colored micro-labels at top+20, values 24/700 in the theme value color at top+45, units at top+61':LOWER,
		'four wide caps drop back to the old 12px so they clear the lens crop':LOWER,
		'the 4-glyph norm holds the base size; longer steps 4px per glyph to the 12px floor':SIZES,
		'a medium label steps down the ladder but renders whole beside its value':SIZES,
		'peer labels stay within one visible step: short labels cap at the smallest fitted peer + 2':SIZES,
		'interior ladder steps hold: a single-row face lands on 15, 14 and 13':SIZES,
		'the shared value ladder\'s interior 16px step holds':SIZES,
		'a long label yields to its own row\'s value chunk and ellipsizes':'expects one more letter; a Mac keeps a 6 px gap between a cut name and its number (test/mac/faces.test.ts)',
		'a bg mask draws after the label and before the chunk (paint-order clipping)':SIZES,
		'keeps the value whole and shortens only a unit that would leave the band':'prices the value at the upstream size; a Mac draws it smaller, with its unit inside the lens'},
	'test/measure.test.ts':{
		'scales linearly from the 12px calibration':SEGOE,
		'unknown glyphs take a near-worst measured advance (overestimate keeps text inside)':SEGOE,
		'weight 700 runs a flat few percent wider':SEGOE,
		'at the floor, ellipsizes at the widest fitting prefix and trims trailing spaces':SEGOE,
		'minimumSlack tightens the budget':SEGOE,
		'the ellipsis is budgeted at its real label advance, not the footer\'s':SEGOE},
	'test/measurement-integrity.test.ts':{
		'warn: the single view\'s title*':SIZES,
		'warn: the two-row view keeps*':SIZES,
		'crit: the single view\'s title*':SIZES,
		'crit: the two-row view keeps*':SIZES,
		'hidden*':POLLER,
		'replayed single: *':POLLER,
		'replayed overview: *':POLLER,
		'replayed tworow: *':POLLER,
		'replayed: *':POLLER,
		'*: a new appearance seeds its first observed local sample':POLLER,
		'*: restored unavailable or missing history is cleared before rendering':POLLER,
		'settings *':POLLER,
		'adopt *':POLLER,
		'a retained unselected session ends at an observed * boundary before reselection':POLLER,
		'ordinary rotation preserves retained history without counting off-selection samples':POLLER,
		'display-only conversion preserves the physical session during reselection':POLLER,
		'selection completion uses the latest source instead of an older snapshot captured before the host write':POLLER,
		'the two-row view subscribes the series of exactly the rows it shows':POLLER,
		'a threshold edit made while data is away stamps the unit of the reading it was typed for (AX28)':POLLER,
		'a threshold typed while the dial showed its reading missing is anchored by the next reading chosen (AX28)':POLLER,
		'the anchor survives the dial leaving and returning before data does (AX28)':POLLER},
	'test/pi-preview.test.ts':{
		'a stale source stays stale, with its reading resolved':STATUS,
		'a stale Shared Memory source carries its evidence age in whole seconds; nothing else does':STATUS},
	'test/slot-bindings.test.ts':{'a detail slot with no coordinates still registers and releases its poller reference':POLLER},
	'test/strip-dial.test.ts':{
		'a dial whose document no longer joins the strip takes its own face back':POLLER,
		'a dial that leaves draws its own face again byte for byte, with its own settings untouched':POLLER,
		'a joined dial\'s own alerts stop stepping, snooze skips it, and its first step after leaving takes a gap':POLLER,
		'an independent dial next to a strip keeps its own path':POLLER},
	'test/strip-frame-scratch.test.ts':{'draws byte for byte what it drew before its scratch was reused, whatever was drawn in between':GOLDEN},
	'test/strip-meter-looks.test.ts':{'the Meters corpus (every look, both decks, whole and split, paused, states, the Screens frames) keeps every byte':'pins the ends 0 and 1.00 under a reading with no value, history or limit; a Mac prints no scale there (test/mac/resting.test.ts)'},
	'test/strip-legacy-golden.test.ts':{'every scene draws the same bytes':GOLDEN},
};
export const macTests=copiedTests=>copiedTests.filter(file=>!Object.hasOwn(NOT_ON_MAC,file));
/** What a run got wrong: a failure with no entry, and an entry that matched a passing test or none. Results are {file,name,passed}. */
export function macProblems(results,differences=MAC_DIFFERENCES) {
	const entries=Object.entries(differences).flatMap(([file,names])=>Object.keys(names).map(name=>({file,name,pattern:new RegExp(`^${name.split('*').map(RegExp.escape).join('.*')}$`,'s')})));
	const matches=(entry,result)=>entry.file===result.file&&entry.pattern.test(result.name);
	return [
		...results.filter(result=>!result.passed&&!entries.some(entry=>matches(entry,result))).map(result=>`${result.file}: "${result.name}" fails with the Mac modules and has no entry`),
		...entries.flatMap(entry=>{const found=results.filter(result=>matches(entry,result));return found.length&&found.every(result=>!result.passed)?[]:[`${entry.file}: the entry "${entry.name}" ${found.length?`matches "${found.find(result=>result.passed).name}", which passes`:'matches no test'}; remove or narrow it`];}),
	];
}
/** Run test files one at a time and collect every test's result; a file that ends before its own summary counts as a failure. */
export async function runTests(files,execArgv=[]) {
	const root=process.cwd(),results=[],finished=new Set();
	for await(const {type,data} of run({files:files.map(file=>path.resolve(file)),concurrency:1,execArgv})) {
		if(type==='test:summary'&&data.file)finished.add(path.relative(root,data.file));
		if((type!=='test:pass'&&type!=='test:fail')||data.details.type==='suite'&&(type==='test:pass'||data.details.error.failureType==='subtestsFailed'))continue;
		results.push({file:path.relative(root,data.file),name:data.name,passed:type==='test:pass',error:data.details.error&&inspect(data.details.error.cause??data.details.error)});
	}
	return [...results,...files.filter(file=>!finished.has(path.normalize(file))).map(file=>({file,name:'(the whole file)',passed:false,error:'The file ended before its tests did.'}))];
}
