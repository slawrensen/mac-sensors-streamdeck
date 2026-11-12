// Seam S2, runtime text: the exact, counted rules of core-patches/runtime-stage.json, applied to a copied module's compiled
// text before it joins the Mac bundle. One function, so the build (rollup.config.mjs) and its test stage the same way.
import fs from 'node:fs';
import ts from 'typescript';

/** Names the Mac bundle must never carry (the same set validateStaging refuses in bin/plugin.js). */
export const BUNDLE_FORBIDDEN = /HWiNFO|REALiX|HWINFO_/;

/** The rules per repo-relative source file, read fresh so a build always uses the committed set. */
export function runtimeStageRules(file = 'core-patches/runtime-stage.json') {
	const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
	if (!doc.files || typeof doc.files !== 'object') throw new Error(`${file}: no files`);
	return doc.files;
}

/**
 * Every string, template part and identifier in a parsed bundle that names a Windows place. Comments are not code, so a
 * build that keeps them (the bundle inventory's unminified run) is judged on what the plugin could actually show or read.
 */
export function windowsNamesIn(ast) {
	const found = [];
	const walk = (node) => {
		if (node === null || typeof node !== 'object' || typeof node.type !== 'string') return;
		if (node.type === 'Literal' && typeof node.value === 'string' && BUNDLE_FORBIDDEN.test(node.value)) found.push(node.value);
		else if (node.type === 'TemplateElement' && BUNDLE_FORBIDDEN.test(node.value.raw)) found.push(node.value.raw);
		else if (node.type === 'Identifier' && BUNDLE_FORBIDDEN.test(node.name)) found.push(node.name);
		for (const value of Object.values(node)) {
			if (Array.isArray(value)) value.forEach(walk);
			else walk(value);
		}
	};
	walk(ast);
	return found;
}

/**
 * A copied module as the Mac bundle carries it: TypeScript's own emit, staged by its rules, then imported. Tests and panel
 * suites compare against this, so they hold the Mac to the words it ships rather than the sibling's.
 */
export async function stagedModule(file, rules = runtimeStageRules()) {
	const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
	const text = rules[file] ? stageRuntimeText(file, compiled, rules[file]) : compiled;
	return import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`);
}

/** Applies one file's rules in order; a rule whose anchor no longer matches its count stops the build instead of shipping unstaged text. */
export function stageRuntimeText(name, text, rules) {
	let output = text;
	for (const rule of rules) {
		const count = output.split(rule.before).length - 1;
		if (count !== rule.count) throw new Error(`${name}: runtime text anchor changed (${count}/${rule.count}): ${rule.before.slice(0, 60)}`);
		output = output.split(rule.before).join(rule.after);
	}
	return output;
}
