/** The Mac side of the #platform/peek seam: a Mac has one sensor source, so the link editor has no other source to read. */
import type { SnapshotSource } from '../hwinfo/provider';
import { HwinfoError, type SensorSnapshot } from '../hwinfo/types';

/** Refuses at once, so the link editor reports the other source as not running instead of opening anything. */
export function peekProvider(_source: SnapshotSource): SensorSnapshot {
	void _source;
	throw new HwinfoError('not-running', 'This Mac has one sensor source.');
}
