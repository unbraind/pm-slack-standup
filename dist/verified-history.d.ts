import type { HistoryStreamSnapshot } from "@unbrained/pm-cli/sdk";
/** Verified immutable source shared by progress, standup presentation and exports. */
export interface VerifiedStandupHistory {
    id: string;
    history: HistoryStreamSnapshot["entries"];
    compacted: boolean;
}
/**
 * Read existing native bytes through SDK primitives without invoking the history
 * command's missing-stream maintenance policy. Parsing, I/O, replay and current
 * document failures share one safe refusal; no source exception text escapes.
 * Absent current storage is supported only for a native deleted replay state:
 * retained materialization alone never proves that a live item is available.
 */
export declare function readVerifiedStandupHistory(pmRoot: string, id: string): Promise<VerifiedStandupHistory>;
/**
 * Require that the history of each of these items is intact and ends with the stored item. pm keeps what it has verified,
 * so only new records are replayed; a loop over {@link readVerifiedStandupHistory} replays every history in full.
 */
export declare function requireVerifiedStandupHistories(pmRoot: string, ids: readonly string[]): Promise<void>;
//# sourceMappingURL=verified-history.d.ts.map