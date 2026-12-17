import type { ReturnTreatment } from "./intent";
import { formatStockProfitReport, type StockReportPayload } from "./stock-profit-report";
import type { StockProfitView } from "./stock-request";

export type TallyLine = {
  name?: string;
  amount?: number | null;
  subAmount?: number | null;
  mainAmount?: number | null;
  debit?: number | null;
  credit?: number | null;
};

export type TallyPayload = {
  ok?: boolean;
  error?: string;
  message?: string;
  company?: string;
  currentCompany?: string;
  fromDate?: string;
  toDate?: string;
  report?: string;
  resource?: string;
  lines?: TallyLine[];
  records?: Array<{
    name?: string;
    party?: string;
    amount?: number | null;
    closingBalance?: number | null;
  }>;
  summary?: {
    count?: number;
    signedTotal?: number;
    absoluteTotal?: number;
    rowsWithAmount?: number;
    amountBasis?: string;
    exclusiveTotal?: number | null;
    taxTotal?: number | null;
    taxSplitComplete?: boolean;
    emptyVouchers?: number;
    vouchersWithLedgers?: number;
    cancelledVouchers?: number;
    repeatedAccountLines?: number;
    maxDate?: string;
    lastEntryDate?: string;
    creditNotesExcluded?: number | null;
    debitNotesExcluded?: number | null;
    creditNoteVouchers?: number;
    debitNoteVouchers?: number;
    creditNotesNotOnSales?: number;
    debitNotesNotOnPurchases?: number;
    creditNotesUnverified?: number;
    debitNotesUnverified?: number;
    netExclusiveTotal?: number | null;
    netVoucherTotal?: number | null;
    returnVoucherTotal?: number | null;
    returnVoucherError?: string;
  };
  groups?: Array<{
    key?: string;
    count?: number;
    absoluteTotal?: number;
    exclusiveTotal?: number | null;
    netExclusiveTotal?: number | null;
    taxTotal?: number | null;
    taxSplitComplete?: boolean;
  }>;
  truncated?: boolean;
  invented?: boolean;
  statementProfit?: {
    grossProfit?: number | null;
    netProfit?: number | null;
    computedGrossProfit?: number | null;
    note?: string;
    grossSource?: string;
  } | null;
  items?: StockProfitItem[];
  totals?: {
    netSalesExcludingGst?: number | null;
    grossSalesExcludingGst?: number | null;
    creditNotesExcludingGst?: number | null;
    costOfGoodsSold?: number | null;
    grossProfit?: number | null;
    soldGrossProfit?: number | null;
    soldSales?: number | null;
    soldCost?: number | null;
    salesWithoutCost?: number | null;
    itemsWithoutCost?: number;
    verifiedItems?: number;
    partialItems?: number;
    unverifiedItems?: number;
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
    pnlGrossProfit?: number | null;
    salesReconciled?: boolean;
    salesDifference?: number | null;
    valuationReconciled?: boolean;
    costReconciled?: boolean;
    costDifference?: number | null;
    profitDifference?: number | null;
    fullyVerified?: boolean;
    outwardFollowsSales?: boolean;
  };
  methodology?: string[];
  missing?: string[];
};

export type StockProfitItem = {
  stockItemName?: string;
  quantitySold?: number | null;
  quantityReturned?: number | null;
  unit?: string | null;
  grossSalesExcludingGst?: number | null;
  creditNotesExcludingGst?: number | null;
  netSalesExcludingGst?: number | null;
  costOfGoodsSold?: number | null;
  grossProfit?: number | null;
  grossProfitPercent?: number | null;
  status?: string;
  reason?: string;
};

export type TallyFactRow = {
  label: string;
  amount: string | null;
  note?: string;
};

export type TallyAnswerFacts = {
  company: string;
  period: string;
  intent: string;
  requested: {
    excludeGst: boolean;
    byParty: boolean;
  };
  meaning: string;
  rows: TallyFactRow[];
  unavailable: string | null;
  mustQuote: string[];
  allowedAmounts: string[];
};

export function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function lineAmount(line: TallyLine): number | null {
  const values = [
    line.amount,
    line.subAmount,
    line.mainAmount,
    line.credit,
    line.debit,
  ];
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function findLine(lines: TallyLine[], pattern: RegExp): TallyLine | undefined {
  return lines.find((line) => pattern.test(String(line.name || "")));
}

function asLines(payload: TallyPayload): TallyLine[] {
  if (payload.lines && payload.lines.length) {
    return payload.lines;
  }
  return (payload.records || []).map((row) => ({
    name: row.name,
    amount: row.amount ?? row.closingBalance,
  }));
}

function signedAmount(line: TallyLine | undefined): number | null {
  if (!line) {
    return null;
  }
  const values = [line.amount, line.subAmount, line.mainAmount, line.credit, line.debit];
  for (const value of values) {
    if (value == null) {
      continue;
    }
    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return numeric;
    }
  }
  return null;
}

