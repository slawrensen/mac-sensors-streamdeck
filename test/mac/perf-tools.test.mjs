// Mac port of slawrensen/hwinfo-streamdeck test/perf-harness.test.mjs (1.8) for the parts a Mac runs: the perf statistics never
// turn missing evidence into a zero, the run order is ABBA, every workload's settings documents mean what the report says they
// mean to the Mac parsers, a release pack extracts to the exact shipped bytes, and another build is driven and sized by the same
// code as the candidate (MACSENSORS_E2E_PLUGIN_DIR, perf-report --pack and --plugin-dir). Runs under tsx (it reads src parsers):
//   tsx --tsconfig tsconfig.mac.json --test test/mac/perf-tools.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { parseCalculatedReadings } from "../../src/hwinfo/calculated.ts";
import { parseHistoryWindow } from "../../src/history/window.ts";
import { stripGroupOf } from "../../src/strip/settings.ts";
import { DIAL_BACKGROUNDS, dialBackgroundOf } from "../../src/ui/dial-background.ts";
import { keyBackgroundOf } from "../../src/ui/key-background.ts";
import { resolvePluginDir } from "../../scripts/lib/mock-host.mjs";
import {
	abbaOrder,
	allocatedBytes,
	median,
	observerSample,
	osWindowStats,
	peakInWindow,
	percentile,
	probeWindowStats,
	renderSummary,
	renderTable,
	summarize,
	trafficStats
} from "../../scripts/lib/perf-metrics.mjs";
import { extractPack, parseSubjectSpec, resolveSubject, sha256 } from "../../scripts/lib/perf-subject.mjs";
import { buildWorkload, LOOKS, STRIP_WINDOW, WORKLOADS } from "../../scripts/lib/perf-workloads.mjs";
import { duBytes, packFacts, pluginSizes, renderSizes } from "../../scripts/lib/plugin-sizes.mjs";
import { summarizeSoak } from "../../scripts/lib/soak-analysis.mjs";
import { writeZip } from "../../scripts/lib/zip.mjs";

const scratch = (t, name) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	return dir;
};

const line = (at, cpuUs, heapUsedNow, gc = []) => ({
	at,
	cpu: { user: cpuUs, system: 0 },
	mem: { rss: 50 * 1048576, heapUsed: 10 * 1048576, external: 1048576 },
	elu: { idle: at * 0.9, active: at * 0.1 },
	heapUsedNow,
	gc
});

