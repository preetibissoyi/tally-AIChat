import type { ChatTurn } from "./intent";
import {
  clarifyAmbiguousPeriod,
  defaultPeriod,
  resolvePeriod,
  resolvePeriodComparison,
  type ResolvedPeriod,
} from "./period";

export type StockProfitFocus = "overview" | "highlight" | "explain" | "full";

export type StockProfitView = {
  limit: number | null;
  lossesOnly: boolean;
  showQuantity: boolean;
  detail: boolean;
  focus: StockProfitFocus;
};

export type StockProfitRequest =
  | { action: "clarify"; question: string }
  | {
      action: "report";
      periods: ResolvedPeriod[];
      view: StockProfitView;
      comparison: boolean;
    };

const defaultView = (): StockProfitView => ({
  limit: null,
  lossesOnly: false,
  showQuantity: true,
  detail: false,
  focus: "overview",
});

export function isStockProfitQuestion(text: string): boolean {
  const stockScope =
    /\b(stock[-\s]?wise|item[-\s]?wise|stock items?|per item|by item|stock profit|stock sales)\b/i.test(
      text
    ) || (/\bstocks?\b/i.test(text) && /\b(sale|sell|sold|selling)\b/i.test(text));
  const profit = /\b(profit|profitability|margin|loss)\b/i.test(text);
  const productsSold =
    /\b(which|what)\b/i.test(text) &&
    /\b(products?|items?|stocks?)\b/i.test(text) &&
    /\b(sold|sale|sell)\b/i.test(text) &&
    !/\b(low|loss|profit)\b/i.test(text);
  const ranked =
    /\b(top\s+\d+|highest|loss-making|most profitable)\b/i.test(text) &&
    /\b(stock|items?)\b/i.test(text) &&
    /\b(profit|profitable|loss|margin)\b/i.test(text);
  return (profit && stockScope) || productsSold || ranked || /\bstock profit\b/i.test(text);
}

export function isStockRefinement(text: string): boolean {
  if (/\b(stock[-\s]?wise|item[-\s]?wise|stock profit|stock sales)\b/i.test(text)) {
    return false;
  }
  return (
    /\b(highest|largest|biggest|most profitable|loss-making|sold at a loss|at a loss)\b/i.test(text) ||
    /\b(explain|why|simple language)\b/i.test(text) ||
    (/\bcompare\b/i.test(text) && !/\b(sales?|purchase|outstanding|receivable|payable|balance sheet)\b/i.test(text)) ||
    /\b(full list|complete breakdown|all items|show more|show the rest)\b/i.test(text) ||
    (/\btop\s+\d+\b/i.test(text) && !/\bfinancial year\b/i.test(text))
  );
}

export function isStockProfitFollowUp(text: string): boolean {
  const value = text.trim();
  if (!value) {
    return false;
  }
  if (isStockRefinement(value)) {
    return true;
  }
  if (isStockProfitQuestion(value)) {
    return false;
  }
  if (/\binclude\b/i.test(value) && /\b(quantity|qty)\b/i.test(value)) {
    return true;
  }
  if (
    /\b(which|what)\b/i.test(value) &&
    /\b(product|products|item|items|stock)\b/i.test(value) &&
    /\b(profit|loss)\b/i.test(value)
  ) {
    return true;
  }
  if (/\b(explain|why|simple language)\b/i.test(value)) {
    return true;
  }
  if (
    /\bcompare\b/i.test(value) &&
    !/\b(sales?|purchase|outstanding|receivable|payable|balance sheet|trial balance)\b/i.test(value)
  ) {
    return true;
  }
  if (/\b(full list|complete breakdown|all items|show more|show the rest)\b/i.test(value)) {
    return true;
  }
  if (/\b(sold at a loss|at a loss|loss-making)\b/i.test(value)) {
    return true;
  }
  if (
    (/\btop\s+\d+\b/i.test(value) || /\bloss-making\b/i.test(value) || /\bhighest loss\b/i.test(value)) &&
    !/\b(customer|customers|party|parties|supplier|suppliers|debtor|debtors|creditor|creditors)\b/i.test(value)
  ) {
    return true;
  }
  return /^(?:(?:now\s+)?(?:please\s+)?(?:show|give)(?:\s+me)?\s+(?:only\s+)?(?:the\s+)?)?(?:(?:what|how)\s+about\s+)?(?:the\s+)?(?:same(?:\s+for)?\s+)?(?:for\s+)?(?:last\s+month|previous\s+month|this\s+month|current\s+month|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+\d{4})?\s*\??$/i.test(
    value
  );
}

function applyView(view: StockProfitView, text: string): StockProfitView {
  const next = { ...view };
  const top = text.match(/\btop\s+(\d+)\b/i);
  if (top) {
    next.limit = Number(top[1]);
  }
  if (/\b(loss-making|highest loss|losses)\b/i.test(text)) {
    next.lossesOnly = true;
  }
  if (/\b(quantity|qty)\b/i.test(text)) {
    next.showQuantity = true;
  }
  if (/\b(detail|breakdown|break down|full list|complete breakdown|all items|show more|show the rest)\b/i.test(text)) {
    next.detail = true;
    next.focus = "full";
  }
  if (/\b(loss-making|highest loss|losses|sold at a loss|at a loss)\b/i.test(text)) {
    next.lossesOnly = true;
  }
  if (/\b(explain|why|simple language)\b/i.test(text)) {
    next.focus = "explain";
  } else if (
    /\b(highest|largest|biggest|most profitable)\b/i.test(text) &&
    /\bprofit\b/i.test(text) &&
    !top
  ) {
    next.focus = "highlight";
    next.limit = 1;
  }
  if (top && Number(top[1]) > 1 && next.focus === "highlight") {
    next.focus = "overview";
  }
  return next;
}

export function resolveStockProfitRequest(
  message: string,
  context: ChatTurn[] = [],
  today = new Date()
): StockProfitRequest {
  const turns = [
    ...context.filter((turn) => turn.role === "user").map((turn) => turn.content),
    message,
  ];
  let anchor = 0;
  for (let index = 0; index < turns.length; index += 1) {
    if (isStockProfitQuestion(turns[index]) && !isStockRefinement(turns[index])) {
      anchor = index;
    }
  }
  let period: ResolvedPeriod | null = null;
  let comparison: [ResolvedPeriod, ResolvedPeriod] | null = null;
  let view = defaultView();
  for (let index = anchor; index < turns.length; index += 1) {
    const text = turns[index];
    const clarification = clarifyAmbiguousPeriod(text, today);
    if (clarification) {
      return { action: "clarify", question: clarification };
    }
    const pair = resolvePeriodComparison(text, today);
    const comparedMonth = !pair && /\bcompare\b/i.test(text) ? resolvePeriod(text, today) : null;
    if (pair) {
      comparison = pair;
      period = null;
    } else if (comparedMonth && period) {
      comparison = [period, comparedMonth];
      period = null;
    } else if (comparedMonth) {
      period = comparedMonth;
      comparison = null;
    } else {
      const next = resolvePeriod(text, today);
      if (next) {
        period = next;
        comparison = null;
      }
    }
    view = applyView(view, text);
  }
  const periods = comparison ?? [period ?? defaultPeriod(today)];
  return {
    action: "report",
    periods,
    view,
    comparison: periods.length === 2,
  };
}
