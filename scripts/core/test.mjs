// Every copied test is executed from the sync manifest, including future additions. --mac runs them again with the Mac modules and
// holds the failures to the recorded differences (scripts/core/mac-suites.mjs).
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { macProblems, macTests, runTests } from './mac-suites.mjs';
const { copiedTests } = JSON.parse(fs.readFileSync('core-sync.json', 'utf8'));
if (!copiedTests.length || new Set(copiedTests).size !== copiedTests.length) throw new Error('Invalid copied-test inventory');
if (process.argv.includes('--mac')) {
	process.env.TSX_TSCONFIG_PATH = 'tsconfig.mac.json';
	const results = await runTests(macTests(copiedTests), ['--import', 'tsx']), problems = macProblems(results), failed = results.filter((result) => !result.passed);
	for (const problem of problems) console.error(problem);
	for (const result of failed) if (problems.some((problem) => problem.startsWith(`${result.file}: "${result.name}"`))) console.error(`\n${result.file}: ${result.name}\n${result.error}`);
	console.log(`${results.length - failed.length} passed with the Mac modules, ${failed.length} differ, ${problems.length} problems`);
	if (problems.length) process.exitCode = 1;
} else {
	const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=1', ...copiedTests], { stdio: 'inherit' });
	if (result.error) throw result.error;
	process.exitCode = result.status ?? 1;
}
