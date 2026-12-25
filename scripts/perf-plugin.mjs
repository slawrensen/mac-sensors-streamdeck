// Mac port of slawrensen/hwinfo-streamdeck scripts/perf-plugin.mjs (1.8). The Windows harness feeds a synthetic Shared Memory
// catalog (fake-hwinfo-catalog.mjs), reads CPU from the process cycle counter (perf-cycles.mjs) and the OS view from a PowerShell
// loop. A Mac subject is a production build whose own addon reads this Mac read-only, so every subject reads the same sensors,
// and the development process observer (native/observer/process-observer.c, `npm run build:observer`) gives the OS view and CPU.
//
// Matched plugin-side performance comparison: runs two (or more) builds of the plugin through the SAME mock Stream Deck app, the
// same settings documents and the same Mac, in ABBA order, and reports what the PLUGIN process costs and sends. It never measures
// the Stream Deck app or a device: the mock app is a WebSocket in this process.
//
//   node scripts/perf-plugin.mjs \
//     --subject 1.0.2=<pack.streamDeckPlugin | plugin dir> \
//     --subject next=build/plugin \
//     --workload deck [--workload dense ...] \
//     [--warmup 45] [--measure 45] [--repeat 2] [--out result.json] [--dump <dir>]
//   node scripts/perf-plugin.mjs --list
//   node scripts/perf-plugin.mjs --merge a.json b.json ...
//
// The reading inventory is taken once, before any run, from the first subject's own sensor tree on this Mac, so every subject
// binds the same keys. Workloads are in scripts/lib/perf-workloads.mjs.
//
// Per run: the plugin starts as `node --import perf-probe-preload.mjs bin/plugin.js ...` (the in-process sampler: CPU, memory,
// event loop, GC and allocation once a second), the observer samples the process every 2 s (footprint, RSS, file descriptors,
// threads and CPU time), and the mock app records every message the plugin sends (event, context, bytes). After the warm-up the
// measured window is cut from all three. Medians over runs per subject go to a markdown table; every run's figures are in the
// JSON. MACSENSORS_NODE names the Node binary the plugin runs on (the Stream Deck app's own, for its version); this process's by
// default. Owned processes only: each run stops the plugin it started, by its PID.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";
import { buildInfo, sleep } from "./lib/e2e-common.mjs";
import { decodeSvg } from "./lib/mock-host.mjs";
import { abbaOrder, observerSample, osWindowStats, probeWindowStats, renderSummary, renderTable, trafficStats } from "./lib/perf-metrics.mjs";
import { resolveSubject, sha256 } from "./lib/perf-subject.mjs";
import { appearMessage, buildWorkload, WORKLOADS } from "./lib/perf-workloads.mjs";
import { hostIdentity, sampleHost } from "./lib/soak-host.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PRELOAD = path.join(repoRoot, "scripts", "lib", "perf-probe-preload.mjs");
const OBSERVER = path.join(repoRoot, "build", "observer", "process-observer");
const NODE = process.env.MACSENSORS_NODE ?? process.execPath;
const OS_SAMPLE_MS = 2000;
/** The Stream Deck app's own port: a harness never listens on it. */
const APP_PORT = 23654;
/** Long enough for the computed readings (CPU, storage and network rates), which need two reads, to join the tree. */
const INVENTORY_SETTLE_MS = 3000;
/** A last frame that is a status screen, not a reading (sanity only): src/mac/state-screens.ts. */
const STATUS_FACE = /Sensor missing|Reading sensors|Source busy|Source error|Not updating|No sensor data|Bridge failed/;

function parseArgs(argv) {
	const opts = { subjects: [], workloads: [], warmup: 45, measure: 45, repeat: 2, out: null, dump: null, merge: [] };
	for (let i = 0; i < argv.length; i++) {
		const flag = argv[i];
		const value = argv[i + 1];
		if (flag === "--merge") {
			opts.merge = argv.slice(i + 1);
			break;
		}
		if (flag === "--list") {
			for (const [name, def] of Object.entries(WORKLOADS)) console.log(`${name.padEnd(24)} ${def.description}`);
			process.exit(0);
		}
		if (value === undefined) throw new Error(`${flag} needs a value`);
		if (flag === "--subject") opts.subjects.push(value);
		else if (flag === "--workload") opts.workloads.push(...value.split(","));
		else if (flag === "--warmup") opts.warmup = Number(value);
		else if (flag === "--measure") opts.measure = Number(value);
		else if (flag === "--repeat") opts.repeat = Number(value);
		else if (flag === "--out") opts.out = value;
		else if (flag === "--dump") opts.dump = value;
		else throw new Error(`unknown argument ${flag}`);
		i++;
	}
	if (opts.merge.length > 0) return opts;
	if (opts.subjects.length === 0) opts.subjects.push(`checkout=${path.join(repoRoot, "build", "plugin")}`);
	if (opts.workloads.length === 0) throw new Error("name at least one --workload (--list shows them)");
	for (const name of opts.workloads) if (WORKLOADS[name] === undefined) throw new Error(`unknown workload ${name} (--list shows them)`);
	for (const k of ["warmup", "measure", "repeat"]) if (!Number.isFinite(opts[k]) || opts[k] <= 0) throw new Error(`--${k} must be a positive number`);
	if (!Number.isSafeInteger(opts.repeat)) throw new Error("--repeat must be a whole number");
	return opts;
}