export function computeProfitFromStatement(lines: TallyLine[] = []): {
  net?: { label: string; amount: number };
  gross?: { label: string; amount: number };
  note?: string;
  sales: number;
  openingStock: number | null;
  purchases: number | null;
  closingStock: number | null;
  costOfSales: number;
  directExpenses: number;
} | null {
  const salesLine = lines.find((line) => /^sales accounts$/i.test(String(line.name || "").trim()));
  const sales = signedAmount(salesLine);
  if (sales == null) {
    return null;
  }
  const costLine = lines.find((line) => /^cost of sales/i.test(String(line.name || "").trim()));
  const opening = signedAmount(lines.find((line) => /opening stock/i.test(String(line.name || ""))));
  const purchases = signedAmount(lines.find((line) => /purchase accounts/i.test(String(line.name || ""))));
  const closing = signedAmount(lines.find((line) => /closing stock/i.test(String(line.name || ""))));
  const component = opening == null && purchases == null
    ? null
    : Math.round((Math.abs(opening || 0) + Math.abs(purchases || 0) - Math.abs(closing || 0)) * 100) / 100;
  const costFromLine = signedAmount(costLine);
  let costOfSales: number;
  let costBasis: "line" | "components";
  if (costFromLine != null) {
    costOfSales = Math.round(Math.abs(costFromLine) * 100) / 100;
    costBasis = "line";
  } else if (component != null) {
    costOfSales = component;
    costBasis = "components";
  } else {
    return null;
  }
  const directLine = lines.find((line) => /^direct expenses$/i.test(String(line.name || "").trim()));
  const incomeLine = lines.find((line) => /^indirect incomes$/i.test(String(line.name || "").trim()));
  const indirectLine = lines.find((line) => /^indirect expenses$/i.test(String(line.name || "").trim()));
  const directAmount = signedAmount(directLine);
  const incomeAmount = signedAmount(incomeLine);
  const indirectAmount = signedAmount(indirectLine);
  const blanks = [
    directLine && directAmount == null ? "Direct Expenses" : "",
    incomeLine && incomeAmount == null ? "Indirect Incomes" : "",
    indirectLine && indirectAmount == null ? "Indirect Expenses" : "",
  ].filter(Boolean);
  const directExpenses = Math.round(Math.abs(directAmount || 0) * 100) / 100;
  const gross = Math.round((sales - costOfSales - directExpenses) * 100) / 100;
  const net = Math.round((gross + Math.abs(incomeAmount || 0) - Math.abs(indirectAmount || 0)) * 100) / 100;
  let note = "Tally did not export a separate Gross Profit row. This figure is computed from the Profit & Loss lines Tally did export (Sales − Cost of Sales − Direct Expenses + Indirect Incomes − Indirect Expenses).";
  if (costBasis === "components") {
    note += " Cost of Sales was not on the report, so it is opening stock plus purchases minus closing stock.";
  } else if (component != null && Math.abs(costOfSales - component) <= 0.05) {
    note += " Opening stock plus purchases minus closing stock matches Cost of Sales.";
  }
  if (blanks.length) {
    note += ` ${blanks.join(" and ")} had no amount in the Tally XML and were treated as nil.`;
  }
  return {
    gross: { label: "Gross Profit", amount: gross },
    net: { label: "Nett Profit", amount: net },
    note,
    sales,
    openingStock: opening == null ? null : Math.round(Math.abs(opening) * 100) / 100,
    purchases: purchases == null ? null : Math.round(Math.abs(purchases) * 100) / 100,
    closingStock: closing == null ? null : Math.round(Math.abs(closing) * 100) / 100,
    costOfSales,
    directExpenses,
  };
}

function resolveProfitFigures(lines: TallyLine[]): {
  net?: { label: string; amount: number };
  gross?: { label: string; amount: number };
  note: string;
} {
  const reported = extractProfitFigures(lines);
  const computed = computeProfitFromStatement(lines);
  return {
    net: reported.net ?? computed?.net,
    gross: reported.gross ?? computed?.gross,
    note: !reported.gross && computed?.gross ? computed?.note || "" : "",
  };
}

