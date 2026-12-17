import type { TallyPayload } from "./format-report";

export type RememberedReport = {
  intent: string;
  fromDate?: string;
  toDate?: string;
  periodLabel: string;
  payload: TallyPayload;
  savedAt: number;
};

const memory = new Map<string, RememberedReport[]>();
const LIMIT = 8;

export function rememberReport(key: string, report: Omit<RememberedReport, "savedAt">): void {
  const existing = memory.get(key) ?? [];
  const next = [
    { ...report, savedAt: Date.now() },
    ...existing.filter(
      (item) =>
        !(
          item.intent === report.intent &&
          item.fromDate === report.fromDate &&
          item.toDate === report.toDate
        )
    ),
  ].slice(0, LIMIT);
  memory.set(key, next);
}

export function recallReport(
  key: string,
  intent: string,
  fromDate?: string,
  toDate?: string
): RememberedReport | null {
  const existing = memory.get(key) ?? [];
  return (
    existing.find(
      (item) =>
        item.intent === intent &&
        (fromDate == null || item.fromDate === fromDate) &&
        (toDate == null || item.toDate === toDate)
    ) ?? null
  );
}

export function recallLatestReport(key: string, intent?: string): RememberedReport | null {
  const existing = memory.get(key) ?? [];
  return existing.find((item) => !intent || item.intent === intent) ?? null;
}

export function clearReportMemory(key?: string): void {
  if (key) {
    memory.delete(key);
    return;
  }
  memory.clear();
}
