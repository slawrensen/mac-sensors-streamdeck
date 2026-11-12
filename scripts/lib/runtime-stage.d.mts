// Types for scripts/lib/runtime-stage.mjs, so the TypeScript test of the runtime text seam (test/mac/runtime-stage.test.ts) checks its calls.
export interface RuntimeTextRule { before: string; after: string; count: number }
export declare const BUNDLE_FORBIDDEN: RegExp;
export declare function runtimeStageRules(file?: string): Record<string, RuntimeTextRule[]>;
export declare function windowsNamesIn(ast: unknown): string[];
export declare function stageRuntimeText(name: string, text: string, rules: readonly RuntimeTextRule[]): string;