/**
 * Combines result files of the same harness (a long window run split over two invocations with the subject order swapped):
 * runs of a workload are pooled per subject label, refusing a different harness, Mac, window or subject bytes.
 */
function mergeResults(files) {
	const docs = files.map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
	const [first] = docs;
	const key = (d) => JSON.stringify([d.method.harnessSha256, d.method.inventorySha256, d.method.measureS, d.method.cpu]);
	for (const d of docs) {
		if (key(d) !== key(first)) throw new Error("merge: the files ran different harnesses, inventories, windows or Macs");
		for (const s of d.subjects) {
			const mine = first.subjects.find((x) => x.label === s.label);
			if (mine !== undefined && mine.pluginJsSha256 !== s.pluginJsSha256) throw new Error(`merge: subject ${s.label} ran different bytes`);
		}
	}
	const labels = first.subjects.map((s) => s.label);
	const names = [...new Set(docs.flatMap((d) => d.workloads.map((w) => w.name)))];
	const merged = names.map((name) => ({ name, runs: docs.flatMap((d) => d.workloads.filter((w) => w.name === name).flatMap((w) => w.runs)) }));
	for (const { name, runs } of merged) {
		console.log(`\n## ${name} (${runs.length} runs: ${runs.map((r) => r.subject).join(" ")})\n`);
		console.log(renderTable(runs, labels));
	}
	if (labels.length === 2) console.log(`\n## summary\n\n${renderSummary(merged, labels)}`);
}

/** The mock app for one plugin process: answers the deck document, records every message with its arrival and size, and hands
 * the workload's contexts over once the plugin registers. */
async function startApp(workload, onRegister) {
	const state = { messages: [], lastFrame: new Map(), globals: structuredClone(workload.globals), writes: 0, globalWrites: 0, registeredAt: null, socket: null };
	const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
	await new Promise((resolve) => wss.once("listening", resolve));
	if (wss.address().port === APP_PORT) {
		wss.close();
		throw new Error("Refusing the real app port");
	}
	wss.on("connection", (ws) => {
		state.socket = ws;
		const send = (obj) => ws.send(JSON.stringify(obj));
		ws.on("message", (data) => {
			const at = Date.now();
			const msg = JSON.parse(data.toString());
			state.messages.push({ at, event: msg.event, context: msg.context, bytes: data.length, payload: msg.event === "sendToPropertyInspector" ? msg.payload : undefined });
			switch (msg.event) {
				case "registerPlugin":
					state.registeredAt = at;
					onRegister(send);
					break;
				case "getGlobalSettings":
					send({ event: "didReceiveGlobalSettings", payload: { settings: state.globals } });
					break;
				case "setSettings":
					state.writes++;
					break;
				case "setGlobalSettings":
					state.globalWrites++;
					state.globals = msg.payload;
					break;
				case "setImage":
				case "setFeedback":
					state.lastFrame.set(msg.context, msg.event === "setImage" ? msg.payload?.image : msg.payload?.canvas);
					break;
				default:
					break;
			}
		});
	});
	return { wss, state, port: wss.address().port };
}

/** Starts one subject's plugin on the app's port, with the probe preloaded when `probeOut` is given. */
function startPlugin(subject, port, devices, tag, probeOut) {
	const info = buildInfo({ devices, plugin: { uuid: "com.lawrensen.mac", version: subject.manifestVersion } });
	const argv = ["bin/plugin.js", "-port", String(port), "-pluginUUID", `perf-${tag}`, "-registerEvent", "registerPlugin", "-info", JSON.stringify(info)];
	const env = { ...process.env };
	delete env.MACSENSORS_TEST_FIXTURE;
	if (probeOut !== null) env.MACSENSORS_PERF_PROBE_OUT = probeOut;
	const plugin = spawn(NODE, [...(probeOut === null ? [] : ["--import", pathToFileURL(PRELOAD).href]), ...argv], { cwd: subject.dir, stdio: ["ignore", "ignore", "pipe"], env });
	let stderr = "";
	plugin.stderr.on("data", (chunk) => {
		stderr = (stderr + chunk.toString()).slice(-4000);
	});
	return { plugin, stderr: () => stderr };
}