export function extractProfitFigures(lines: TallyLine[] = []): {
  net?: { label: string; amount: number };
  gross?: { label: string; amount: number };
} {
  const netLine =
    findLine(lines, /\bnett?\s*profit\b/i) ||
    findLine(lines, /\bnett?\s*loss\b/i) ||
    findLine(lines, /\bprofit\s+for\s+the\s+period\b/i) ||
    findLine(lines, /\bperiod\s+profit\b/i) ||
    findLine(lines, /^profit$/i);
  const grossLine =
    findLine(lines, /\bgross\s*profit\b/i) || findLine(lines, /\bgross\s*loss\b/i);

  const result: {
    net?: { label: string; amount: number };
    gross?: { label: string; amount: number };
  } = {};

  if (netLine) {
    const amount = lineAmount(netLine);
    if (amount != null) {
      result.net = { label: netLine.name || "Net profit", amount };
    }
  }
  if (grossLine) {
    const amount = lineAmount(grossLine);
    if (amount != null) {
      result.gross = { label: grossLine.name || "Gross profit", amount };
    }
  }
  return result;
}

export function netProfitAmount(
  payload: TallyPayload
): { amount: number; computed: boolean } | null {
  if (!payload.ok) {
    return null;
  }
  const statement = asLines(payload);
  const reported = extractProfitFigures(statement);
  if (reported.net) {
    return { amount: reported.net.amount, computed: false };
  }
  const computed = computeProfitFromStatement(statement);
  if (!computed?.net) {
    return null;
  }
  return { amount: computed.net.amount, computed: true };
}

export function companyName(payload: TallyPayload): string {
  const named = [payload.currentCompany, payload.company].find(
    (value) => value && value !== "currently loaded company"
  );
  return named || "currently loaded company";
}

function periodLine(label: string, payload: TallyPayload): string {
  if (payload.fromDate && payload.toDate && payload.fromDate !== "company current period") {
    return label;
  }
  return "Company current period in Tally";
}

function returnNoun(intent: string): string {
  return intent === "purchases" ? "debit notes" : "credit notes";
}

function accountName(intent: string): string {
  return intent === "purchases" ? "Purchase Accounts" : "Sales Accounts";
}