describe("perf statistics", () => {
	it("percentiles are nearest-rank and empty input is null, not zero", () => {
		assert.equal(percentile([], 50), null);
		assert.equal(percentile([1, 2, 3, 4], 50), 2);
		assert.equal(percentile([1, 2, 3, 4], 95), 4);
		assert.deepEqual(summarize([NaN, undefined]), { n: 0, min: null, p50: null, p95: null, max: null, mean: null });
		assert.equal(summarize([3, 1, 2]).p50, 2);
		assert.equal(median([]), null);
		assert.equal(median([4, 1, 3, 2]), 2.5);
	});

	it("allocation is every rise of the used heap between collections", () => {
		assert.equal(allocatedBytes(10, [{ before: 30, after: 12 }, { before: 25, after: 11 }], 18), 40);
		assert.equal(allocatedBytes(10, [], 15), 5);
		assert.equal(allocatedBytes(10, [], 8), 0, "a fall with no collection recorded is not negative allocation");
		assert.equal(allocatedBytes(undefined, [], 8), null);
		assert.equal(allocatedBytes(10, [{ before: null, after: 4 }], 8), null, "a collection without figures voids the estimate");
	});

	it("the probe window gives CPU over wall time and refuses one line", () => {
		const lines = [line(1000, 0, 100), line(2000, 5000, 200), line(3000, 10_000, 150, [{ cost: 400, before: 300, after: 100 }])];
		const stats = probeWindowStats(lines, 1000, 3000);
		assert.equal(stats.seconds, 2);
		assert.equal(stats.cpuPctOneCore, 0.5, "10 ms of CPU in 2 s is 0.5 % of one core");
		assert.equal(stats.gcCount, 1);
		assert.equal(stats.gcPauseMsPerSec, 0.2);
		assert.equal(stats.allocMBPerSec, 250 / 1048576 / 2);
		const lonely = probeWindowStats(lines, 1500, 2500);
		assert.equal(lonely.lines, 1);
		assert.equal(lonely.cpuPctOneCore, null);
		assert.equal(lonely.allocMBPerSec, null);
		assert.equal(lonely.gcCount, null);
	});

	it("observer CPU is CPU time over the continuous clock, with the busiest step, and one sample is no figure", () => {
		const row = (wallMs, continuousMs, cpuMs, fds = 13) => ({ wallMs, continuousMs, rssBytes: 80 * 1048576, footprintBytes: 40 * 1048576, fileDescriptors: fds, threads: 12, cpuUserNs: cpuMs * 1e6, cpuSystemNs: 0 });
		assert.deepEqual(observerSample(row(5, 7, 1)), { at: 5, continuousMs: 7, rssBytes: 80 * 1048576, footprintBytes: 40 * 1048576, fileDescriptors: 13, threads: 12, cpuNs: 1e6 });
		// The wall clock stepped back 500 ms between the last two samples; the continuous clock did not.
		const samples = [row(0, 0, 0), row(1000, 1000, 10), row(1500, 2000, 40, 14)].map(observerSample);
		const stats = osWindowStats(samples, 0, 2000);
		assert.equal(stats.samples, 3);
		assert.equal(stats.cpuPctOneCore, 2, "40 ms of CPU in 2 s is 2 % of one core");
		assert.equal(stats.maxStepPct, 3);
		assert.equal(stats.footprintMB.p50, 40);
		assert.equal(stats.fileDescriptors.max, 14);
		const single = osWindowStats(samples.slice(0, 1), 0, 2000);
		assert.equal(single.cpuPctOneCore, null);
		assert.equal(single.maxStepPct, null);
		assert.equal(osWindowStats([], 0, 2000).fileDescriptors.p50, null, "no sample is no count, not zero");
	});

	it("traffic is per kind, per context and per byte", () => {
		const m = (at, event, context, bytes) => ({ at, event, context, bytes });
		const messages = [m(0, "setImage", "a", 100), m(500, "setImage", "a", 300), m(900, "setImage", "a", 200), m(1500, "setImage", "b", 1000), m(1800, "setFeedback", "d", 50), m(5000, "setImage", "a", 9999)];
		const t = trafficStats(messages, 0, 2000);
		assert.equal(t.setImage.calls, 4);
		assert.equal(t.setImage.contexts, 2);
		assert.equal(t.setImage.callsPerSec, 2);
		assert.deepEqual(t.setImage.perContextPerSec, { median: 1, max: 1.5 });
		assert.equal(t.setImage.peakIn1sPerContext, 3);
		assert.equal(t.setImage.bytesPerCall.max, 1000, "a message outside the window is not counted");
		assert.equal(t.setImage.bytesPerSec, 800);
		assert.equal(t.setFeedback.calls, 1);
		const quiet = trafficStats([], 0, 2000);
		assert.equal(quiet.setFeedback.perContextPerSec.max, null);
		assert.equal(quiet.setFeedback.bytesPerCall.p50, null);
	});

	it("the one-second peak counts a sliding window", () => {
		assert.equal(peakInWindow([], 1000), 0);
		assert.equal(peakInWindow([0, 500, 999], 1000), 3);
		assert.equal(peakInWindow([0, 999, 1000, 1001, 1999], 1000), 3, "1999 - 999 is a full second, so not the same window");
	});

	it("runs alternate ABBA so drift lands on both subjects", () => {
		assert.deepEqual(abbaOrder(["A", "B"], 2), ["A", "B", "B", "A"]);
		assert.deepEqual(abbaOrder(["A", "B"], 3), ["A", "B", "B", "A", "A", "B"]);
		assert.throws(() => abbaOrder(["A"], 0), RangeError);
		assert.throws(() => abbaOrder([], 2), RangeError);
	});

	it("the table prints medians with every run, a ratio, and skips rows nobody measured", () => {
		const run = (subject, cpu) => ({ subject, os: { cpuPctOneCore: cpu }, traffic: { setImage: { callsPerSec: 10 } } });
		const table = renderTable([run("1.0.2", 0.2), run("next", 0.3), run("next", 0.5), run("1.0.2", 0.4)], ["1.0.2", "next"]);
		assert.match(table, /\| CPU % one core \(observer\) \| 0\.300 \(0\.200, 0\.400\) \| 0\.400 \(0\.300, 0\.500\) \| 1\.33x \|/);
		assert.match(table, /setImage calls\/s \| 10\.0 \(10\.0, 10\.0\)/);
		assert.doesNotMatch(table, /setFeedback/, "no subject sent feedback, so no row claims a figure");
		assert.doesNotMatch(table, /\u2014/, "the table is pasted into PERF.md, which holds no em dash");
	});

	it("the summary is one row per workload with baseline / candidate medians and the run counts", () => {
		const run = (subject, cpu) => ({ subject, os: { cpuPctOneCore: cpu, footprintMB: { p50: 30 }, fileDescriptors: { p50: 13 } } });
		const table = renderSummary([{ name: "deck", runs: [run("a", 0.2), run("b", 0.3), run("b", 0.5), run("a", 0.4)] }], ["a", "b"]);
		assert.match(table, /\| deck \| 2\+2 \| 0\.300 \/ 0\.400 \| 30\.0 \/ 30\.0 \| 13 \/ 13 \| n\/a \/ n\/a \|/);
		assert.throws(() => renderSummary([], ["a"]), RangeError);
	});
});

