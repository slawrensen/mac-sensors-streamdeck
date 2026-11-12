/**
 * The upstream side of the #platform/peek seam: the sibling's own one-shot read of the provider the poller is not using,
 * moved here unchanged from src/editors/editor-runtime.ts so the Mac bundle never reaches the Windows providers.
 */
import { GadgetRegistryProvider } from "../hwinfo/gadget-registry";
import { SharedMemoryProvider, type SnapshotProvider, type SnapshotSource } from "../hwinfo/provider";
import { HwinfoError, type SensorSnapshot } from "../hwinfo/types";

/**
 * One read of a provider the poller is not using: a separate open, read
 * and close. It never touches the poller's provider, its evidence, rings,
 * history or ticks. Throws HwinfoError.
 */
export function peekProvider(source: SnapshotSource): SensorSnapshot {
	const provider: SnapshotProvider = source === "gadget" ? GadgetRegistryProvider.open() : SharedMemoryProvider.open();
	try {
		// One immediate retry, as the Gadget open does: a scan skipped for a
		// momentary interleave is usually whole on the next read.
		const snapshot = provider.read() ?? provider.read();
		if (snapshot === null) throw new HwinfoError("busy", "The readings changed during the read.");
		return snapshot;
	} finally {
		provider.close();
	}
}
