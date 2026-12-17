import { financialYearLabel } from "./period";
import type { StockProfitView } from "./stock-request";

export type StockReportItem = {
  stockItemName?: string;
  quantitySold?: number | null;
  quantityReturned?: number | null;
  unit?: string | null;
  netSalesExcludingGst?: number | null;
  costOfGoodsSold?: number | null;
  grossProfit?: number | null;
  grossProfitPercent?: number | null;
  status?: string;
  reason?: string;
};

export type StockReportPayload = {
  ok?: boolean;
  error?: string;
  message?: string;
  company?: string;
  currentCompany?: string;
  fromDate?: string;
  toDate?: string;
  items?: StockReportItem[];
  totals?: {
    itemCount?: number;
    soldGrossProfit?: number | null;
    soldSales?: number | null;
    soldCost?: number | null;
    grossSalesExcludingGst?: number | null;
    salesWithoutCost?: number | null;
    itemsWithoutCost?: number;
    netSalesExcludingGst?: number | null;
    creditNotesExcludingGst?: number | null;
  };
  voucherCounts?: {
    sales?: number;
    creditNotes?: number;
    cancelled?: number;
    optional?: number;
    duplicates?: number;
    stockJournals?: number;
  };
  reconciliation?: {
    pnlSales?: number | null;
    pnlCostOfSales?: number | null;
    pnlGrossProfit?: number | null;
    salesDifference?: number | null;
    salesReconciled?: boolean;
    costDifference?: number | null;
    costReconciled?: boolean;
    profitDifference?: number | null;
    fullyVerified?: boolean;
  };
  missing?: string[];
};

function money(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return "unavailable";
  }
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function cell(value: string): string {
  return value.replace(/\|/g, "/");
}

function quantityCell(item: StockReportItem, showQuantity: boolean): string {
  if (!showQuantity) {
    return "—";
  }
  if (item.quantitySold == null) {
    return "unavailable";
  }
  const unit = item.unit ? ` ${item.unit}` : "";
  const sold = `${item.quantitySold}${unit}`;
  if (item.quantityReturned) {
    return `${sold}; ${item.quantityReturned} returned`;
  }
  return sold;
}

function profitStatus(item: StockReportItem): "VERIFIED" | "UNAVAILABLE" {
  return item.status === "VERIFIED" && typeof item.grossProfit === "number" ? "VERIFIED" : "UNAVAILABLE";
}

function verifiedItems(items: StockReportItem[]): StockReportItem[] {
  return items
    .filter((item) => typeof item.grossProfit === "number")
    .sort((left, right) => Number(right.grossProfit) - Number(left.grossProfit));
}

function selectItems(items: StockReportItem[], view: StockProfitView): StockReportItem[] {
  const focus = view.focus ?? "overview";
  let rows = view.lossesOnly
    ? verifiedItems(items).filter((item) => Number(item.grossProfit) < 0).reverse()
    : focus === "overview" || focus === "highlight" || focus === "full" || view.limit != null
      ? verifiedItems(items)
      : [...items];
  if (!view.lossesOnly && focus === "full" && view.limit == null) {
    rows = [...items].sort((left, right) => {
      const leftProfit = typeof left.grossProfit === "number" ? left.grossProfit : Number.NEGATIVE_INFINITY;
      const rightProfit = typeof right.grossProfit === "number" ? right.grossProfit : Number.NEGATIVE_INFINITY;
      return rightProfit - leftProfit;
    });
  }
  const cap = view.limit ?? (focus === "full" ? 40 : focus === "highlight" ? 1 : 10);
  if (focus !== "explain") {
    rows = rows.slice(0, cap);
  }
  return rows;
}

function companyOf(payload: StockReportPayload): string {
  return [payload.currentCompany, payload.company].find(
    (value) => value && value !== "currently loaded company"
  ) || "currently loaded company";
}

function settingLine(company: string, periodLabel: string, year: string): string {
  return `${company}, ${periodLabel} (${year}).`;
}

function missingSentence(payload: StockReportPayload): string | null {
  const count = payload.totals?.itemsWithoutCost ?? 0;
  if (count <= 0) {
    return null;
  }
  const sales = money(payload.totals?.salesWithoutCost);
  const names = (payload.items ?? [])
    .filter((item) => profitStatus(item) === "UNAVAILABLE")
    .slice(0, 5)
    .map((item) => item.stockItemName || "Unnamed item");
  const named = names.length ? ` Including ${names.join(", ")}${count > names.length ? ` and ${count - names.length} more` : ""}.` : "";
  return `Cost was unavailable for ${count} sold item${count === 1 ? "" : "s"}${sales === "unavailable" ? "" : ` with sales of ${sales}`}, so their profit is not in this total.${named}`;
}

