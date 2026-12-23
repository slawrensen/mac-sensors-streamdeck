// Every copied test is executed from the sync manifest, including future additions. --mac runs the face and strip tests again with
// the Mac modules (scripts/core/mac-suites.mjs).
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { macFaceTests, skipPattern } from './mac-suites.mjs';
const { copiedTests } = JSON.parse(fs.readFileSync('core-sync.json', 'utf8'));
if (!copiedTests.length || new Set(copiedTests).size !== copiedTests.length) throw new Error('Invalid copied-test inventory');
const mac = process.argv.includes('--mac');
const selection = mac ? [`--test-skip-pattern=${skipPattern()}`, ...macFaceTests(copiedTests)] : copiedTests;
const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=1', ...selection], { stdio: 'inherit', env: { ...process.env, ...(mac ? { TSX_TSCONFIG_PATH: 'tsconfig.mac.json' } : {}) } });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
