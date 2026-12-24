/** The names of the readings a saved key can outlive, by the id in the key (provider.ts measurementKey and computedKey). The settings panel holds the same table (core-patches/panel-stage.json SAVED_NAMES); test/mac/panel-words.test.ts keeps the two equal. */
export const SAVED_NAMES: Readonly<Record<string, string>> = {
	'computed:cpu-average': 'CPU average',
	'computed:cpu-hottest': 'Hottest core',
	'computed:fan-average': 'Fan average',
	'computed:battery-hottest': 'Battery hottest',
	'computed:computer-average': 'Mac average',
	'computed:hottest-sensor': 'Hottest sensor',
	'health:battery-cycles': 'Battery cycles',
	'health:battery-health': 'Battery health',
	'health:battery-charge': 'Battery charge',
	'health:battery-time-to-empty': 'Time to empty',
	'health:battery-time-to-full': 'Time to full',
	'health:ssd-temperature': 'SSD SMART',
	'system:cpu-total': 'CPU usage',
	'system:cpu-busiest': 'Busiest core',
	'system:gpu-usage': 'GPU usage',
	'system:memory-used': 'RAM used',
	'system:memory-usage': 'RAM usage',
	'system:memory-pressure': 'RAM pressure',
	'system:memory-total': 'RAM total',
	'system:memory-free': 'RAM free',
	'system:memory-active': 'RAM active',
	'system:memory-inactive': 'RAM inactive',
	'system:memory-wired': 'RAM wired',
	'system:memory-compressed': 'RAM compr.',
	'system:swap-used': 'Swap used',
	'system:disk-root-total': 'Disk total',
	'system:disk-root-available': 'Disk available',
	'system:network-receive': 'Network in',
	'system:network-send': 'Network out',
	'system:storage-read': 'Storage read',
	'system:storage-write': 'Storage write'
};
/** What an SMC key measured, for a code whose sensor name this Mac does not know. */
const SMC_KINDS: Readonly<Record<string, string>> = { 'temp.v1': 'Temperature', 'voltage.v1': 'Voltage', 'rpm.v1': 'Fan speed', 'current.v1': 'Current', 'power.v1': 'Power' };

/** A name for a saved Mac key no snapshot has listed since the plugin started, so a face never draws the key itself; undefined for any other key. */
export function savedReadingName(key: string): string | undefined {
	const parts = /^mac:v1:(smc|computed):[^:]+:([^:]+):([^:]+)$/.exec(key);
	if (parts?.[1] === 'smc') {
		const kind = Object.hasOwn(SMC_KINDS, parts[3]!) ? SMC_KINDS[parts[3]!] : undefined;
		return kind !== undefined && /^(?:[2-7][0-9a-f]){4}$/.test(parts[2]!) ? `${kind} ${Buffer.from(parts[2]!, 'hex').toString('ascii')}` : undefined;
	}
	const id = parts ? `computed:${parts[2]}` : /^mac:v1:((?:system|health):[a-z0-9-]+)/.exec(key)?.[1] ?? '';
	const core = /^system:cpu-core-([1-9][0-9]?)$/.exec(id)?.[1];
	return core !== undefined ? `Core ${core} usage` : Object.hasOwn(SAVED_NAMES, id) ? SAVED_NAMES[id] : undefined;
}