describe("workloads", () => {
	// A Mac-shaped inventory, as the plugin's sensor tree lists it: system rows, SMC temperatures and powers, health rows.
	const smc = (hex, meaning) => `mac:v1:smc:Mac17%2C9:${hex}:${meaning}`;
	const readings = [
		{ key: "mac:v1:system:cpu-total", label: "CPU usage", unit: "%" },
		{ key: "mac:v1:system:memory-total", label: "RAM total", unit: "B" },
		...Array.from({ length: 12 }, (_u, i) => ({ key: smc(`5430${i.toString(16).padStart(2, "0")}`, "temp.v1"), label: `Temperature ${i}`, unit: "°C" })),
		...Array.from({ length: 10 }, (_u, i) => ({ key: smc(`5030${i.toString(16).padStart(2, "0")}`, "power.v1"), label: `Power ${i}`, unit: "W" })),
		{ key: "mac:v1:health:battery-cycles:count.v1", label: "Battery cycles", unit: "cycles" }
	];
	const known = new Set(readings.map((r) => r.key));

	it("every workload builds with unique contexts on registered devices and Mac actions", () => {
		for (const name of Object.keys(WORKLOADS)) {
			const w = buildWorkload(name, readings);
			assert.ok(w.contexts.length > 0, name);
			assert.equal(new Set(w.contexts.map((c) => c.context)).size, w.contexts.length, `${name}: duplicate context`);
			const devices = new Set(w.devices.map((d) => d.id));
			for (const c of w.contexts) {
				assert.ok(devices.has(c.device), `${name}: ${c.context} on an unregistered device`);
				assert.match(c.action, /^com\.lawrensen\.mac\.(reading|dial)$/, `${name}: ${c.action}`);
			}
			assert.equal(w.globals.theme, "void", `${name}: the deck document holds a theme, so no run writes one`);
		}
		assert.throws(() => buildWorkload("nope", readings), RangeError);
	});

	it("every plain reading key names an inventory reading", () => {
		for (const name of Object.keys(WORKLOADS)) {
			for (const c of buildWorkload(name, readings).contexts) {
				for (const field of ["readingKey", "secondaryReadingKey", "quadReadingKey3", "quadReadingKey4"]) {
					const k = c.settings[field];
					if (k === undefined || k.startsWith("calc:")) continue;
					assert.ok(known.has(k), `${name}/${c.context}.${field}: ${k}`);
				}
			}
		}
	});

	it("strip members carry one joined copy the strip parser reads as the named layout", () => {
		for (const name of Object.keys(WORKLOADS).filter((n) => n.startsWith("strip-"))) {
			const w = buildWorkload(name, readings);
			const copies = w.contexts.map((c) => stripGroupOf(c.settings.stripGroup));
			const encoders = w.devices[0].type === 13 ? 6 : 4;
			assert.equal(w.contexts.length, encoders, name);
			assert.deepEqual(w.contexts.map((c) => c.column), Array.from({ length: encoders }, (_u, i) => i), `${name}: members on columns 0..n-1`);
			for (const copy of copies) {
				assert.equal(copy?.joined, true, name);
				assert.equal(copy.id, copies[0].id);
				assert.equal(copy.config.encoders, encoders);
				assert.equal(copy.config.layout, name.includes("whole") ? "whole" : "split");
				assert.equal(copy.config.window, STRIP_WINDOW);
				for (const pane of copy.config.layout === "whole" ? copy.config.panes.slice(0, 1) : copy.config.panes) {
					assert.ok(pane.series.length >= (pane.style === "lanes" ? 2 : 1), `${name}: pane ${pane.style} has its readings`);
					for (const s of pane.series) assert.ok(known.has(s.key), `${name}: series ${s.key} is an inventory reading`);
				}
			}
			const look = LOOKS.find((l) => name.endsWith(`-${l}`)) ?? "theme";
			assert.equal(copies[0].config.background, look);
			for (const c of w.contexts) assert.equal(dialBackgroundOf(c.settings.dialBackground), look);
			assert.equal(w.fillS, 60, `${name}: warm-up must fill the window`);
		}
	});

	it("every Background the plugin draws has a key, dial and whole-strip workload", () => {
		assert.deepEqual(LOOKS, [...DIAL_BACKGROUNDS]);
		for (const look of LOOKS) {
			for (const c of buildWorkload(`keys-${look}`, readings).contexts) assert.equal(keyBackgroundOf(c.settings.keyBackground), look);
			assert.ok(WORKLOADS[`strip-whole-xl${look === "theme" ? "" : `-${look}`}`], look);
		}
	});

	it("independent dials carry each look exactly as the dial's reader spells it", () => {
		for (const look of LOOKS) {
			for (const c of buildWorkload(`dials-${look}`, readings).contexts) assert.equal(dialBackgroundOf(c.settings.dialBackground), look);
		}
	});

	it("the calculated workload stores 32 valid sums of 8 distinct inputs, averages temperatures on a Mac with too few powers, and refuses a Mac with neither", () => {
		const w = buildWorkload("calc32", readings);
		const plan = parseCalculatedReadings(w.globals.calculatedReadings);
		assert.equal(plan.definitions.length, 32);
		assert.ok(plan.rows.every((row) => row.ok), JSON.stringify(plan.rows.filter((row) => !row.ok)));
		for (const def of plan.definitions) assert.equal(new Set(def.inputs).size, 8);
		const ids = new Set(plan.definitions.map((d) => d.id));
		assert.equal(w.contexts.filter((c) => ids.has(c.settings.readingKey)).length, 32);
		const base = buildWorkload("calc32-base", readings);
		assert.equal(base.globals.calculatedReadings, undefined);
		assert.equal(base.contexts.length, w.contexts.length);
		assert.match(w.description, /sums of 8 power readings/);
		// The M5 Pro publishes fewer than 8 powers.
		const fewPowers = readings.filter((r) => r.unit !== "W").concat(readings.filter((r) => r.unit === "W").slice(0, 7));
		const averages = buildWorkload("calc32", fewPowers);
		const averaged = parseCalculatedReadings(averages.globals.calculatedReadings);
		assert.equal(averaged.definitions.length, 32);
		assert.ok(averaged.rows.every((row) => row.ok), JSON.stringify(averaged.rows.filter((row) => !row.ok)));
		assert.ok(averaged.definitions.every((def) => def.op === "avg" && def.unit === "°C"));
		assert.match(averages.description, /averages of 8 temperatures/);
		assert.throws(() => buildWorkload("calc32", fewPowers.filter((r) => r.unit !== "°C")), /at least 8 power readings or 8 temperatures/);
	});

	it("trend workloads set the window on keys and two-row dials, and fill it before measuring", () => {
		for (const [name, window, fill] of [["trend-1m", "1m", 60], ["trend-5m", "5m", 300], ["trend-15m", "15m", 900]]) {
			const w = buildWorkload(name, readings);
			assert.equal(w.fillS, fill);
			for (const c of w.contexts) assert.equal(parseHistoryWindow(c.settings.historyWindow ?? c.settings.dialHistoryWindow), window);
		}
		for (const c of buildWorkload("trend-none", readings).contexts) assert.equal(c.settings.historyWindow ?? c.settings.dialHistoryWindow, undefined);
	});
});

