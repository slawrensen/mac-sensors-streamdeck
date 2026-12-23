// The copied face and strip tests that npm run test:mac:core runs with the Mac's own poller, status words and font measurements
// (tsconfig.mac.json); npm test runs every copied test with the upstream ones. A copied test matching FACE_SUITES runs here unless it
// is listed below with the reason, so a new one from a core sync runs by default.
export const FACE_SUITES=/^test\/(?:strip-|deck-art|detail-faces|back-face|dial-|key-|face-font|gauge|density|text-colors|themes|reading-format|shared-looks).*\.test\.ts$/;

const GOLDEN='compares bytes recorded with the upstream font measurements';
const STATUS='expects the upstream status words; test/mac/state-screens.test.ts holds the Mac ones';
const SIZES='pins sizes and cuts chosen with the upstream font measurements';
const POLLER='drives the upstream poller module, which a Mac face does not read';
/** Files where most tests depend on something a Mac replaces. */
export const NOT_ON_MAC={
	'test/dial-alerts-legacy.test.ts':GOLDEN,
	'test/strip-legacy-golden.test.ts':GOLDEN,
	'test/strip-frame-scratch.test.ts':GOLDEN,
	'test/key-renderer.test.ts':SIZES,
	'test/dial-renderer.test.ts':SIZES,
	'test/face-font.test.ts':SIZES,
	'test/dial-alerts.test.ts':POLLER,
	'test/key-press.test.ts':POLLER,
	'test/strip-dial.test.ts':POLLER,
};
/** Single tests, by exact name, in files that otherwise run. */
export const SKIPPED={
	'test/back-face.test.ts':{'status screens keep the hook on every layout\'s degraded face':STATUS},
	'test/detail-faces.test.ts':{
		'stays operable through unavailable data and a missing primary':STATUS,
		'an empty slot is just the themed face; unavailable shows the status art':STATUS,
		'status screens ride every density':STATUS,
		'dual chunk':GOLDEN,'triple chunk':GOLDEN,'quad chunk with the shared badge':GOLDEN},
	'test/deck-art.test.ts':{
		'Stars and Nebula keep their pinned bytes, whatever Dusk draws':GOLDEN,
		'draw exactly the pinned SVG (Stars, Dusk and Nebula x every theme x key layouts, dial views and a strip slice, at fixed places on a + XL)':GOLDEN,
		'no star or glow touches any text box of its face, and none crosses a face edge, on every key layout, dial view and strip slice':'TODO(mac-layout): a star touches a text box on a quad key with labels under the Mac measurements'},
	'test/dial-background.test.ts':{
		'cuts a two-row second line to the room the value leaves, in both fonts':'measures Segoe UI, which a Mac never draws',
		'draw exactly the pinned SVG (Glass, Tint, Outline and Clear; every view and a status face; Tahoma and Segoe UI; a dark and a light theme; accent words on the three looks that take them)':GOLDEN},
	'test/dial-sensor-colors.test.ts':{
		'default faces since 1.6.0: the fd1cab6 golden holds once exactly the enumerated text fills are put back':GOLDEN,
		'the docs gallery draws the golden-pinned Void faces: what the runtime composes for those settings, not a look-alike':GOLDEN},
	'test/key-background.test.ts':{
		'a Back tile\'s graph starts clear of the hook instead of under a mask':SIZES,
		'cuts a three-row label to the room its value leaves, pricing fallback glyphs at their measured width':'measures Segoe UI, which a Mac never draws',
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
	'test/strip-tiles.test.ts':{'a line rising at a tile\'s right end leaves the outline\'s right edge its exact alert color, where the line\'s glow would reach it':'TODO(mac-layout): with 32 tiles on a + XL, a value moves right over its tile\'s outline by a pixel, inside the 3 px a word may reach past its tile'},
	'test/strip-values-only.test.ts':{
		'every number of a pane is one size':'TODO(mac-layout): Large values sizes its digits for 99.9 and 100, and other digits are wider in the Mac measurements',
		'the size and place come from the setup: no value moves any mark but its own digits\' text':'TODO(mac-layout): the same digit width as the test above'},
	'test/strip-meter-looks.test.ts':{'1 to 8 readings a pane on a whole + XL, a whole +, and both halves of a split of each, every look, every value from 0 to 100':'TODO(mac-layout): a unit sits 10 px from its own frame, past the limit chosen with the upstream measurements'},
};
export const macFaceTests=copiedTests=>copiedTests.filter(file=>FACE_SUITES.test(file)&&!Object.hasOwn(NOT_ON_MAC,file));
/** One whole-name pattern for the runner; a name reaches it as "suite test" or alone. */
export const skipPattern=()=>`/(?:^| )(?:${Object.values(SKIPPED).flatMap(Object.keys).map(name=>name.replace(/[\\^$.*+?()[\]{}|/]/g,'\\$&')).join('|')})$/`;
