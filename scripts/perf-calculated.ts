// Mac port of slawrensen/hwinfo-streamdeck scripts/perf-calculated.ts (1.8). The Mac poller's derive step is
// withCalculatedReadings alone (src/mac/poller.ts accept): it applies no reading links and never observes the pairing catalog on
// a tick, so the Windows rows for links and the session catalog are not timed here.
/**
 * Per-tick cost of calculated readings, for PERF.md: the Mac poller's derive step (withCalculatedReadings) over a synthetic
 * snapshot of SMC power readings, with 0 definitions (the provider's own snapshot comes back), 32 flat definitions of 8 inputs,
 * and the nested worst case at the depth limit (3).
 *
 * Run: npx tsx --tsconfig tsconfig.mac.json scripts/perf-calculated.ts [iterations] [readings]
 * readings defaults to 80, about what an M5 Pro publishes (PERF.md, 2026-11-10: 67 SMC rows, 3 health rows and 9 system rows).
 * Numbers are wall time on this machine, one thread, after a warm-up; they vary between runs and machines, so PERF.md quotes
 * them with the machine.
 */
import { calculatedInfoOf, parseCalculatedReadings, withCalculatedReadings, type CalculatedPlan } from "../src/hwinfo/calculated";
import { SensorType, type Reading, type SensorSnapshot } from "../src/hwinfo/types";

const ITERATIONS = Number(process.argv[2] ?? "") || 5000;
const READINGS = Number(process.argv[3] ?? "") || 80;
const INPUTS = 8;
if (!Number.isSafeInteger(READINGS) || READINGS < INPUTS) throw new RangeError(`readings must be an integer of at least ${INPUTS}, so every sum has ${INPUTS} distinct inputs`);
/** A Mac SMC power key: the model, the four-character key in hex, the meaning (src/mac/provider.ts measurementKey). */
const key = (i: number): string => `mac:v1:smc:Mac17%2C9:${Buffer.from(`P${(i % READINGS).toString(36).toUpperCase().padStart(3, "0")}`, "ascii").toString("hex")}:power.v1`;

function snapshot(): SensorSnapshot {
	const sensors = Array.from({ length: 4 }, (_u, i) => ({ index: i, id: i, instance: 0, name: `Sensor ${i}` }));
	const readings: Reading[] = Array.from({ length: READINGS }, (_u, i) => {
		const value = 1 + (i % 50) / 10;
		return { key: key(i), type: SensorType.Power, sensorIndex: i % 4, id: i, label: `Power ${i}`, unit: "W", value, valueMin: value, valueMax: value, valueAvg: value };
	});
	return { pollTime: 1, valueRevision: 1, freshnessRevision: 1, version: 1, revision: 1, sensors, readings, byKey: new Map(readings.map((r) => [r.key, r])) };
}

const id = (n: number): string => `calc:${String(n).padStart(22, "A")}`;
const row = (n: number, op: string, inputs: string[]): Record<string, unknown> => ({ id: id(n), op, inputs, unit: "W", sensorType: SensorType.Power });

/** 32 sums of 8 distinct provider readings each (inputs wrap past the snapshot's end, still distinct within a sum). */
const flat = (): unknown[] => Array.from({ length: 32 }, (_u, d) => row(d, "sum", Array.from({ length: INPUTS }, (_v, i) => key(d * INPUTS + i))));

/** The depth limit with every definition at 8 inputs: 16 sums of provider readings, 12 sums of 8 of those (pooling 64
 * measurements each), 4 maxima of 8 of those (depth 3). Every definition computes only when the 16 sums draw on 128 distinct
 * readings; a smaller snapshot wraps them, some pooled sums count a measurement twice, and the table names how many of those
 * the plugin refuses (input-ambiguous), so pass 128 readings for the case where all 32 compute. */
const nested = (): unknown[] => {
	const out: unknown[] = [];
	for (let d = 0; d < 16; d++) out.push(row(d, "sum", Array.from({ length: INPUTS }, (_v, i) => key(d * INPUTS + i))));
	for (let d = 16; d < 28; d++) out.push(row(d, "sum", Array.from({ length: INPUTS }, (_v, i) => id((d + i) % 16))));
	for (let d = 28; d < 32; d++) out.push(row(d, "max", Array.from({ length: INPUTS }, (_v, i) => id(16 + ((d + i) % 12)))));
	return out;
};

function time(name: string, fn: () => unknown): number {
	for (let i = 0; i < Math.min(500, ITERATIONS); i++) fn();
	const start = performance.now();
	for (let i = 0; i < ITERATIONS; i++) fn();
	const us = ((performance.now() - start) * 1000) / ITERATIONS;
	console.log(`| ${name} | ${us.toFixed(2)} us |`);
	return us;
}

const raw = snapshot();
const plans: [string, CalculatedPlan][] = [
	["0 definitions (the provider's snapshot)", parseCalculatedReadings(undefined)],
	["32 flat sums of 8", parseCalculatedReadings(flat())],
	["32 nested, depth 3, 8 inputs each", parseCalculatedReadings(nested())]
];
console.log(`Calculated readings per-tick cost: ${READINGS}-reading snapshot, ${ITERATIONS} iterations, Node ${process.version}, ${process.platform}/${process.arch}`);
console.log("| Derive (calculated) | per tick |");
console.log("| --- | --- |");
for (const [name, plan] of plans) {
	const out = withCalculatedReadings(raw, plan);
	const states = new Map<string, number>();
	for (const reading of out.readings) {
		const state = calculatedInfoOf(reading)?.state;
		if (state !== undefined) states.set(state, (states.get(state) ?? 0) + 1);
	}
	const same = out === raw ? ", same instance" : "";
	time(`${name}${same}${states.size > 0 ? ` (${[...states].map(([s, n]) => `${n} ${s}`).join(", ")})` : ""}`, () => withCalculatedReadings(raw, plan));
}
