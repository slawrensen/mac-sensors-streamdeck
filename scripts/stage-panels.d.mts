// Types for scripts/stage-panels.mjs, so the TypeScript panel tests (test/mac/sensor-list.ts) check their calls.
export interface StagedPanel { file: string; inputSha256: string; outputSha256: string; transformations: number; tokens: number }
export declare function stagePanels(destination: string, token: string): StagedPanel[];
