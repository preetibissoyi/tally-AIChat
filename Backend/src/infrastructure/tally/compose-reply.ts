import type { AnswerDepth } from "./reply-style";
import { computeProfitFromStatement, formatInr, type TallyLine, type TallyPayload } from "./format-report";

export type NamedAmount = {
  name: string;
  amount: number | null;
};

function money(amount: number | null | undefined): string | null {
  return typeof amount === "number" && Number.isFinite(amount) ? formatInr(amount) : null;
}

export function composeRecordReply(input: {
  subject: string;
  company: string;
  period: string;
  rows: NamedAmount[];
  depth: AnswerDepth;
  truncated?: boolean;
  empty: string;
}): string {
  const available = input.rows.filter((row) => row.amount != null);
  const missing = input.rows.length - available.length;
  if (available.length === 0) {
    return `${input.company}, ${input.period}. ${input.empty}`;
  }
  const top = available[0];
  const lead =
    available.length === 1
      ? `${input.subject} for ${input.period}: **${top.name}** is **${money(top.amount)}**.`
      : `${input.subject} for ${input.period}. The largest returned figure is **${top.name}** at **${money(top.amount)}**.`;
  const notes: string[] = [lead];
  if (missing > 0) {
    notes.push(`${missing} row${missing === 1 ? "" : "s"} had no amount in Tally, so ${missing === 1 ? "it was" : "they were"} not treated as zero.`);
  }
  if (input.truncated) {
    notes.push("Tally has more rows than this list.");
  }
  const shown = input.depth === "brief" ? available.slice(0, 3) : available.slice(0, 8);
  if (input.depth !== "brief" && shown.length > 1) {
    notes.push(
      ["| Name | Amount |", "| --- | ---: |", ...shown.map((row) => `| ${row.name.replace(/\|/g, "/")} | ${money(row.amount)} |`)].join("\n")
    );
  } else if (shown.length > 1) {
    notes.push(shown.map((row) => `**${row.name}**: ${money(row.amount)}`).join("\n"));
  }
  const hidden = available.length - shown.length;
  if (hidden > 0) {
    notes.push(`${hidden} more rows are in the total Tally returned. Ask if you want them.`);
  }
  notes.push(input.company);
  return notes.join("\n\n");
}

export function composeChangeReply(input: {
  subject: string;
  company: string;
  earlierLabel: string;
  laterLabel: string;
  earlierAmount: number | null;
  laterAmount: number | null;
  detail?: string | null;
}): string {
  const earlier = money(input.earlierAmount);
  const later = money(input.laterAmount);
  if (!earlier || !later || input.earlierAmount == null || input.laterAmount == null) {
    return `${input.company}. ${input.subject} cannot be compared because ${earlier ? input.laterLabel : input.earlierLabel} did not return a comparable figure. No reason was invented.`;
  }
  const difference = Math.round((input.laterAmount - input.earlierAmount) * 100) / 100;
  const direction = difference === 0 ? "did not change" : difference < 0 ? "was lower" : "was higher";
  const lines = [
    `${input.subject} ${direction} in ${input.laterLabel} than in ${input.earlierLabel}: **${earlier}** then **${later}**, a difference of **${money(difference)}**.`,
  ];
  if (input.detail) {
    lines.push(input.detail);
  } else {
    lines.push("That is the change in the Tally totals. Those totals do not identify a customer, item, or expense as the cause.");
  }
  lines.push(input.company);
  return lines.join("\n\n");
}

export function comparableExpenseMoves(earlier: TallyLine[], later: TallyLine[]): string | null {
  const amountOf = (line: TallyLine) => {
    const value = [line.amount, line.mainAmount, line.subAmount].find((item) => typeof item === "number" && Number.isFinite(item));
    return typeof value === "number" ? Math.abs(value) : null;
  };
  const earlierExpenses = new Map(
    earlier
      .filter((line) => /expense/i.test(line.name || ""))
      .map((line) => [String(line.name).trim().toLowerCase(), { name: line.name || "Expense", amount: amountOf(line) }])
  );
  const moves: string[] = [];
  for (const line of later) {
    if (!/expense/i.test(line.name || "")) {
      continue;
    }
    const previous = earlierExpenses.get(String(line.name).trim().toLowerCase());
    const nextAmount = amountOf(line);
    if (!previous || previous.amount == null || nextAmount == null) {
      continue;
    }
    const difference = Math.round((nextAmount - previous.amount) * 100) / 100;
    if (Math.abs(difference) <= 0.05) {
      continue;
    }
    moves.push(
      `${previous.name} moved from ${money(previous.amount)} to ${money(nextAmount)} (${money(difference)}).`
    );
  }
  if (moves.length === 0) {
    return null;
  }
  return moves.slice(0, 5).join(" ");
}

export function headlineAmount(intent: string, payload: TallyPayload, excludeTax = false): number | null {
  if (!payload.ok) {
    return null;
  }
  if (intent === "sales" || intent === "purchases") {
    if (excludeTax && typeof payload.summary?.exclusiveTotal === "number") {
      return payload.summary.exclusiveTotal;
    }
    if (typeof payload.summary?.absoluteTotal === "number") {
      return Math.abs(payload.summary.absoluteTotal);
    }
    return null;
  }
  if (intent === "profit") {
    const gross = payload.statementProfit?.grossProfit;
    if (typeof gross === "number") {
      return gross;
    }
    return computeProfitFromStatement(payload.lines ?? [])?.gross?.amount ?? null;
  }
  return null;
}