describe("perf subjects", () => {
	it("a label is everything before the first =", () => {
		assert.deepEqual(parseSubjectSpec("1.0.2=/tmp/a=b/pack"), { label: "1.0.2", target: "/tmp/a=b/pack" });
		assert.deepEqual(parseSubjectSpec("/tmp/dir"), { label: null, target: "/tmp/dir" });
	});

	it("a pack extracts to its exact members, hashes both addons, and refuses a member that leaves the directory", (t) => {
		const dir = scratch(t, "mac-perf-subject-");
		const manifest = Buffer.from(JSON.stringify({ Version: "9.9.9.0" }));
		const bundle = Buffer.from("export {};\n");
		const addon = Buffer.from("arm64 addon bytes");
		const pack = writeZip([
			{ name: "com.lawrensen.mac.sdPlugin/manifest.json", data: manifest },
			{ name: "com.lawrensen.mac.sdPlugin/bin/plugin.js", data: bundle },
			{ name: "com.lawrensen.mac.sdPlugin/bin/hwmac-arm64.node", data: addon }
		]);
		const packFile = path.join(dir, "test.streamDeckPlugin");
		fs.writeFileSync(packFile, pack);
		const subject = resolveSubject(`old=${packFile}`, { scratch: dir });
		assert.equal(subject.label, "old");
		assert.equal(subject.manifestVersion, "9.9.9.0");
		assert.equal(subject.packSha256, sha256(pack));
		assert.equal(subject.pluginJsSha256, sha256(bundle));
		assert.deepEqual(subject.addonSha256, { "hwmac-arm64.node": sha256(addon), "hwmac-x86_64.node": null }, "a missing addon is no hash, not a made-up one");
		fs.writeFileSync(path.join(subject.dir, "bin", "plugin.js"), "tampered");
		assert.equal(resolveSubject(`old=${packFile}`, { scratch: dir }).pluginJsSha256, sha256(bundle), "a tampered extraction is rewritten from the pack");
		const evil = writeZip([{ name: "../escape.txt", data: Buffer.from("x") }]);
		assert.throws(() => extractPack(evil, path.join(dir, "evil")), /leaves the extraction directory/);
	});

	it("the mock host takes another build's directory from MACSENSORS_E2E_PLUGIN_DIR", () => {
		assert.equal(resolvePluginDir("build/test-plugin", {}), path.resolve("build/test-plugin"));
		assert.equal(resolvePluginDir("build/test-plugin", { MACSENSORS_E2E_PLUGIN_DIR: "" }), path.resolve("build/test-plugin"), "an empty value is not a directory");
		assert.equal(resolvePluginDir("build/test-plugin", { MACSENSORS_E2E_PLUGIN_DIR: "/old/checkout/build/test-plugin" }), "/old/checkout/build/test-plugin");
		assert.equal(resolvePluginDir("build/test-plugin", { MACSENSORS_E2E_PLUGIN_DIR: "../old/build/test-plugin" }), path.resolve("../old/build/test-plugin"));
	});
});

