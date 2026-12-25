import './lib/no-active-soak.mjs';
// Mac port of the sibling's 1.8 scripts/e2e-key-alerts.mjs at 9d2d471e: the same legs, driving the built Mac test plugin
// (build/test-plugin) over the Mac mock host, whose fixture sets the readings the isolated fake addon reports.
//
// Legs:
//   a reading past Warn recolors the key
//   the opted-in tap snoozes (the theme returns, the band shows, nothing
//   written) and the next tap cycles the stat as usual
//   Alert after holds the level back at first and shows it once it lasted
//   a second reading's own limit recolors a dual key and the other row gives
//   way; without alertRules a dual key alerts on reading 1 alone, as before
//   no key writes its settings outside a stat cycle
//
// The sibling's constant fan is the fixture temperature held at 55 °C, and its advancing temperature is RAM total, a
// constant many orders past any limit typed here, so a limit that wrongly reached it would show at once.
// Run with `npm run e2e:key-alerts` (after `npm run build:test`).
import { startMock, sleep } from './lib/mock-host.mjs';

const TEMP = 'mac:v1:smc:Mac17%2C9:54423154:temp.v1'; // the fixture temperature, held at 55 °C below
const RAM = 'mac:v1:system:memory-total'; // RAM total in bytes, a constant
const WARN_BG = '#E8940D'; // themes.json alerts.warn.bg
const WARN_UNIT = '#503900'; // themes.json alerts.warn.unit
const BAND = /<rect x="10" y="10" width="124" height="3" fill="#[0-9A-Fa-f]{6}"\/>/;
const WAIT_MS = 5000;

let failures = 0;
const checksRun = [];
/** One named check, printed as the sibling's suites print them, so a missing leg is visible by name. */
const check = (name, ok, detail = '') => {
	checksRun.push(name);
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `: ${detail}`}`);
	if (!ok) failures += 1;
};
/** Polls until the condition holds or the time runs out, and says which, so a leg reports instead of throwing. */
async function waitFor(condition, ms = WAIT_MS) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (condition()) return true;
		await sleep(50);
	}
	return condition();
}

let scenarioError = null;
let host = null;
try {
	host = await startMock({ fixture: { smc: { value: 55 } } });
	const face = (context) => host.svg(context) ?? '';
	const writesOf = (context) => host.messages.filter((m) => m.event === 'setSettings' && (context === undefined || m.context === context));
	/** A short press, as the app sends one. */
	const tap = async (context) => {
		host.event(context, 'keyDown');
		await sleep(80);
		host.event(context, 'keyUp');
		await sleep(250);
	};

	// Alerts on the key face.
	host.appear('ctx-warn', 'reading', { readingKey: TEMP, warnValue: '50', alertSnoozeMs: '300000' }, 0);
	await waitFor(() => face('ctx-warn').includes(`fill="${WARN_BG}"`));
	check("a reading past Warn recolors the key", face('ctx-warn').includes(`fill="${WARN_BG}"`));
	await tap('ctx-warn');
	check("the opted-in tap snoozes: the theme returns and the band shows", !face('ctx-warn').includes(`fill="${WARN_BG}"`) && BAND.test(face('ctx-warn')) && writesOf('ctx-warn').length === 0, JSON.stringify({ writes: writesOf('ctx-warn').length }));
	await tap('ctx-warn');
	await waitFor(() => writesOf('ctx-warn').length === 1, 2000);
	check("the next tap cycles the stat as usual", writesOf('ctx-warn').length === 1, JSON.stringify({ writes: writesOf('ctx-warn').length }));

	host.appear('ctx-dwell', 'reading', { readingKey: TEMP, warnValue: '50', alertDwellMs: '2000' }, 1);
	await sleep(700);
	check("Alert after holds the level back at first", face('ctx-dwell') !== '' && !face('ctx-dwell').includes(`fill="${WARN_BG}"`));
	await waitFor(() => face('ctx-dwell').includes(`fill="${WARN_BG}"`));
	check("and shows it once it lasted", face('ctx-dwell').includes(`fill="${WARN_BG}"`));

	host.appear('ctx-dual', 'reading', { readingKey: RAM, secondaryReadingKey: TEMP, keyLayout: 'dual', alertRules: { [TEMP]: { warn: '50', unit: '°C' } } }, 2);
	await waitFor(() => face('ctx-dual').includes(`fill="${WARN_BG}"`));
	check("a second reading's own limit recolors a dual key, and the other row gives way", face('ctx-dual').includes(`fill="${WARN_BG}"`) && face('ctx-dual').includes(`font-weight="700" fill="${WARN_UNIT}"`));
	host.appear('ctx-legacy-dual', 'reading', { readingKey: TEMP, secondaryReadingKey: RAM, keyLayout: 'dual', warnValue: '1000' }, 3);
	await waitFor(() => face('ctx-legacy-dual') !== '');
	await sleep(700);
	check("without alertRules a dual key alerts on reading 1 alone, as before", face('ctx-legacy-dual') !== '' && !face('ctx-legacy-dual').includes(`fill="${WARN_BG}"`));

	check("no key wrote its settings outside a stat cycle", writesOf().every((w) => w.context === 'ctx-warn'), JSON.stringify(writesOf().map((w) => w.context)));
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
	"a reading past Warn recolors the key",
	"the opted-in tap snoozes: the theme returns and the band shows",
	"the next tap cycles the stat as usual",
	"Alert after holds the level back at first",
	"and shows it once it lasted",
	"a second reading's own limit recolors a dual key, and the other row gives way",
	"without alertRules a dual key alerts on reading 1 alone, as before"
]) {
	if (!checksRun.includes(required)) {
		console.log(`FAIL  required leg did not run: ${required}`);
		failures += 1;
	}
}
console.log(failures === 0 ? `\nKEY ALERTS E2E: ALL ${checksRun.length} CHECKS PASSED` : `\nKEY ALERTS E2E: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