function presentExclusiveSales(input: {
  intent: string;
  summary: NonNullable<TallyPayload["summary"]>;
  treatment: ReturnTreatment;
  voucherCount: number;
}): { lines: string[]; rows: TallyFactRow[]; meaning: string; detailNotes: string[] } | null {
  const { intent, summary, treatment, voucherCount } = input;
  if (summary.amountBasis !== "excluding_gst" || !summary.taxSplitComplete || summary.exclusiveTotal == null) {
    return null;
  }
  const noun = returnNoun(intent);
  const label = intent === "purchases" ? "Purchases" : "Sales";
  const gross = summary.exclusiveTotal;
  const net = summary.netExclusiveTotal;
  const adjustment = intent === "purchases" ? summary.debitNotesExcluded : summary.creditNotesExcluded;
  const adjustmentCount = intent === "purchases" ? summary.debitNoteVouchers : summary.creditNoteVouchers;
  const ignored = intent === "purchases" ? summary.debitNotesNotOnPurchases : summary.creditNotesNotOnSales;
  const unverified = intent === "purchases" ? summary.debitNotesUnverified : summary.creditNotesUnverified;
  const lastEntry = summary.lastEntryDate || summary.maxDate;
  const counted = summary.vouchersWithLedgers ?? Math.max(voucherCount - (summary.emptyVouchers ?? 0), 0);
  const notes = [
    `${counted} ${intent} ${counted === 1 ? "voucher" : "vouchers"} had a ${accountName(intent)} amount.`,
    summary.emptyVouchers
      ? `${summary.emptyVouchers} empty ${summary.emptyVouchers === 1 ? "voucher" : "vouchers"} had no amount and ${summary.emptyVouchers === 1 ? "was" : "were"} left out.`
      : "",
    summary.cancelledVouchers
      ? `${summary.cancelledVouchers} cancelled or optional ${summary.cancelledVouchers === 1 ? "voucher was" : "vouchers were"} left out.`
      : "",
    ignored
      ? `${ignored} ${ignored === 1 ? noun.replace(/s$/, "") : noun} did not post to ${accountName(intent)} and ${ignored === 1 ? "was" : "were"} not deducted.`
      : "",
    summary.repeatedAccountLines
      ? `Tally repeated ${summary.repeatedAccountLines} ${accountName(intent)} ${summary.repeatedAccountLines === 1 ? "line" : "lines"}. Each copy is included in the gross total.`
      : "",
    lastEntry ? `Last entry date: ${lastEntry}.` : "",
  ].filter(Boolean);

  const grossTitle = `Gross ${label} Excluding GST`;
  const netTitle = `Net ${label} Excluding GST`;
  const adjustmentTitle = noun.replace(/\b\w/g, (letter) => letter.toUpperCase());
  const grossRow: TallyFactRow = {
    label: grossTitle,
    amount: formatInr(gross),
    note: notes.join(" "),
  };
  const adjustmentRow: TallyFactRow | null =
    typeof adjustment === "number"
      ? {
          label: adjustmentTitle,
          amount: formatInr(adjustment),
          note: `${adjustmentCount ?? 0} vouchers posted to ${accountName(intent)}.`,
        }
      : null;
  const netRow: TallyFactRow | null =
    typeof net === "number"
      ? {
          label: netTitle,
          amount: formatInr(net),
          note: `Gross ${formatInr(gross)} minus ${noun} posted to ${accountName(intent)}.`,
        }
      : null;

  const sameFigure = typeof net === "number" && net === gross;
  const netMissingReason = unverified
    ? `${unverified} ${noun} had no ledger allocation, so they were not treated as zero.`
    : summary.returnVoucherError
      ? `${noun[0].toUpperCase()}${noun.slice(1)} could not be read from Tally.`
      : "The credit-note adjustment is incomplete.";
  let meaning: string;
  let ordered: TallyFactRow[];
  let primaryTitle = netTitle;
  let primaryAmount: string | null = netRow?.amount ?? null;
  let primaryNote = "";
  if (treatment === "gross") {
    meaning = `The requested figure is gross ${label.toLowerCase()} excluding GST. ${noun[0].toUpperCase()}${noun.slice(1)} were not deducted.`;
    ordered = [grossRow, ...(adjustmentRow ? [adjustmentRow] : []), ...(netRow ? [netRow] : [])];
    primaryTitle = grossTitle;
    primaryAmount = grossRow.amount;
    primaryNote = `${noun[0].toUpperCase()}${noun.slice(1)} were not deducted.`;
  } else if (treatment === "net" && netRow == null) {
    meaning = `Net ${label.toLowerCase()} excluding GST was not calculated. ${netMissingReason}`;
    ordered = [grossRow, ...(adjustmentRow ? [adjustmentRow] : [])];
    primaryTitle = netTitle;
    primaryAmount = null;
    primaryNote = meaning;
  } else if (netRow) {
    meaning = sameFigure
      ? `No ${noun} posted to ${accountName(intent)} were found, so gross and net ${label.toLowerCase()} excluding GST are the same.`
      : `Net ${label.toLowerCase()} excluding GST is the ${accountName(intent)} total after ${noun} posted to that account.`;
    ordered = [netRow, grossRow, ...(adjustmentRow ? [adjustmentRow] : [])];
    primaryNote = sameFigure ? meaning : "";
  } else if (unverified || summary.returnVoucherError) {
    meaning = `Gross ${label.toLowerCase()} excluding GST is available and ${noun} were not deducted. Net ${label.toLowerCase()} was not calculated because ${netMissingReason}`;
    ordered = [grossRow, ...(adjustmentRow ? [adjustmentRow] : [])];
    primaryTitle = grossTitle;
    primaryAmount = grossRow.amount;
    primaryNote = meaning;
  } else {
    meaning = `${label} excluding GST is the ${accountName(intent)} total on these vouchers. ${noun[0].toUpperCase()}${noun.slice(1)} were not deducted.`;
    ordered = [
      {
        label: `${label} Excluding GST`,
        amount: formatInr(gross),
        note: notes.join(" "),
      },
    ];
    primaryTitle = `${label} Excluding GST`;
    primaryAmount = formatInr(gross);
    primaryNote = `${noun[0].toUpperCase()}${noun.slice(1)} were not deducted.`;
  }

  const breakdownRows = ordered.filter((row) => row.label !== primaryTitle);
  const breakdown = breakdownRows.length
    ? [
        "### Breakdown",
        "",
        "| Component | Amount |",
        "| --- | ---: |",
        ...breakdownRows.map((row) => `| ${row.label} | ${row.amount} |`),
      ].join("\n")
    : "";
  const primary = primaryAmount
    ? [`## ${primaryTitle}`, "", `**${primaryAmount}**`, primaryNote].filter(Boolean).join("\n\n")
    : [`## ${primaryTitle}`, "", primaryNote].filter(Boolean).join("\n\n");
  const lines = [primary, breakdown].filter(Boolean);
  if (typeof adjustment === "number") {
    const posted = adjustmentCount ?? 0;
    notes.push(
      `${posted} ${posted === 1 ? noun.replace(/s$/, "") : noun} ${posted === 1 ? "was" : "were"} posted to ${accountName(intent)}.`
    );
  }
  return { lines, rows: ordered, meaning, detailNotes: notes };
}

