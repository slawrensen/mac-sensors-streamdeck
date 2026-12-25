// Mac port of the sizing in slawrensen/hwinfo-streamdeck scripts/perf-report.mjs (1.8): the same code sizes a baseline (an
// extracted release pack or another checkout's build) and the candidate, so their figures compare. Never reads outside the
// directory or file it is given and never prints a path.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/** Bytes of one file, or of every regular file under a directory; null when the path is absent. */
export function duBytes(target) {
	const st = fs.lstatSync(target, { throwIfNoEntry: false });
	if (!st) return null;
	if (st.isFile()) return st.size;
	if (!st.isDirectory()) throw new Error(`Not a file or directory: ${path.basename(target)}`);
	let total = 0;
	for (const entry of fs.readdirSync(target, { recursive: true, withFileTypes: true })) {
		if (entry.isFile()) total += fs.statSync(path.join(entry.parentPath, entry.name)).size;
	}
	return total;
}

/** The gzip size of a file at level 9, what a download of it would cost compressed. */
export function gzipBytes(file) {
	return zlib.gzipSync(fs.readFileSync(file), { level: 9 }).length;
}

/** The package figures a report quotes: SHA-256, bytes and gzip bytes, read from the file itself. */
export function packFacts(file) {
	const bytes = fs.readFileSync(file);
	if (bytes.length === 0) throw new Error("The package is empty");
	return { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, gzipBytes: zlib.gzipSync(bytes, { level: 9 }).length };
}

/** The parts of a Mac Sensors plugin directory a size report lists, in report order. */
export const COMPONENTS = Object.freeze([
	["bin/hwmac-arm64.node", ["bin/hwmac-arm64.node"]],
	["bin/hwmac-x86_64.node", ["bin/hwmac-x86_64.node"]],
	["ui/", ["ui"]],
	["imgs/", ["imgs"]],
	["profiles/", ["profiles"]],
	["layouts/ + manifest + themes", ["layouts", "manifest.json", "themes.json"]]
]);

/**
 * Sizes of a built plugin directory: the bundle raw and gzip, and each component. A directory without bin/plugin.js and
 * manifest.json is refused rather than sized as zero; a component the build does not carry is null, never 0.
 */
export function pluginSizes(directory) {
	const bundle = path.join(directory, "bin", "plugin.js");
	if (!fs.existsSync(bundle) || !fs.existsSync(path.join(directory, "manifest.json"))) throw new Error("The plugin directory has no bin/plugin.js or manifest.json");
	const components = {};
	for (const [name, parts] of COMPONENTS) {
		const sizes = parts.map((part) => duBytes(path.join(directory, part)));
		components[name] = sizes.every((size) => size === null) ? null : sizes.reduce((sum, size) => sum + (size ?? 0), 0);
	}
	return {
		version: JSON.parse(fs.readFileSync(path.join(directory, "manifest.json"), "utf8")).Version ?? null,
		bundleBytes: duBytes(bundle),
		bundleGzipBytes: gzipBytes(bundle),
		components
	};
}

const bytes = (value) => (value === null || value === undefined ? "absent" : `${value.toLocaleString("en-US")} B`);
const kb = (value) => (value === null || value === undefined ? "" : ` (${(value / 1024).toFixed(1)} KB)`);

/** A markdown size table for a pack and/or a plugin directory; rows only for what was measured. */
export function renderSizes({ pack = null, plugin = null }) {
	const lines = ["| Artifact | Bytes | gzip |", "| --- | ---: | ---: |"];
	if (pack) lines.push(`| .streamDeckPlugin package | ${bytes(pack.bytes)} | ${bytes(pack.gzipBytes)} |`);
	if (plugin) {
		lines.push(`| bin/plugin.js | ${bytes(plugin.bundleBytes)} | ${bytes(plugin.bundleGzipBytes)} |`);
		for (const [name, size] of Object.entries(plugin.components)) lines.push(`| ${name} | ${bytes(size)}${kb(size)} | |`);
	}
	return lines.join("\n");
}
