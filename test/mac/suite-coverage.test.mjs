// Mac counterpart of the sibling's test/suite-coverage.test.mjs: every e2e npm script is a suite:full step running the
// same file (and, for scripts/e2e.mjs, the same mode), so a new suite cannot ship outside the release gate; and every test
// file is run by npm test, an npm script or the release gate, so a new test cannot sit in test/ without ever running.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MAC_DIFFERENCES, macProblems, macTests, NOT_ON_MAC } from '../../scripts/core/mac-suites.mjs';
import { SUITE_JOBS } from '../../scripts/lib/suite-jobs.mjs';
import { runJob } from '../../scripts/lib/suite-run.mjs';

const read = (name) => fs.readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const copiedTests = JSON.parse(read('core-sync.json')).copiedTests;

/** The script file a command runs and, for the e2e harness, its mode, because one file serves several suites. */
function target(args) {
	const file = args.find((part) => part.endsWith('.mjs'));
	return { file, mode: file === 'scripts/e2e.mjs' ? args[args.indexOf(file) + 1] : undefined };
}

test('every e2e npm script is a suite:full step running the same file and mode', () => {
	const suites = Object.entries(pkg.scripts).filter(([name]) => name === 'e2e' || name.startsWith('e2e:'));
	assert.ok(suites.length >= 10, `only ${suites.length} e2e scripts`);
	const steps = SUITE_JOBS.map((job) => target(job.args));
	for (const [name, command] of suites) {
		const wanted = target(command.split(/\s+/));
		assert.ok(wanted.file !== undefined, `${name}: no script file in ${JSON.stringify(command)}`);
		assert.ok(steps.some((step) => step.file === wanted.file && step.mode === wanted.mode), `${name} (${wanted.file}${wanted.mode ? ` ${wanted.mode}` : ''}) is not a step in scripts/lib/suite-jobs.mjs`);
	}
});

test('every suite:full step runs a file that exists', () => {
	for (const job of SUITE_JOBS) assert.ok(fs.existsSync(new URL(`../../${target(job.args).file}`, import.meta.url)), `${job.mode}: ${target(job.args).file} is missing`);
});

test('a suite:full step that hangs is ended and named, and one that fails or passes says so', async () => {
	const lines = [];
	const step = (code, limitMs) => runJob({ mode: 'fixture', args: ['-e', code] }, { limitMs, log: (line) => lines.push(line) });
	const hung = await step('setInterval(() => {}, 1000)', 500);
	assert.deepEqual([hung.passed, hung.timedOut], [false, true]);
	assert.match(lines.at(-1), /fixture ended after its 0\.5 s limit \(/);
	// A step that ends cleanly on the signal was still ended by the limit.
	assert.equal((await step("process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000)", 1500)).passed, false);
	const failed = await step('process.exit(3)', 30_000);
	assert.deepEqual([failed.passed, failed.timedOut], [false, undefined]);
	const passed = await step('', 30_000);
	assert.equal(passed.passed, true);
	assert.ok(passed.elapsedMs > 0);
	assert.equal(lines.length, 8);
});

test('every copied test runs with the Mac modules or gives a reason', () => {
	const run = macTests(copiedTests);
	assert.deepEqual(copiedTests.filter((file) => !run.includes(file) && !NOT_ON_MAC[file]), []);
	for (const [file, reason] of Object.entries(NOT_ON_MAC)) assert.ok(copiedTests.includes(file) && reason.length > 20, file);
	for (const [file, tests] of Object.entries(MAC_DIFFERENCES)) {
		assert.ok(run.includes(file), `${file} is not run, so its entries say nothing`);
		for (const [name, reason] of Object.entries(tests)) assert.ok(reason.length > 20, `${file}: ${name}`);
	}
	assert.match(read('scripts/qualify.mjs'), /'test:mac:core'/);
});

test('a failure with no entry, and an entry for a passing or missing test, are problems in their own file only', () => {
	const result = (name, passed, file = 'test/a.test.ts') => ({ file, name, passed });
	const differences = { 'test/a.test.ts': { 'overview (Void): *': 'generated', whole: 'exact' } };
	const listed = [result('overview (Void): warn', false), result('overview (Void): crit', false), result('whole', false)];
	assert.deepEqual(macProblems([...listed, result('other', true)], differences), []);
	assert.match(macProblems([...listed, result('whole', false, 'test/b.test.ts')], differences).join(), /^test\/b\.test\.ts: "whole" fails .* no entry$/);
	assert.match(macProblems([...listed, result('the whole', false)], differences).join(), /"the whole" fails .* no entry$/);
	assert.match(macProblems([...listed, result('overview (Void): calm', true)], differences).join(), /matches "overview \(Void\): calm", which passes/);
	assert.match(macProblems(listed.slice(0, 2), differences).join(), /the entry "whole" matches no test/);
});

test('the Mac run of the copied tests reports each result, and a file that ends early as a failure', (t) => {
	const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mac-core-run-')));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const imports = "import {describe,test} from 'node:test';\n";
	fs.writeFileSync(path.join(dir, 'a.mjs'), `${imports}describe('suite',()=>{test('good',()=>{});test('bad',()=>{throw new Error('why');});});`);
	fs.writeFileSync(path.join(dir, 'b.mjs'), `${imports}test('one',()=>{});test('two',()=>process.exit(0));test('three',()=>{});`);
	fs.writeFileSync(path.join(dir, 'run.mjs'), `import {runTests} from ${JSON.stringify(new URL('../../scripts/core/mac-suites.mjs', import.meta.url).href)};console.log(JSON.stringify(await runTests(['a.mjs','b.mjs'])));`);
	// A test runner inside a test file runs nothing, so this one is told it is not in one.
	const child = spawnSync(process.execPath, ['run.mjs'], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
	assert.equal(child.status, 0, child.stderr);
	const results = JSON.parse(child.stdout);
	assert.deepEqual(results.filter(({ file }) => file === 'a.mjs').map(({ name, passed }) => [name, passed]), [['good', true], ['bad', false]]);
	assert.match(results.find(({ name }) => name === 'bad').error, /why/);
	assert.ok(results.some(({ file, passed }) => file === 'b.mjs' && !passed), 'b.mjs ended with exit code 0 before its third test');
});

test('every test file is run by npm test, an npm script or the release gate', () => {
	const runners = `${Object.values(pkg.scripts).join(' ')}\n${read('scripts/qualify.mjs')}\n${read('scripts/docs-browser.mjs')}`;
	const copied = fs.readdirSync(new URL('../', import.meta.url)).filter((name) => /\.test\.(ts|mjs)$/.test(name));
	assert.deepEqual(copied.filter((name) => !copiedTests.includes(`test/${name}`)), [], 'a test in test/ that core-sync.json does not list never runs (npm test runs copiedTests)');
	const own = fs.readdirSync(new URL('.', import.meta.url)).filter((name) => /\.test\.(ts|mjs)$/.test(name));
	assert.ok(own.length > 20, `only ${own.length} Mac tests`);
	const covered = (name) => (name.endsWith('.ts') && runners.includes('test/mac/*.test.ts')) || runners.includes(`test/mac/${name}`);
	assert.deepEqual(own.filter((name) => !covered(name)), []);
});
