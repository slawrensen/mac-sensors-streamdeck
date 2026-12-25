import { instantAlert } from "../alerts/instant";
import { parseAlertConfig, type AlertSettings } from "../alerts/rules";
import type { AlertLevel } from "../alerts/types";
import { resolveControls, schemeCanSwitchGroups } from "../controls";
import type { Reading, SensorSnapshot } from "../hwinfo/types";
import { groupReadings, rotationGroupsOf, rotationReadings, withRestingPlace, type RotationGroup } from "../rotation";
import { barNeedsAlertTrack } from "./alert-track";
import { goldenFaces } from "./face-font";
import { sensorValueColor } from "./sensor-value-color";
import { resolveTextColors, type TextSettings } from "./text-colors";
import type { ValueCell } from "./dial-renderer";
import { alertValueColor, type Palette, type ThemesConfig } from "./themes";

/** Settings are untyped JSON: anything but an array of usable strings
 * degrades to no set. Runtime and preview must resolve the same row identity. */
export function rotationKeysOf(settings: { rotationKeys?: unknown }): string[] | undefined {
	if (!Array.isArray(settings.rotationKeys)) return undefined;
	const keys = settings.rotationKeys.filter((key): key is string => typeof key === "string");
	return keys.length > 0 ? keys : undefined;
}

/** Only exact multi-row markers count; absent, malformed or future views
 * retain the single face after a rollback, without rewriting settings. */
export function dialViewOf(settings: { dialView?: unknown }): "single" | "overview" | "tworow" {
	return settings.dialView === "overview" ? "overview" : settings.dialView === "tworow" ? "tworow" : "single";
}

/** Groups scope stepping only when the control scheme can switch groups.
 * Otherwise the mirrored flat set keeps Legacy and rollback behavior. */
export function stepListOf(settings: Parameters<typeof resolveControls>[0] & { rotationKeys?: unknown }, key: string | undefined, groups: readonly RotationGroup[] | undefined, snapshot: SensorSnapshot): readonly Reading[] {
	if (groups !== undefined && schemeCanSwitchGroups(resolveControls(settings))) {
		return groupReadings(groups, key, snapshot);
	}
	return rotationReadings(rotationKeysOf(settings), key, snapshot);
}

/** What a multi-row face lays out while its selection rests: the snapshot with
 * that row back in its place, and the row. Null when the dial shows one
 * reading, or the selection has no live row beside it: then the one resting
 * face says it all. */
export function restingRowsOf(settings: Parameters<typeof stepListOf>[0] & { dialView?: unknown; rotationGroups?: unknown }, key: string, snapshot: SensorSnapshot): { snapshot: SensorSnapshot; row: Reading } | null {
	const placed = withRestingPlace(snapshot, key);
	const row = placed.byKey.get(key);
	if (placed === snapshot || row === undefined || dialViewOf(settings) === "single") return null;
	const list = stepListOf(settings, key, rotationGroupsOf(settings.rotationGroups), placed);
	return list.length > 1 && list.includes(row) ? { snapshot: placed, row } : null;
}

/** The actual row surface and numeric precedence, shared with Live value.
 * Alerts depend on the live reading, even when the face shows a session stat.
 * `level` is the row's shown alert level from the dial's alert store (after
 * dwell, recovery and snooze); without it the row's rule is read from its
 * live value alone (the legacy pair under alertUnit, or the reading's own
 * limits), which is exactly the 1.7.1 result for legacy settings.
 * The number's color is a row's only alert cue, so where the row's own
 * number is too close to the alert color to show the change (Ember's amber
 * against the warning, 9.24), `valueCell` gives the number the alert field a
 * key would have, and its text color there. */
export function overviewRowColors(options: {
	settings: AlertSettings & { sensorValueColors?: unknown; readingColors?: unknown; fahrenheit?: boolean };
	reading: Reading;
	level?: AlertLevel;
	shownValue: number;
	selected: boolean;
	rowCount: 2 | 3;
	palette: Palette;
	config: ThemesConfig;
	themeId: string;
	typeAccents: boolean;
	textSettings: TextSettings;
}): { background: string; text: ReturnType<typeof resolveTextColors>; value: string; valueCell?: ValueCell } {
	const { settings, reading, shownValue, selected, rowCount, palette, config, themeId, typeAccents, textSettings } = options;
	const background = rowCount === 2 && selected ? palette.track : palette.bg;
	const text = resolveTextColors({ ...palette, bg: background }, textSettings, "normal");
	const level = options.level ?? instantAlert(parseAlertConfig(settings), "dial", reading, 0, settings.fahrenheit === true).level;
	const normal = sensorValueColor({
		enabled: settings.sensorValueColors, readingColors: settings.readingColors, reading, value: shownValue,
		config, themeId, typeAccents, textSettings, normalColor: text.value, background
	});
	if (level === "normal") return { background, text, value: normal };
	const value = alertValueColor(config, level, background);
	const alert = config.alerts[level];
	return { background, text, value, ...(!goldenFaces() && barNeedsAlertTrack(normal, value) ? { valueCell: { fill: alert.bg, value: alert.value } } : {}) };
}