/** Closes the app socket, waits for the plugin to exit on its own, and only then stops it by its PID. */
async function stopRun(app, plugin) {
	const exited = new Promise((resolve) => (plugin.exitCode !== null || plugin.signalCode !== null ? resolve() : plugin.once("exit", resolve)));
	for (const client of app.wss.clients) client.close();
	app.wss.close();
	await Promise.race([exited, sleep(5000).then(() => plugin.kill())]);
}

async function waitFor(predicate, timeoutMs) {
	const end = Date.now() + timeoutMs;
	while (Date.now() < end) {
		if (predicate()) return true;
		await sleep(50);
	}
	return predicate();
}

/** The readings every subject binds: the first subject's own sensor tree on this Mac, as {key, label, unit} in tree order. */
async function inventory(subject) {
	const devices = [{ id: "devInventory", name: "Inventory Deck", size: { columns: 5, rows: 3 }, type: 0 }];
	const app = await startApp({ globals: { theme: "void" } }, (send) => {
		send({ event: "willAppear", action: "com.lawrensen.mac.reading", context: "inventory", device: "devInventory", payload: { settings: {}, coordinates: { column: 0, row: 0 }, controller: "Keypad", isInMultiAction: false } });
	});
	const { plugin, stderr } = startPlugin(subject, app.port, devices, `${process.pid}_inventory`, null);
	try {
		if (!(await waitFor(() => app.state.registeredAt !== null, 15_000))) throw new Error(`plugin never registered (${subject.label}): ${stderr()}`);
		await sleep(INVENTORY_SETTLE_MS);
		const send = (obj) => app.state.socket.send(JSON.stringify(obj));
		send({ event: "propertyInspectorDidAppear", action: "com.lawrensen.mac.reading", context: "inventory", device: "devInventory" });
		send({ event: "sendToPlugin", action: "com.lawrensen.mac.reading", context: "inventory", device: "devInventory", payload: { event: "getSensorTree" } });
		const tree = () => app.state.messages.filter((m) => m.payload?.event === "sensorTree").at(-1)?.payload;
		if (!(await waitFor(() => tree() !== undefined, 10_000))) throw new Error(`no sensor tree from ${subject.label}: ${stderr()}`);
		const readings = (tree().groups ?? []).flatMap((g) => g.readings ?? []).map((r) => ({ key: r.key, label: r.label, unit: r.unit }));
		if (readings.length === 0) throw new Error(`${subject.label} reads no sensors on this Mac (tree state ${tree().state})`);
		return readings;
	} finally {
		await stopRun(app, plugin);
	}
}

/** The warm-up: at least --warmup, and long enough to fill the workload's history window (plus 15 s) so it is measured full. */
function warmupFor(opts, workload) {
	return Math.max(opts.warmup, workload.fillS > 0 ? workload.fillS + 15 : 0);
}

