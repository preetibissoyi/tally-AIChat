import type { ChatTurn } from "./intent";

export type AnswerDepth = "brief" | "report" | "analysis";

export function answerDepth(text: string, intent = ""): AnswerDepth {
  if (/\b(why|explain|decreas\w*|increas\w*|drop\w*|fell|risen|rose|compare\w*|versus|vs\.?|between)\b/i.test(text)) {
    return "analysis";
  }
  if (
    /\b(detail|detailed|breakdown|full list|show all|balance sheet|trial balance|report)\b/i.test(text) ||
    intent === "balance_sheet" ||
    intent === "trial_balance" ||
    intent === "vouchers"
  ) {
    return "report";
  }
  if (/\b(which|who|top|list|show)\b/i.test(text) && /\b(customer|customers|supplier|suppliers|ledger|expense|item|product)\b/i.test(text)) {
    return "report";
  }
  return "brief";
}

export function asksForChange(text: string): boolean {
  return /\b(decreas\w*|increas\w*|drop\w*|fell|risen|rose|higher|lower|compare\w*|versus|vs\.?)\b/i.test(text);
}

export function asksToRefresh(text: string): boolean {
  return /\b(refresh|updated|update|latest|again|recalculate)\b/i.test(text);
}

export function memoryKey(conversationId: string | undefined, context: ChatTurn[]): string {
  if (conversationId) {
    return `conversation:${conversationId}`;
  }
  const first = context.find((turn) => turn.role === "user")?.content?.trim();
  return `guest:${(first || "current").slice(0, 120)}`;
}

export function voucherListResource(text: string): "receipts" | "payments" | "journals" | "contra" | "gst" | "inventory" | "customers" | "suppliers" | null {
  const value = text.toLowerCase();
  if (/\b(gstr|gst\s*reports?|ageing|aging|bill[-\s]?wise|ratio)\b/.test(value)) {
    return null;
  }
  if (/\bgst\b/.test(value) && !/\b(sales?|purchase)\b/.test(value)) {
    return "gst";
  }
  if (/\b(stock summary|stock items|inventory list|show inventory)\b/.test(value)) {
    return "inventory";
  }
  if (/\breceipts?\b/.test(value)) {
    return "receipts";
  }
  if (/\bpayments?\b/.test(value) && !/\b(payable|payables)\b/.test(value)) {
    return "payments";
  }
  if (/\bjournals?\b/.test(value)) {
    return "journals";
  }
  if (/\bcontra\b/.test(value)) {
    return "contra";
  }
  if (/\bcustomers?\b/.test(value) && !/\b(sales?|revenue|outstanding|owe|receivable)\b/.test(value)) {
    return "customers";
  }
  if (/\bsuppliers?\b/.test(value) && !/\b(purchase|outstanding|owe|payable)\b/.test(value)) {
    return "suppliers";
  }
  return null;
}
