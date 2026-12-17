import { formatInr } from "./format-report";

const MONEY_KEY =
  /amount|total|balance|profit|loss|qty|rate|value|tax|debit|credit|closing|opening|exclusive|signed/i;
const SKIP_KEY =
  /count|limit|returned|page|round|empty|missing|truncated|rows|voucher|complete|basis|date|year|month/i;

export function amountsMentioned(reply: string): string[] {
  return (
    reply.match(/₹\s?[\d,]+(?:\.\d+)?/g)?.map((amount) => amount.replace(/\s/g, "")) ?? []
  );
}

function remember(amount: number, allowed: Set<string>): void {
  if (!Number.isFinite(amount)) {
    return;
  }
  allowed.add(formatInr(Math.abs(amount)));
}

function walk(value: unknown, key: string | null, allowed: Set<string>, suppressInvoiceTotal: boolean): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      walk(item, key, allowed, suppressInvoiceTotal);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
      walk(child, childKey, allowed, suppressInvoiceTotal);
    }
    return;
  }
  if (typeof value !== "number" || !key) {
    return;
  }
  if (SKIP_KEY.test(key) || !MONEY_KEY.test(key)) {
    return;
  }
  if (suppressInvoiceTotal && (key === "absoluteTotal" || key === "signedTotal")) {
    return;
  }
  remember(value, allowed);
}

export function payloadSuppressesInvoiceTotal(
  payload: string,
  args: Record<string, unknown> | null
): boolean {
  if (args?.excludeTax === true || args?.excludeTax === "true") {
    return true;
  }
  try {
    const parsed = JSON.parse(payload) as { summary?: { amountBasis?: string } };
    return parsed.summary?.amountBasis === "excluding_gst";
  } catch {
    return false;
  }
}

export function collectGroundedAmounts(
  payload: string,
  suppressInvoiceTotal = false
): Set<string> {
  const allowed = new Set<string>();
  try {
    walk(JSON.parse(payload) as unknown, null, allowed, suppressInvoiceTotal);
  } catch {
    return allowed;
  }
  return allowed;
}

export function replyAmountsAreGrounded(reply: string, allowed: Set<string>): boolean {
  return amountsMentioned(reply).every((amount) => allowed.has(amount));
}