/** A built plugin directory with known sizes; `addons` false leaves both readers out. */
function fakePlugin(dir, { addons = true } = {}) {
	const files = { "manifest.json": JSON.stringify({ Version: "1.0.2.0" }), "themes.json": "{}", "bin/plugin.js": "x".repeat(1000), "ui/pi.css": "y".repeat(300), "imgs/a.png": "z".repeat(200), "layouts/l.json": "{}", "profiles/p.streamDeckProfile": "p".repeat(50) };
	if (addons) Object.assign(files, { "bin/hwmac-arm64.node": "a".repeat(400), "bin/hwmac-x86_64.node": "b".repeat(500) });
	for (const [name, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
		fs.writeFileSync(path.join(dir, name), text);
	}
	return dir;
}

describe("plugin sizes", () => {
	it("sizes the bundle and each component, and an absent part is absent, never zero", (t) => {
		const dir = fakePlugin(path.join(scratch(t, "mac-sizes-"), "com.lawrensen.mac.sdPlugin"));
		const sizes = pluginSizes(dir);
		assert.equal(sizes.version, "1.0.2.0");
		assert.equal(sizes.bundleBytes, 1000);
		assert.ok(sizes.bundleGzipBytes > 0 && sizes.bundleGzipBytes < 1000);
		assert.deepEqual(sizes.components, { "bin/hwmac-arm64.node": 400, "bin/hwmac-x86_64.node": 500, "ui/": 300, "imgs/": 200, "profiles/": 50, "layouts/ + manifest + themes": 2 + JSON.stringify({ Version: "1.0.2.0" }).length + 2 });
		const bare = pluginSizes(fakePlugin(path.join(scratch(t, "mac-sizes-bare-"), "p"), { addons: false }));
		assert.equal(bare.components["bin/hwmac-arm64.node"], null);
		assert.match(renderSizes({ plugin: bare }), /\| bin\/hwmac-arm64\.node \| absent \| \|/);
		assert.equal(duBytes(path.join(dir, "nothing-here")), null);
	});

	it("refuses a directory that is not a built plugin", (t) => {
		assert.throws(() => pluginSizes(scratch(t, "mac-sizes-empty-")), /no bin\/plugin\.js or manifest\.json/);
	});

	it("reads a package's SHA-256, bytes and gzip bytes from the file and refuses an empty one", (t) => {
		const dir = scratch(t, "mac-pack-facts-");
		const file = path.join(dir, "a.streamDeckPlugin");
		fs.writeFileSync(file, "pack bytes");
		assert.deepEqual({ ...packFacts(file), gzipBytes: undefined }, { sha256: createHash("sha256").update("pack bytes").digest("hex"), bytes: 10, gzipBytes: undefined });
		fs.writeFileSync(file, "");
		assert.throws(() => packFacts(file), /empty/);
	});
});

describe("perf-report sizes a baseline by the same code as the candidate", () => {
	/** A completed private soak (one hour at one sample a minute), as soak-monitor leaves it. */
	function soak(dir) {
		const start = Date.UTC(2026, 0, 1);
		const rows = Array.from({ length: 61 }, (_u, i) => ({ type: "sample", at: new Date(start + i * 60000).toISOString(), continuousMs: i * 60000, identity: "private-process", restarted: false, flags: [], logs: { warn: 0, error: 0 }, freshness: { valid: true }, metrics: { continuousMs: i * 60000, rssBytes: 100 * 1048576, footprintBytes: 40 * 1048576, fileDescriptors: 13, threads: 12, cpuUserNs: i * 1e6, cpuSystemNs: i * 1e6, idleWakeups: i, interruptWakeups: i } }));
		fs.writeFileSync(path.join(dir, "state.json"), JSON.stringify({ startedAt: rows[0].at, hours: 1, intervalMs: 60000, files: { "bin/plugin.js": "b".repeat(64) }, directory: "/Users/private/example" }));
		fs.writeFileSync(path.join(dir, "observations.jsonl"), rows.map((row) => JSON.stringify(row)).join("\n"));
		fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify({ ...summarizeSoak(rows), stoppedEarly: false, events: [], newDiagnosticReports: [], crashScanErrors: [], crashReview: "No new reports" }));
		return dir;
	}
	const report = (args) => spawnSync(process.execPath, ["scripts/perf-report.mjs", ...args], { encoding: "utf8" });

	it("--pack gives the figures a hand-typed hash and size give, and --plugin-dir adds a size table with no path", (t) => {
		const dir = soak(scratch(t, "mac-report-pack-"));
		const pack = path.join(dir, "private-name.streamDeckPlugin");
		fs.writeFileSync(pack, "release asset bytes");
		const typed = report([dir, createHash("sha256").update("release asset bytes").digest("hex"), "19"]);
		const read = report([dir, "--pack", pack]);
		assert.equal(typed.status, 0, typed.stderr);
		assert.equal(read.status, 0, read.stderr);
		assert.equal(`${read.stdout.split("\nSizes")[0]}\n`, typed.stdout, "the report body is the same either way");
		assert.match(read.stdout, /\| \.streamDeckPlugin package \| 19 B \|/);
		const plugin = fakePlugin(path.join(dir, "private-plugin.sdPlugin"));
		const sized = report([dir, "--pack", pack, "--plugin-dir", plugin]);
		assert.equal(sized.status, 0, sized.stderr);
		assert.match(sized.stdout, /Sizes \(plugin directory manifest 1\.0\.2\.0\)/);
		assert.match(sized.stdout, /\| bin\/plugin\.js \| 1,000 B \|/);
		assert.match(sized.stdout, /\| bin\/hwmac-x86_64\.node \| 500 B \(0\.5 KB\) \| \|/);
		assert.doesNotMatch(sized.stdout, /private-name|private-plugin|\/Users\/private|mac-report-pack-/);
		assert.doesNotMatch(typed.stdout, /^Sizes/m, "no size table unless one was asked for");
	});

	it("refuses both package forms at once, an unknown or repeated option, and an option without a value", (t) => {
		const dir = soak(scratch(t, "mac-report-usage-"));
		const pack = path.join(dir, "a.streamDeckPlugin");
		fs.writeFileSync(pack, "x");
		for (const args of [[dir, "a".repeat(64), "1", "--pack", pack], [dir, "--pack", pack, "--pack", pack], [dir, "--pack", pack, "--sizes"], [dir, "--pack"], [dir, "--plugin-dir", "--pack", pack]]) {
			const result = report(args);
			assert.notEqual(result.status, 0, args.join(" "));
			assert.match(result.stderr, /Usage: perf-report/, args.join(" "));
		}
	});
});