function table(items: StockReportItem[], showQuantity: boolean): string[] {
  if (items.length === 0) {
    return [];
  }
  const lines = [
    "",
    "| Stock item | Quantity sold | Net sales | Cost | Gross profit | Margin |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const item of items) {
    lines.push(
      `| ${cell(item.stockItemName || "Stock item")} | ${cell(quantityCell(item, showQuantity))} | ${money(item.netSalesExcludingGst)} | ${money(item.costOfGoodsSold)} | ${money(item.grossProfit)} | ${item.grossProfitPercent == null ? "unavailable" : `${item.grossProfitPercent}%`} |`
    );
  }
  return lines;
}

function companyGrossSentence(payload: StockReportPayload): string | null {
  const amount = payload.reconciliation?.pnlGrossProfit;
  if (typeof amount !== "number") {
    return null;
  }
  const itemProfit = payload.totals?.soldGrossProfit;
  const difference = payload.reconciliation?.profitDifference;
  let sentence = `Company gross profit on the Profit & Loss is **${money(amount)}**.`;
  if (typeof itemProfit === "number" && typeof difference === "number" && Math.abs(difference) > 0.05) {
    sentence += ` The verified item total differs from that by **${money(difference)}**.`;
  }
  if (payload.reconciliation?.fullyVerified) {
    sentence += " The item sales, item cost, and item gross profit match the Profit & Loss lines.";
  } else {
    sentence += " This item total is not fully verified against the company Profit & Loss.";
  }
  return sentence;
}

export function formatStockProfitReport(input: {
  payload: StockReportPayload;
  view: StockProfitView;
  periodLabel: string;
}): string {
  const { payload, view, periodLabel } = input;
  const company = companyOf(payload);
  const year =
    payload.fromDate && payload.fromDate !== "company current period"
      ? financialYearLabel(payload.fromDate, payload.toDate || payload.fromDate)
      : "the financial year loaded in Tally";
  if (!payload.ok) {
    return [
      settingLine(company, periodLabel, year),
      payload.error || payload.message || "Tally could not return stock profitability.",
      "No item profit was invented.",
    ].join("\n\n");
  }

  const focus = view.focus ?? "overview";
  const items = payload.items ?? [];
  const priced = verifiedItems(items);
  const best = priced[0];
  const worst = [...priced].reverse().find((item) => Number(item.grossProfit) < 0);
  const shown = focus === "explain" ? [] : selectItems(items, view);
  const pool = view.lossesOnly ? priced.filter((item) => Number(item.grossProfit) < 0) : priced;
  const hidden = Math.max(pool.length - shown.length, 0);
  const missing = missingSentence(payload);
  const companyLine = companyGrossSentence(payload);
  const profit = payload.totals?.soldGrossProfit;
  const lines: string[] = [];

  if (focus === "highlight") {
    if (!best || typeof best.grossProfit !== "number") {
      lines.push(`No sold item in ${periodLabel} had a verified gross profit.`);
      if (missing) {
        lines.push(missing);
      }
    } else {
      lines.push(
        `**${best.stockItemName}** had the highest verified item gross profit in ${periodLabel}: **${money(best.grossProfit)}** on net sales of **${money(best.netSalesExcludingGst)}**.`
      );
      if (missing) {
        lines.push(missing);
      }
    }
    lines.push(settingLine(company, periodLabel, year));
    return lines.join("\n\n");
  }

  if (view.lossesOnly) {
    if (shown.length === 0) {
      lines.push(`No sold item in ${periodLabel} had a verified gross loss.`);
    } else {
      const lead = worst && typeof worst.grossProfit === "number"
        ? `**${shown.length}** sold item${shown.length === 1 ? "" : "s"} made a verified gross loss in ${periodLabel}. The largest was **${worst.stockItemName}** at **${money(worst.grossProfit)}**.`
        : `**${shown.length}** sold item${shown.length === 1 ? "" : "s"} made a verified gross loss in ${periodLabel}.`;
      lines.push(lead);
    }
    if (missing) {
      lines.push(missing);
    }
    lines.push(...table(shown, view.showQuantity));
    lines.push(settingLine(company, periodLabel, year));
    return lines.filter((line) => line !== "").join("\n\n").replace(/\n\n\|/g, "\n|");
  }

  if (focus === "explain") {
    if (typeof profit === "number") {
      lines.push(
        `Verified item gross profit for ${periodLabel} was **${money(profit)}**, from net sales of **${money(payload.totals?.soldSales)}** and cost of **${money(payload.totals?.soldCost)}**. This covers ${payload.totals?.itemCount ?? items.length} sold items only where Tally returned a cost.`
      );
    } else {
      lines.push(`Verified item gross profit for ${periodLabel} is unavailable because Tally did not return a usable cost for the items sold.`);
    }
    if (best && typeof best.grossProfit === "number") {
      lines.push(`The strongest verified item was **${best.stockItemName}** at **${money(best.grossProfit)}**.`);
    }
    if (worst && typeof worst.grossProfit === "number") {
      lines.push(`The largest verified loss was **${worst.stockItemName}** at **${money(worst.grossProfit)}**.`);
    }
    if (missing) {
      lines.push(missing);
    }
    if (companyLine) {
      lines.push(companyLine);
    }
    lines.push(settingLine(company, periodLabel, year));
    return lines.join("\n\n");
  }

  if (typeof profit === "number") {
    lines.push(
      `Verified item gross profit for ${periodLabel} was **${money(profit)}** across **${priced.length}** items with a cost. Net sales of those items were **${money(payload.totals?.soldSales)}** and their cost was **${money(payload.totals?.soldCost)}**.`
    );
  } else if (items.length === 0) {
    lines.push(`Tally did not return any stock sold in ${periodLabel}.`);
  } else {
    lines.push(`Item gross profit for ${periodLabel} is unavailable because none of the sold items had a usable cost.`);
  }
  const notes: string[] = [];
  if (best && typeof best.grossProfit === "number") {
    notes.push(`Highest verified profit: **${best.stockItemName}**, **${money(best.grossProfit)}**.`);
  }
  if (worst && typeof worst.grossProfit === "number") {
    notes.push(`Largest verified loss: **${worst.stockItemName}**, **${money(worst.grossProfit)}**.`);
  }
  if (missing) {
    notes.push(missing);
  }
  if (companyLine) {
    notes.push(companyLine);
  }
  if (notes.length) {
    lines.push(notes.join(" "));
  }
  lines.push(...table(shown, view.showQuantity));
  if (hidden > 0 && focus !== "full") {
    lines.push(`${hidden} more items with a verified profit are in the total. Ask for the full list if you want them.`);
  }
  lines.push(settingLine(company, periodLabel, year));
  return lines.filter((line) => line !== "").join("\n\n").replace(/\n\n\|/g, "\n|");
}