export function formatDirectTallyReply(input: {
  intent: string;
  periodLabel: string;
  payload: TallyPayload;
  returnTreatment?: ReturnTreatment;
  stockView?: StockProfitView;
}): string {
  const { intent, periodLabel, payload } = input;
  const returnTreatment = input.returnTreatment ?? "unspecified";
  if (!payload.ok) {
    return [
      "I could not complete that Tally request.",
      payload.error || payload.message || "Tally returned an error.",
      "No figures were invented.",
    ].join("\n");
  }

  const company = companyName(payload);
  const header = [
    `Company: ${company}`,
    `Period: ${periodLine(periodLabel, payload)}`,
  ];

  if (intent === "company") {
    return `Yes, TallyPrime is connected.\nCompany: ${company}\nSource: TallyPrime.`;
  }

  if (intent === "stock_profit") {
    return formatStockProfitReport({
      payload: payload as StockReportPayload,
      view: input.stockView ?? {
        limit: null,
        lossesOnly: false,
        showQuantity: true,
        detail: false,
        focus: "overview",
      },
      periodLabel: periodLine(periodLabel, payload),
    });
  }

  if (intent === "profit") {
    const statement = asLines(payload);
    const figures = resolveProfitFigures(statement);
    const computedNote = figures.note;
    if (!figures.net && !figures.gross) {
      return [
        ...header,
        "Tally returned a Profit & Loss report, but it did not include a parseable net or gross profit line.",
        "No profit figure was calculated from sales vouchers alone.",
        "Source: TallyPrime Profit & Loss report.",
      ].join("\n");
    }

    const lines = [...header];
    if (figures.net) {
      const isLoss = /loss/i.test(figures.net.label) || figures.net.amount < 0;
      lines.push(
        `${isLoss ? "Net loss" : "Net profit"}: ${formatInr(Math.abs(figures.net.amount))}`
      );
    }
    if (figures.gross) {
      const isLoss = /loss/i.test(figures.gross.label) || figures.gross.amount < 0;
      lines.push(
        `${isLoss ? "Gross loss" : "Gross profit"}: ${formatInr(Math.abs(figures.gross.amount))}`
      );
    }
    const working = computeProfitFromStatement(statement);
    if (working) {
      const parts = [
        `Sales Accounts were ${formatInr(working.sales)}`,
        `cost of sales was ${formatInr(working.costOfSales)}`,
        `direct expenses were ${formatInr(working.directExpenses)}`,
      ];
      if (working.openingStock != null && working.purchases != null && working.closingStock != null) {
        parts.push(
          `from opening stock ${formatInr(working.openingStock)}, purchases ${formatInr(working.purchases)}, and closing stock ${formatInr(working.closingStock)}`
        );
      }
      lines.push(`${parts.join(", ")}. Credit notes posted to Sales Accounts are already inside this amount.`);
    }
    if (computedNote) {
      lines.push(computedNote);
    }
    lines.push("Source: TallyPrime Profit & Loss report.");
    return lines.join("\n");
  }

  if (intent === "sales" || intent === "purchases") {
    const summary = payload.summary;
    const label = intent === "sales" ? "Sales" : "Purchases";
    if (summary?.amountBasis === "excluding_gst") {
      const presented = presentExclusiveSales({
        intent,
        summary,
        treatment: returnTreatment,
        voucherCount: summary.count ?? 0,
      });
      if (presented) {
        const details = [
          "### Details",
          "",
          ...header,
          "",
          presented.detailNotes.join(" "),
          "",
          `Source: TallyPrime ${intent === "sales" ? "Sales Accounts" : "Purchase Accounts"} ledger on these vouchers.`,
        ].join("\n");
        return [...presented.lines, details].join("\n\n");
      }
      return [
        ...header,
        `Tally did not return a ${intent === "sales" ? "Sales Accounts" : "Purchase Accounts"} amount on every voucher, so a total excluding GST was not calculated.`,
        "The voucher total including GST was not reused as the excluding-GST figure.",
        `Source: TallyPrime ${intent} vouchers.`,
      ].join("\n");
    }
    if (summary?.rowsWithAmount) {
      const voucherTotal = Math.abs(Number(summary.absoluteTotal || summary.signedTotal || 0));
      const netVoucher = summary.netVoucherTotal;
      const lines = [
        ...header,
        returnTreatment === "net" && typeof netVoucher === "number"
          ? `${label} after ${returnNoun(intent)}, including GST: ${formatInr(netVoucher)}`
          : `${label} including GST: ${formatInr(voucherTotal)}`,
        returnTreatment === "net" && typeof netVoucher === "number"
          ? `Gross ${label.toLowerCase()} including GST, ${returnNoun(intent)} not deducted: ${formatInr(voucherTotal)}`
          : "",
        returnTreatment === "gross" ? `${returnNoun(intent)[0].toUpperCase()}${returnNoun(intent).slice(1)} were not deducted.` : "",
        `Vouchers included: ${summary.count ?? payload.records?.length ?? 0}`,
        summary.lastEntryDate || summary.maxDate ? `Last entry date: ${summary.lastEntryDate || summary.maxDate}.` : "",
        payload.truncated ? "This page is truncated; do not treat it as a complete total." : "",
        `Source: TallyPrime ${intent} vouchers.`,
      ];
      return lines.filter(Boolean).join("\n");
    }
    return [
      ...header,
      `Tally returned no ${intent} vouchers with amounts for this period.`,
      `Source: TallyPrime ${intent} vouchers.`,
    ].join("\n");
  }

  if (
    intent === "outstanding_receivables" ||
    intent === "outstanding_payables" ||
    intent === "cash" ||
    intent === "bank" ||
    intent === "ledger"
  ) {
    const rows = payload.records ?? [];
    const shown = rows.slice(0, 8).map((row) => {
      const amount = row.amount ?? row.closingBalance;
      const amountText =
        typeof amount === "number" ? formatInr(amount) : "amount not in Tally response";
      return `- ${row.name || "Unnamed"}: ${amountText}`;
    });
    return [
      ...header,
      shown.length ? shown.join("\n") : "Tally returned no matching ledgers.",
      payload.truncated ? "More rows exist in Tally than are shown here." : "",
      "Source: TallyPrime.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (intent === "balance_sheet" || intent === "trial_balance") {
    const lines = payload.lines ?? [];
    const preview = lines.slice(0, 12).map((line) => {
      const amount = lineAmount(line);
      return `- ${line.name || "Line"}: ${amount == null ? "amount not in Tally response" : formatInr(amount)}`;
    });
    return [
      ...header,
      preview.length ? preview.join("\n") : "Tally did not return parseable report lines.",
      `Source: TallyPrime ${intent.replace("_", " ")} report.`,
    ].join("\n");
  }

  return [
    ...header,
    "Tally returned data for this request. Ask for a specific figure if you need a named total.",
    "Source: TallyPrime.",
  ].join("\n");
}

function inrOrNull(amount: number | null | undefined): string | null {
  return typeof amount === "number" && Number.isFinite(amount) ? formatInr(amount) : null;
}

function partyRows(payload: TallyPayload, excludeGst: boolean): TallyFactRow[] {
  const groups = payload.groups ?? [];
  const shown = groups.slice(0, 12);
  const rows = shown.map((group) => {
    const useExclusive = excludeGst && group.taxSplitComplete && group.exclusiveTotal != null;
    return {
      label: group.key || "Unnamed party",
      amount: useExclusive
        ? inrOrNull(group.exclusiveTotal)
        : excludeGst
          ? null
          : inrOrNull(group.absoluteTotal),
      note: excludeGst && !useExclusive
        ? `${group.count ?? 0} vouchers. The Sales or Purchase Accounts amount was not available for this party.`
        : `${group.count ?? 0} vouchers`,
    };
  });
  const hidden = groups.slice(12);
  if (hidden.length > 0) {
    const hiddenTotal = hidden.reduce((sum, group) => sum + Number(group.absoluteTotal || 0), 0);
    rows.push({
      label: "Other parties combined",
      amount: excludeGst ? null : inrOrNull(hiddenTotal),
      note: excludeGst
        ? `${hidden.length} more parties. Their excluding-GST amounts are not listed separately.`
        : `${hidden.length} more parties, voucher totals including GST.`,
    });
  }
  return rows;
}

function stockProfitFacts(payload: TallyPayload): {
  meaning: string;
  rows: TallyFactRow[];
  unavailable: string | null;
} {
  const rows: TallyFactRow[] = [];
  if (typeof payload.totals?.soldGrossProfit === "number") {
    rows.push({
      label: "Gross profit of stock sold",
      amount: formatInr(payload.totals.soldGrossProfit),
      note: "Sales excluding GST minus the cost of the items sold. Stock that was not sold is left out.",
    });
  }
  if (payload.totals?.netSalesExcludingGst != null) {
    rows.push({
      label: "Item net sales excluding GST",
      amount: formatInr(payload.totals.netSalesExcludingGst),
    });
  }
  if (payload.totals?.costOfGoodsSold != null) {
    rows.push({
      label: "Item cost of goods sold",
      amount: formatInr(payload.totals.costOfGoodsSold),
    });
  }
  for (const item of (payload.items ?? []).slice(0, 12)) {
    if (item.netSalesExcludingGst == null) {
      continue;
    }
    rows.push({
      label: item.stockItemName || "Stock item",
      amount: formatInr(item.netSalesExcludingGst),
      note: item.costOfGoodsSold == null
        ? "Cost of goods sold is unavailable for this item."
        : `Gross profit ${formatInr(item.grossProfit || 0)}.`,
    });
  }
  return {
    meaning: typeof payload.totals?.soldGrossProfit === "number"
      ? "Gross profit covers only stock items sold in the period whose cost Tally returned."
      : "Item sales excluding GST are verified from inventory allocations. Item cost was not available, so gross profit of stock sold was not calculated.",
    rows,
    unavailable: rows.length ? null : "Tally did not return stock-item sales or an aggregate gross profit.",
  };
}

export function buildTallyAnswerFacts(input: {
  intent: string;
  periodLabel: string;
  payload: TallyPayload;
  excludeGst: boolean;
  byParty: boolean;
  returnTreatment?: ReturnTreatment;
}): TallyAnswerFacts {
  const { intent, periodLabel, payload, excludeGst, byParty } = input;
  const returnTreatment = input.returnTreatment ?? "unspecified";
  const company = companyName(payload);
  const period = periodLine(periodLabel, payload);
  const rows: TallyFactRow[] = [];
  let meaning = "These figures were returned by TallyPrime.";
  let unavailable: string | null = null;

  if (intent === "company") {
    meaning = "This is the company currently loaded in TallyPrime.";
  } else if (intent === "stock_profit") {
    const stock = stockProfitFacts(payload);
    meaning = stock.meaning;
    rows.push(...stock.rows);
    unavailable = stock.unavailable;
  } else if (intent === "profit") {
    const statement = asLines(payload);
    const figures = resolveProfitFigures(statement);
    if (figures.note) {
      meaning = figures.note;
    }
    if (!figures.net && !figures.gross) {
      unavailable =
        "Tally's Profit & Loss report did not include a net or gross profit figure.";
    } else {
      if (!figures.note) {
        meaning = "Profit figures come from the Tally Profit & Loss report, not from sales vouchers.";
      }
      if (figures.net) {
        rows.push({
          label: figures.net.amount < 0 ? "Net loss" : "Net profit",
          amount: formatInr(Math.abs(figures.net.amount)),
        });
      }
      if (figures.gross) {
        rows.push({
          label: figures.gross.amount < 0 ? "Gross loss" : "Gross profit",
          amount: formatInr(Math.abs(figures.gross.amount)),
        });
      }
    }
  } else if (intent === "sales" || intent === "purchases") {
    const summary = payload.summary;
    const label = intent === "sales" ? "Sales" : "Purchases";
    const voucherCount = summary?.count ?? payload.records?.length ?? 0;
    if (excludeGst) {
      const presented = summary
        ? presentExclusiveSales({ intent, summary, treatment: returnTreatment, voucherCount })
        : null;
      if (presented) {
        meaning = presented.meaning;
        rows.push(...presented.rows);
      } else {
        unavailable = `Tally did not return a ${accountName(intent)} amount on every voucher, so the total excluding GST is not available.`;
      }
    } else if (summary?.rowsWithAmount) {
      const voucherTotal = Math.abs(Number(summary.absoluteTotal || summary.signedTotal || 0));
      const noun = returnNoun(intent);
      if (returnTreatment === "net" && typeof summary.netVoucherTotal === "number") {
        meaning = `${label} after ${noun} is the voucher total including GST minus ${noun} posted to ${accountName(intent)}.`;
        rows.push({
          label: `${label} after ${noun}, including GST`,
          amount: formatInr(summary.netVoucherTotal),
          note: `${voucherCount} ${intent} vouchers. Last entry date: ${summary.lastEntryDate || summary.maxDate || "not returned"}.`,
        });
        rows.push({
          label: `Gross ${label.toLowerCase()} including GST, ${noun} not deducted`,
          amount: formatInr(voucherTotal),
        });
      } else {
        meaning =
          returnTreatment === "gross"
            ? `${label} including GST. ${noun[0].toUpperCase()}${noun.slice(1)} were not deducted.`
            : `${label} is the Tally voucher total and includes GST.`;
        rows.push({
          label: `${label} including GST`,
          amount: formatInr(voucherTotal),
          note: `${voucherCount} vouchers${summary.lastEntryDate ? `. Last entry date: ${summary.lastEntryDate}.` : ""}`,
        });
      }
    } else {
      unavailable = `Tally returned no ${intent} vouchers with amounts for this period.`;
    }
    if (byParty && !unavailable) {
      rows.push(...partyRows(payload, excludeGst));
      meaning += excludeGst
        ? " Party rows use the same Sales or Purchase Accounts total."
        : " Party rows are voucher totals and include GST.";
    }
  } else if (
    intent === "outstanding_receivables" ||
    intent === "outstanding_payables" ||
    intent === "cash" ||
    intent === "bank" ||
    intent === "ledger" ||
    intent === "balance_sheet" ||
    intent === "trial_balance" ||
    intent === "vouchers"
  ) {
    const source =
      intent === "balance_sheet" || intent === "trial_balance"
        ? payload.lines ?? []
        : (payload.records ?? []).map((row) => ({
            name: row.name || row.party,
            amount: row.amount ?? row.closingBalance,
          }));
    const shown = source.slice(0, 12);
    if (shown.length === 0) {
      unavailable = "Tally did not return any rows for this request.";
    } else {
      meaning = "Each amount is the figure Tally returned for that row.";
      for (const line of shown) {
        const amount = lineAmount(line);
        rows.push({
          label: line.name || "Unnamed",
          amount: amount == null ? null : formatInr(amount),
          note: amount == null ? "Tally did not return an amount for this row." : undefined,
        });
      }
    }
  }

  const allowedAmounts = rows
    .map((row) => row.amount)
    .filter((amount): amount is string => Boolean(amount));
  const mustQuote =
    unavailable || intent === "company"
      ? []
      : allowedAmounts.slice(0, intent === "sales" || intent === "purchases" || intent === "profit" ? 2 : 1);

  return {
    company,
    period,
    intent,
    requested: { excludeGst, byParty },
    meaning,
    rows,
    unavailable,
    mustQuote,
    allowedAmounts,
  };
}

export function mergeTallyAnswerFacts(parts: TallyAnswerFacts[]): TallyAnswerFacts {
  const first = parts[0];
  const available = parts.filter((part) => !part.unavailable);
  const rows = parts.flatMap((part) =>
    part.rows.map((row) => ({
      ...row,
      label: parts.length > 1 ? `${part.intent}: ${row.label}` : row.label,
    }))
  );

  return {
    company: first.company,
    period: first.period,
    intent: parts.map((part) => part.intent).join("+"),
    requested: first.requested,
    meaning: parts
      .map((part) =>
        part.unavailable ? `${part.intent}: ${part.unavailable}` : part.meaning
      )
      .join(" "),
    rows,
    unavailable:
      available.length === 0
        ? parts
            .map((part) => part.unavailable)
            .filter((note): note is string => Boolean(note))
            .join(" ")
        : null,
    mustQuote: parts.flatMap((part) => part.mustQuote),
    allowedAmounts: parts.flatMap((part) => part.allowedAmounts),
  };
}

export function salesReplyMatchesTreatment(
  reply: string,
  payloads: string[],
  treatment: ReturnTreatment,
  excludeTax: boolean
): boolean {
  if (!excludeTax) {
    return true;
  }
  let gross: number | null = null;
  let net: number | null = null;
  for (const payload of payloads) {
    try {
      const parsed = JSON.parse(payload) as TallyPayload;
      const summary = parsed.summary;
      if (summary?.amountBasis === "excluding_gst" && typeof summary.exclusiveTotal === "number") {
        gross = summary.exclusiveTotal;
        net = typeof summary.netExclusiveTotal === "number" ? summary.netExclusiveTotal : null;
      }
    } catch {
      continue;
    }
  }
  if (gross == null) {
    return true;
  }
  const grossText = formatInr(gross);
  const netText = net == null ? null : formatInr(net);
  if (treatment === "gross") {
    return reply.includes(grossText);
  }
  if (treatment === "net") {
    return netText != null && reply.includes(netText);
  }
  if (netText && netText !== grossText) {
    return reply.includes(grossText) && reply.includes(netText);
  }
  return reply.includes(grossText);
}

export function replyUsesOnlyFacts(reply: string, facts: TallyAnswerFacts): boolean {
  const text = reply.trim();
  if (!text) {
    return false;
  }
  if (facts.company && facts.company !== "currently loaded company" && !text.includes(facts.company)) {
    return false;
  }
  if (!facts.mustQuote.every((amount) => text.includes(amount))) {
    return false;
  }
  const mentioned = text.match(/₹\s?[\d,]+(?:\.\d+)?/g)?.map((amount) => amount.replace(/\s/g, "")) ?? [];
  const allowed = new Set(facts.allowedAmounts);
  if (facts.unavailable) {
    return mentioned.length === 0;
  }
  return mentioned.every((amount) => allowed.has(amount));
}
