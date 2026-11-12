// The steps suite:full runs, in order. One list, so the runner (scripts/suite.mjs) and its coverage test
// (test/mac/suite-coverage.test.mjs) read the same thing and a new suite cannot ship outside the release gate.
export const E2E_MODES = ['core', 'resilience', 'native-edge', 'drilldown', 'load', 'socket-close'];

export const SUITE_JOBS = [
	...E2E_MODES.map((mode) => ({ mode, args: ['scripts/e2e.mjs', mode] })),
	{ mode: 'key-alerts', args: ['scripts/e2e-key-alerts.mjs'] },
	{ mode: 'trend-window', args: ['--import', 'tsx', 'scripts/e2e-trend-window.mjs'] },
	{ mode: 'strip', args: ['scripts/e2e-strip.mjs'] },
	{ mode: 'calculated', args: ['--import', 'tsx', 'scripts/e2e-calculated.mjs'] },
	{ mode: 'pi', args: ['scripts/e2e-pi-persistence.mjs'] },
	{ mode: 'pi-panels', args: ['--import', 'tsx', 'scripts/e2e-pi-panels.mjs'] },
	{ mode: 'pi-keys', args: ['--import', 'tsx', 'scripts/e2e-pi-keys.mjs'] },
	{ mode: 'pi-dial-alerts', args: ['--import', 'tsx', 'scripts/e2e-pi-dial-alerts.mjs'] },
	{ mode: 'pi-help', args: ['--import', 'tsx', 'scripts/e2e-pi-help.mjs'] },
	{ mode: 'pi-l10n', args: ['--import', 'tsx', 'scripts/e2e-pi-l10n.mjs'] },
	{ mode: 'pi-strip', args: ['--import', 'tsx', 'scripts/e2e-pi-strip.mjs'] },
	{ mode: 'catalog-panel', args: ['--import', 'tsx', 'scripts/test-catalog-panel.mjs'] },
	{ mode: 'panel-focus', args: ['--import', 'tsx', 'scripts/test-panel-focus.mjs'] },
];
