import setupArt from './setup-art';
import type { SensorSnapshot } from '../hwinfo/types';
import type { PollerStatus } from '../poller';
import type { StatusKeyOptions } from '../ui/key-renderer';
export { keyLabel, noSelectionScreen } from '../ui/state-screens';
export { savedReadingName } from './saved-names';
/** Each face's second line is the first step its panel hint names, so the key and the settings panel never give different advice. */
const COPY: Record<string, { lines: [string,string]; hint: string; accent: string; icon: StatusKeyOptions['icon'] }> = {
	pending: { lines: ['Reading sensors','please wait'], hint: 'Readings appear after the first successful sample.', accent:'#4cc2ff', icon:'clock' },
	busy: { lines: ['Source busy','check again'], hint: 'The first read has not finished after 15 seconds. Choose Check again.', accent:'#f5a623', icon:'clock' },
	'no-readable-sensors': { lines: ['No sensor data','copy report'], hint: 'No readable sensors were found. Choose Copy support report under Advanced, Support.', accent:'#f5a623', icon:'warning' },
	'access-denied': { lines: ['Access denied','copy report'], hint: 'macOS denied a read. Choose Copy support report under Advanced, Support.', accent:'#ff5d52', icon:'lock' },
	'unsupported-platform': { lines: ['Needs macOS','check requirements'], hint: 'The Node runtime is not macOS on arm64 or x86_64. Open Installation and requirements in the docs.', accent:'#ff5d52', icon:'warning' },
	'bridge-failed': { lines: ['Bridge failed','reopen Stream Deck'], hint: 'The native reader could not load. Quit and reopen Stream Deck; if it still fails, reinstall Mac Sensors and choose Copy support report.', accent:'#ff5d52', icon:'warning' },
	'font-missing': { lines: ['Tahoma needed','Open Font Book'], hint: 'Install Tahoma Bold in Font Book, then choose Check again.', accent:'#4cc2ff', icon:'warning' },
	'source-error': { lines: ['Source error','copy report'], hint: 'The sensor source could not be read. Choose Copy support report under Advanced, Support.', accent:'#ff5d52', icon:'warning' },
	stale: { lines: ['Not updating','check again'], hint: 'No recent measurement is available. Choose Check again.', accent:'#f5a623', icon:'clock' }
};
function copy(status: PollerStatus): typeof COPY[string] { return COPY[status.state === 'unavailable' ? status.reason : 'stale'] ?? COPY['source-error']!; }
export function statusScreen(status: PollerStatus): StatusKeyOptions | null { return status.state === 'ok' ? null : { ...copy(status), ...(status.state === 'unavailable' && status.reason === 'font-missing' ? {bitmapDataURI:setupArt.key} : {}) }; }
export function statusDialText(status: PollerStatus): {title:string;value:string;rasterSVG?:string} | null { const lines=copy(status).lines; return status.state === 'ok' ? null : {title:lines[0],value:lines[1],...(status.state === 'unavailable' && status.reason === 'font-missing' ? {rasterSVG:`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="100"><image width="200" height="100" xlink:href="${setupArt.dial}"/></svg>`}: {})}; }
/** What a joined strip draws on every slice in place of its panes while the source is down: the independent dial's words, or its fixed pixels without Tahoma. Null while ok or pending, so a start, a page return or a wake never flashes a message over the strip. */
export function stripStatusText(status: PollerStatus): ReturnType<typeof statusDialText> { return status.state === 'unavailable' && status.reason !== 'pending' ? statusDialText(status) : null; }
export function statusSentence(status: PollerStatus): string { return status.state === 'ok' ? '' : copy(status).hint; }
type Snapshot = Pick<SensorSnapshot, 'resting'>;
/** How a saved reading at rest is told: its own name, the face's two lines, the strip's word and the panel's hint. */
export interface RestingReading { name: string; lines: [string, string]; word: string; hint(kind: 'key' | 'dial', shown?: string): string }
const NO_VALUE: [string, string] = ['No value now', 'back by itself'];
const NO_ESTIMATE: [string, string] = ['No estimate', 'back by itself'];
/** When macOS gives each battery time (native/hwmac/collectors.c hwmac_battery_from): the rule, never which half of it applies now. */
const BATTERY_TIME: Record<string, string> = {
	'mac:v1:health:battery-time-to-empty:minutes.v1': 'macOS gives this estimate only on battery power, and needs a moment to work it out.',
	'mac:v1:health:battery-time-to-full:minutes.v1': 'macOS gives this estimate only while the battery charges, and needs a moment to work it out.'
};
/** Null for a reading that is live, absent or unknown, so only a reading the provider vouches for is told to wait. `shown` is the headline of a face that is all at rest; without it the reading is one dash among others. */
export function restingReading(snapshot: Snapshot | undefined, key: string | undefined): RestingReading | null {
	const name = key === undefined ? undefined : snapshot?.resting?.get(key)?.name;
	if (key === undefined || name === undefined) return null;
	const why = Object.hasOwn(BATTERY_TIME, key) ? BATTERY_TIME[key] : undefined;
	const cause = why ?? (key.startsWith('mac:v1:computed:') ? 'Mac Sensors works it out from other sensors, and at least one of them has no usable value to give right now.' : 'This Mac has the sensor, but it has no usable value to give right now.');
	return {
		name, lines: why === undefined ? NO_VALUE : NO_ESTIMATE, word: why === undefined ? 'no value' : 'no estimate',
		hint: (kind, shown) => `The ${kind} shows ${shown === undefined ? `a dash for ${name}` : `"${shown}"`}. ${cause} The ${why === undefined ? 'value' : 'time'} comes back by itself; you don't need to change anything.`
	};
}
/** The row label for a configured reading the snapshot does not publish: its own name while it rests, else the same words as its key face. */
export function missingRowLabel(snapshot?: Snapshot, key?: string): string { return restingReading(snapshot, key)?.name ?? 'Sensor missing'; }
/**
 * The face for `keys` when none of them reports. All at rest: a calm face that asks for nothing. Otherwise the saved reading is
 * absent on this Mac: checking again cannot bring it back, so the face names the panel remedy (the shared copy's words).
 */
export function missingReadingScreen(snapshot?: Snapshot, keys: readonly (string | undefined)[] = []): StatusKeyOptions {
	const resting = keys.filter(key => key !== undefined).map(key => restingReading(snapshot, key)), first = resting[0];
	if (!first || resting.includes(null)) return {icon:'question',accent:'#f5a623',lines:['Sensor missing','pick again']};
	return {icon:'clock',accent:'#4cc2ff',lines:resting.every(reading => reading?.lines === first.lines) ? first.lines : NO_VALUE};
}
