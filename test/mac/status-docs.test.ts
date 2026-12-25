import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {missingReadingScreen, missingRowLabel, statusDialText, statusScreen} from '../../src/mac/state-screens';
import type {PollerStatus} from '../../src/poller';

/** Every reason the Mac status module words (src/mac/state-screens.ts COPY), and the stale state. */
const REASONS = ['pending', 'busy', 'no-readable-sensors', 'access-denied', 'unsupported-platform', 'bridge-failed', 'font-missing', 'source-error'] as const;
const page = fs.readFileSync('docs/status-screens.md', 'utf8');

// The Mac counterpart of the copied state-screens case "names every key and dial face line": a Mac draws its status faces from
// its own module, not the shared string catalog, so these are the lines a Mac key or dial can show, and the page must name each.
test('docs/status-screens.md names every line a Mac key or dial status face draws', () => {
	const statuses: PollerStatus[] = [...REASONS.map(reason => ({state: 'unavailable', reason, message: ''}) as PollerStatus), {state: 'stale', snapshot: {} as never, source: 'mac', staleForMs: 20_000} as PollerStatus];
	const lines = new Set<string>([...missingReadingScreen().lines, missingRowLabel()]);
	for (const status of statuses) {
		for (const line of statusScreen(status)?.lines ?? []) lines.add(line);
		const dial = statusDialText(status);
		if (dial) { lines.add(dial.title); lines.add(dial.value); }
	}
	// Nine faces of two lines, less the repeats ("copy report" three times, "check again" twice), and the missing reading's two: 17.
	assert.ok(lines.size >= 17, `expected every face line, found ${lines.size}`);
	assert.deepEqual([...lines].filter(line => !page.includes(line)), [], 'docs/status-screens.md lacks these Mac face lines');
});