async function runOnce(opts, subject, workload, runIndex) {
	const tag = `${process.pid}_${runIndex}`;
	const probeOut = path.join(os.tmpdir(), `mac-sensors-perf-probe-${tag}.jsonl`);
	fs.rmSync(probeOut, { force: true });
	const app = await startApp(workload, (send) => {
		for (const ctx of workload.contexts) send(appearMessage(ctx));
	});
	const { plugin, stderr } = startPlugin(subject, app.port, workload.devices, tag, probeOut);
	const osSamples = [];
	let identity = null;
	const observe = () => {
		try {
			const row = sampleHost(plugin.pid, OBSERVER);
			identity ??= hostIdentity(row);
			// A different process behind the same PID is not this run's plugin.
			if (hostIdentity(row) === identity) osSamples.push(observerSample(row));
		} catch {
			// The plugin exited between samples; the window statistics report what landed.
		}
	};
	const timer = setInterval(observe, OS_SAMPLE_MS);
	try {
		if (!(await waitFor(() => app.state.registeredAt !== null, 15_000))) throw new Error(`plugin never registered (${subject.label}): ${stderr()}`);
		await sleep(warmupFor(opts, workload) * 1000);
		observe();
		const from = osSamples.at(-1)?.at ?? Date.now();
		await sleep(opts.measure * 1000);
		observe();
		const to = osSamples.at(-1)?.at ?? Date.now();
		if (plugin.exitCode !== null) throw new Error(`plugin exited during the run (code ${plugin.exitCode}): ${stderr()}`);
		const lines = fs.existsSync(probeOut) ? fs.readFileSync(probeOut, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
		const { messages, lastFrame, registeredAt } = app.state;
		const drawn = new Set(messages.filter((m) => (m.event === "setImage" || m.event === "setFeedback") && m.at >= registeredAt).map((m) => m.context));
		const statusContexts = [...lastFrame.values()].filter((uri) => STATUS_FACE.test(decodeSvg(uri) ?? "")).length;
		if (opts.dump !== null) {
			const dir = path.join(opts.dump, workload.name, subject.label);
			fs.mkdirSync(dir, { recursive: true });
			for (const [context, uri] of lastFrame) {
				const svg = decodeSvg(uri);
				if (svg !== null) fs.writeFileSync(path.join(dir, `${context}.svg`), svg);
			}
		}
		return {
			subject: subject.label,
			run: runIndex,
			window: { from, to },
			probe: probeWindowStats(lines, from, to),
			os: osWindowStats(osSamples, from, to),
			traffic: trafficStats(messages, from, to),
			contexts: workload.contexts.length,
			contextsDrawn: workload.contexts.filter((c) => drawn.has(c.context)).length,
			statusContexts,
			settingsWrites: app.state.writes,
			globalWrites: app.state.globalWrites
		};
	} finally {
		clearInterval(timer);
		await stopRun(app, plugin);
		fs.rmSync(probeOut, { force: true });
	}
}

const opts = parseArgs(process.argv.slice(2));
if (opts.merge.length > 0) {
	mergeResults(opts.merge);
	process.exit(0);
}
if (process.platform !== "darwin") throw new Error("The Mac perf harness requires macOS");
if (!fs.existsSync(OBSERVER)) throw new Error("The process observer is not built; run npm run build:observer");
const subjects = opts.subjects.map((spec) => resolveSubject(spec));
if (new Set(subjects.map((s) => s.label)).size !== subjects.length) throw new Error("subject labels must differ");
const readings = await inventory(subjects[0]);
console.log(`inventory from ${subjects[0].label}: ${readings.length} readings on this Mac`);
// Built before any run, so a workload this Mac cannot build (calc32 needs 8 power readings or 8 temperatures) fails first.
const workloads = opts.workloads.map((name) => buildWorkload(name, readings));

const harnessFiles = ["scripts/perf-plugin.mjs", "scripts/lib/perf-metrics.mjs", "scripts/lib/perf-workloads.mjs", "scripts/lib/perf-probe-preload.mjs", "scripts/lib/perf-subject.mjs", "native/observer/process-observer.c"];
const result = {
	method: {
		harnessSha256: sha256(harnessFiles.map((f) => fs.readFileSync(path.join(repoRoot, f))).join("\n")),
		observerSha256: sha256(fs.readFileSync(OBSERVER)),
		pluginNode: execFileSync(NODE, ["--version"], { encoding: "utf8" }).trim(),
		harnessNode: process.version,
		os: `${os.type()} ${os.release()}`,
		cpu: os.cpus()[0]?.model ?? "unknown",
		cores: os.cpus().length,
		source: "this Mac, read-only, through each subject's own addon",
		readings: readings.length,
		inventorySha256: sha256(JSON.stringify(readings.map((r) => r.key))),
		warmupS: opts.warmup,
		measureS: opts.measure,
		repeat: opts.repeat,
		order: "ABBA",
		probeIntervalMs: 1000,
		osIntervalMs: OS_SAMPLE_MS,
		date: new Date().toISOString()
	},
	subjects,
	workloads: []
};

const labels = subjects.map((s) => s.label);
for (const workload of workloads) {
	const order = abbaOrder(subjects, opts.repeat);
	console.log(`\n## ${workload.name}: ${workload.description}\n   ${workload.contexts.length} contexts; warm-up ${warmupFor(opts, workload)} s, window ${opts.measure} s; order ${order.map((s) => s.label).join(" ")}`);
	const runs = [];
	for (const [i, subject] of order.entries()) {
		const run = await runOnce(opts, subject, workload, i);
		runs.push(run);
		console.log(`   run ${i + 1}/${order.length} ${subject.label}: cpu ${run.os.cpuPctOneCore?.toFixed(3) ?? "n/a"}% (process times ${run.probe.cpuPctOneCore?.toFixed(2) ?? "n/a"}%), rss ${run.probe.rssMB.p50?.toFixed(1) ?? "n/a"} MB, footprint ${run.os.footprintMB.p50?.toFixed(1) ?? "n/a"} MB, fds ${run.os.fileDescriptors.p50 ?? "n/a"}, image ${run.traffic.setImage.callsPerSec?.toFixed(1)}/s, feedback ${run.traffic.setFeedback.callsPerSec?.toFixed(1)}/s, drawn ${run.contextsDrawn}/${run.contexts} (status ${run.statusContexts}), writes ${run.settingsWrites}+${run.globalWrites}`);
		await sleep(2000);
	}
	const table = renderTable(runs, labels);
	console.log(`\n${table}`);
	result.workloads.push({ name: workload.name, description: workload.description, contexts: workload.contexts.length, warmupS: warmupFor(opts, workload), runs, table });
	if (opts.out !== null) fs.writeFileSync(opts.out, JSON.stringify(result, null, 2));
}
process.exit(0);
