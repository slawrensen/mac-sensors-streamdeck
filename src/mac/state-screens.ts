import setupArt from './setup-art';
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
/** The placeholder row label for a configured reading the snapshot does not publish (the same words as its key face). */
export function missingRowLabel(): string { return 'Sensor missing'; }
/** The saved reading is absent on this Mac: checking again cannot bring it back, so the face names the panel remedy (the shared copy's words). */
export function missingReadingScreen(): StatusKeyOptions { return {icon:'question',accent:'#f5a623',lines:['Sensor missing','pick again']}; }
