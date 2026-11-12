import os from 'node:os';
import {PLUGIN_NAME} from './identity';
export const runtime = {
	displayName: PLUGIN_NAME, environmentPrefix: 'MACSENSORS_', platformName: 'macOS', forceTahoma: true, legacyFontFits: false,
	statisticsNotice: (_source: string): string | null => { void _source; return null; },
	errorText: (_error: unknown): string => { void _error; return 'unavailable; choose Copy support report'; },
	/**
	 * Catalog sentences a Mac draws in its own words, by catalog key (src/i18n-catalog.ts). Every other catalog sentence with a
	 * Windows word is one a Mac never reaches; test/mac/words.test.ts names each and fails on a new one until it is decided.
	 */
	words: {
		'strip.group.readingMissing': "The folder's reading is not in the sensor list now",
		'strip.group.matchesNothing': 'Matches nothing in the sensor list right now'
	} as Readonly<Record<string, string>>
};
export function environment(name: string): string | undefined { return process.env[runtime.environmentPrefix + name]; }
export function runtimeFacts(): Record<string, string | number> {
	return { nodeVersion: process.version, processArchitecture: process.arch, platform: process.platform, osRelease: os.release(), nodePath: process.execPath.startsWith(os.homedir() + '/') ? '~' + process.execPath.slice(os.homedir().length) : '<runtime>/node' };
}