export function formatStockProfitComparison(input: {
  left: { label: string; payload: StockReportPayload; profit: number | null };
  right: { label: string; payload: StockReportPayload; profit: number | null };
  view: StockProfitView;
}): string {
  const { left, right, view } = input;
  if (!left.payload.ok || !right.payload.ok) {
    const failed = [left, right].filter((side) => !side.payload.ok).map((side) => side.label);
    return `${failed.join(" and ")} could not be read from Tally. No comparison figure was invented.`;
  }
  const lines: string[] = [];
  if (left.profit != null && right.profit != null) {
    const difference = Math.round((right.profit - left.profit) * 100) / 100;
    const direction = difference === 0 ? "was unchanged" : difference < 0 ? "fell" : "rose";
    lines.push(
      `Verified item gross profit ${direction} from **${money(left.profit)}** in ${left.label} to **${money(right.profit)}** in ${right.label}${difference === 0 ? "" : `, a change of **${money(difference)}**`}.`
    );
    const leftSales = left.payload.totals?.soldSales;
    const rightSales = right.payload.totals?.soldSales;
    const leftCost = left.payload.totals?.soldCost;
    const rightCost = right.payload.totals?.soldCost;
    if (
      typeof leftSales === "number" &&
      typeof rightSales === "number" &&
      typeof leftCost === "number" &&
      typeof rightCost === "number"
    ) {
      lines.push(
        `Verified sales moved from **${money(leftSales)}** to **${money(rightSales)}**, and verified cost moved from **${money(leftCost)}** to **${money(rightCost)}**.`
      );
    }
  } else {
    lines.push("A comparison of verified item gross profit is unavailable because one period has no item with a usable cost.");
  }
  if (view.focus === "explain") {
    const leftMissing = left.payload.totals?.itemsWithoutCost ?? 0;
    const rightMissing = right.payload.totals?.itemsWithoutCost ?? 0;
    if (leftMissing || rightMissing) {
      lines.push(`Costs were unavailable for ${leftMissing} sold items in ${left.label} and ${rightMissing} in ${right.label}, so both item totals are incomplete.`);
    }
    return lines.join("\n\n");
  }
  if (view.lossesOnly || view.focus === "highlight") {
    lines.push(formatStockProfitReport({ payload: left.payload, view, periodLabel: left.label }));
    lines.push(formatStockProfitReport({ payload: right.payload, view, periodLabel: right.label }));
    return lines.join("\n\n");
  }
  const leftBest = verifiedItems(left.payload.items ?? [])[0];
  const rightBest = verifiedItems(right.payload.items ?? [])[0];
  if (leftBest && rightBest) {
    lines.push(
      `Highest verified item: **${leftBest.stockItemName}** (${money(leftBest.grossProfit)}) in ${left.label}, and **${rightBest.stockItemName}** (${money(rightBest.grossProfit)}) in ${right.label}.`
    );
  }
  return lines.join("\n\n");
}
