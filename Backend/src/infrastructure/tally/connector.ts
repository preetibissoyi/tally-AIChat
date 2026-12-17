import path from "node:path";
import { pathToFileURL } from "node:url";

export type TallyQueryModule = {
  queryTally: (input: Record<string, unknown>) => Promise<unknown>;
  runTallyReport: (input: Record<string, unknown>) => Promise<unknown>;
  describeTally: () => unknown;
};

const QUERY_PATH = path.resolve(
  __dirname,
  "../../../../mcp-connector/lib/query.js"
);

let loadPromise: Promise<TallyQueryModule> | null = null;

export function tallyToolsEnabled(): boolean {
  const flag = process.env.TALLY_TOOLS?.trim().toLowerCase();
  if (flag === "off" || flag === "false" || flag === "0") {
    return false;
  }
  return true;
}

export async function loadTallyQuery(): Promise<TallyQueryModule> {
  if (!loadPromise) {
    loadPromise = import(pathToFileURL(QUERY_PATH).href) as Promise<TallyQueryModule>;
  }
  return loadPromise;
}

export async function isTallyReady(): Promise<boolean> {
  if (!tallyToolsEnabled()) {
    return false;
  }
  try {
    await loadTallyQuery();
    return true;
  } catch (error) {
    console.error(
      "Tally connector is not available:",
      error instanceof Error ? error.message : error
    );
    loadPromise = null;
    return false;
  }
}
