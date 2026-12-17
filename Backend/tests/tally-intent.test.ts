import { describe, expect, it } from "vitest";
import {
  buildProfitForecastAnswer,
  completedMonths,
  forecastFromMonthlyProfits,
  forecastTarget,
} from "../src/infrastructure/tally/forecast";
import {
  detectAccountingIntent,
  detectAccountingIntents,
  asksToListReturnVouchers,
  creditNoteTreatment,
  understandQuestion,
  wantsAmountExclusiveOfTax,
  wantsPartyBreakdown,
  wantsProfitForecast,
} from "../src/infrastructure/tally/intent";
import {
  combineSalesAndReturns,
  isOpenVoucher,
  matchedAccountAmount,
  summarizeExcludingTax,
} from "../../mcp-connector/lib/tax-exclusive.js";
import {
  buildTallyAnswerFacts,
  computeProfitFromStatement,
  extractProfitFigures,
  formatDirectTallyReply,
  replyUsesOnlyFacts,
  salesReplyMatchesTreatment,
} from "../src/infrastructure/tally/format-report";
import {
  parseIndianFinancialYear,
  resolvePeriod,
  resolvePeriodInConversation,
} from "../src/infrastructure/tally/period";

const today = new Date(2026, 9, 28);

describe("accounting intent", () => {
  it("maps profit questions to profit, not sales or outstanding", () => {
    expect(detectAccountingIntent("Give me this month's profit October")).toBe(
      "profit"
    );
    expect(detectAccountingIntent("Give me October 2026 profit")).toBe("profit");
    expect(detectAccountingIntent("Give me net profit for FY 2026-27")).toBe(
      "profit"
    );
  });

  it("reuses the previous profit intent when the user only sends a year", () => {
    expect(
      detectAccountingIntent("2026", [
        { role: "user", content: "Give me this month's profit October" },
        { role: "assistant", content: "Which year?" },
      ])
    ).toBe("profit");
  });

  it("detects sales, purchases, outstanding, and company questions", () => {
    expect(detectAccountingIntent("What were our sales this month?")).toBe(
      "sales"
    );
    expect(detectAccountingIntent("Show last month's purchases.")).toBe(
      "purchases"
    );
    expect(
      detectAccountingIntent("Show customer outstanding balances.")
    ).toBe("outstanding_receivables");
    expect(detectAccountingIntent("What is our current company name?")).toBe(
      "company"
    );
  });

  it("answers every topic in one question and keeps a short follow-up on the same topic", () => {
    expect(detectAccountingIntents("October sales, purchases, and profit")).toEqual([
      "profit",
      "sales",
      "purchases",
    ]);
    expect(
      detectAccountingIntent("without gst", [
        { role: "user", content: "give me the sale report of oct" },
      ])
    ).toBe("sales");
    expect(
      detectAccountingIntent("what about september", [
        { role: "user", content: "October 2026 sales" },
      ])
    ).toBe("sales");
  });

  it("does not turn a new question into the previous sales total", () => {
    const context = [
      { role: "user" as const, content: "give me the sale report of oct without gst" },
    ];
    expect(detectAccountingIntent("what is the closing stock", context)).toBeNull();
    expect(detectAccountingIntent("show the receipt register", context)).toBeNull();
    const carried = understandQuestion("and proft", context);
    expect(carried.intents).toEqual(["sales", "profit"]);
    expect(carried.excludeTax).toBe(true);
    expect(
      resolvePeriodInConversation("purchases", "give me the sale report of oct without gst", today)
    ).toMatchObject({ fromDate: "2026-10-01", toDate: "2026-10-28" });
    expect(understandQuestion("net", context).excludeTax).toBe(true);
    expect(understandQuestion("with gst", context)).toMatchObject({
      intents: ["sales"],
      excludeTax: false,
    });
    expect(
      understandQuestion("October sales with gst and without gst").includeTax
    ).toBe(true);
    expect(resolvePeriod("what about september", today)?.fromDate).toBe("2026-09-01");
    expect(resolvePeriod("what about september", today)?.toDate).toBe("2026-09-30");
  });
});

describe("date resolution", () => {
  it("uses month-to-date for this month", () => {
    expect(resolvePeriod("Give me this month's profit.", today)).toEqual({
      fromDate: "2026-10-01",
      toDate: "2026-10-28",
      label: "1–28 October 2026",
    });
  });

  it("resolves October 2026 without asking the year", () => {
    const period = resolvePeriod("Give me October 2026 profit.", today);
    expect(period?.fromDate).toBe("2026-10-01");
    expect(period?.toDate).toBe("2026-10-28");
  });

  it("applies a year follow-up to the previous October profit question", () => {
    const period = resolvePeriod(
      "2026",
      today,
      "Give me this month's profit October"
    );
    expect(period?.fromDate).toBe("2026-10-01");
    expect(period?.toDate).toBe("2026-10-28");
  });

  it("resolves last month to the previous calendar month", () => {
    expect(resolvePeriod("Show last month's purchases.", today)).toMatchObject({
      fromDate: "2026-09-01",
      toDate: "2026-09-30",
    });
  });

  it("resolves Indian FY 2026-27 to 1 April 2026 through 31 March 2027", () => {
    expect(parseIndianFinancialYear("net profit for FY 2026–27")).toEqual({
      fromDate: "2026-04-01",
      toDate: "2027-03-31",
      financialYear: "26-27",
      label: "FY 2026-27",
    });
  });
});

describe("profit formatting", () => {
  it("extracts net and gross profit from Tally P&L lines", () => {
    const figures = extractProfitFigures([
      { name: "Gross Profit", amount: 12000 },
      { name: "Nett Profit", amount: 8000 },
    ]);
    expect(figures.net).toEqual({ label: "Nett Profit", amount: 8000 });
    expect(figures.gross).toEqual({ label: "Gross Profit", amount: 12000 });
  });

  it("computes net profit from Tally P&L statement lines when Nett Profit is omitted", () => {
    const computed = computeProfitFromStatement([
      { name: "Sales Accounts", amount: 100000, mainAmount: 100000 },
      { name: "Cost of Sales :", amount: 40000, mainAmount: 40000 },
      { name: "Opening Stock", subAmount: 5000 },
      { name: "Add: Purchase Accounts", subAmount: 45000 },
      { name: "Less: Closing Stock", subAmount: 10000 },
      { name: "Direct Expenses" },
      { name: "Indirect Incomes" },
      { name: "Indirect Expenses", amount: 15000, mainAmount: 15000 },
    ]);
    expect(computed?.gross?.amount).toBe(60000);
    expect(computed?.net?.amount).toBe(45000);
    expect(computed?.note).toMatch(/computed from the Profit & Loss lines/i);
    expect(computed?.note).toMatch(/treated as nil/i);
  });

  it("detects a request for sales excluding GST", () => {
    expect(
      wantsAmountExclusiveOfTax("give me the sale report of oct without gst")
    ).toBe(true);
    expect(
      wantsAmountExclusiveOfTax("give me the sale report of oct without tax")
    ).toBe(true);
    expect(wantsAmountExclusiveOfTax("oct-2026 sale report")).toBe(false);
  });

  it("subtracts GST ledger lines from the voucher total", () => {
    const summary = summarizeExcludingTax(
      [
        {
          amount: 1180,
          amountAbs: 1180,
          ledgerEntries: [
            { ledgerName: "Customer", amount: 1180 },
            { ledgerName: "Sales A/c", amount: -1000 },
            { ledgerName: "CGST", amount: -90 },
            { ledgerName: "CGST", amount: -90 },
            { ledgerName: "SGST", amount: -90 },
            { ledgerName: "SGST", amount: -90 },
          ],
        },
      ],
      new Set(["sales a/c"])
    );
    expect(summary.taxSplitComplete).toBe(true);
    expect(summary.exclusiveTotal).toBe(1000);
    expect(summary.taxTotal).toBeNull();
  });

  it("distinguishes gross sales from net sales after credit notes", () => {
    expect(understandQuestion("this month november sell without gst and credit notes")).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
    });
    expect(understandQuestion("without creditnote and gst")).toMatchObject({
      excludeTax: true,
      returnTreatment: "net",
    });
    expect(understandQuestion("tell me the november sale without gst")).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "unspecified",
    });
    expect(understandQuestion("net sales without gst")).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
    });
    expect(understandQuestion("sales after credit notes")).toMatchObject({
      intents: ["sales"],
      excludeTax: false,
      returnTreatment: "net",
    });
    expect(asksToListReturnVouchers("show the credit notes")).toBe(true);
    expect(asksToListReturnVouchers("sell without gst and credit notes")).toBe(false);
    expect(creditNoteTreatment("net")).toBeNull();

    const context = [
      { role: "user" as const, content: "November sales without gst and credit notes" },
    ];
    expect(understandQuestion("what about october", context)).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
    });
    expect(understandQuestion("tell me the november sale without gst", context)).toMatchObject({
      returnTreatment: "unspecified",
    });
  });

  it("keeps gross and net sales totals one credit-note deduction apart", () => {
    const names = new Set(["sales a/c"]);
    const creditNotes = [
      { ledgerEntries: [{ ledgerName: "Sales A/c", amount: -40 }] },
      { ledgerEntries: [{ ledgerName: "Sales A/c", amount: -60 }] },
      { ledgerEntries: [{ ledgerName: "Discount", amount: -15 }] },
    ];
    const creditTotal = creditNotes.reduce(
      (sum, record) => sum + (matchedAccountAmount(record, names) ?? 0),
      0
    );
    expect(creditTotal).toBe(100);
    expect(matchedAccountAmount(creditNotes[2], names)).toBeNull();
    const combined = combineSalesAndReturns(1000, creditTotal);
    expect(combined.exclusiveTotal).toBe(1000);
    expect(combined.netExclusiveTotal).toBe(900);
    expect(combineSalesAndReturns(combined.netExclusiveTotal, creditTotal).netExclusiveTotal).not.toBe(900);
    expect(combineSalesAndReturns(1000, 100, true).netExclusiveTotal).toBeNull();
    expect(
      summarizeExcludingTax(
        [{ amount: 500, ledgerEntries: [{ ledgerName: "Customer", amount: 500 }] }],
        names
      ).exclusiveTotal
    ).toBeNull();
    expect(isOpenVoucher({ isCancelled: true })).toBe(false);
    expect(
      summarizeExcludingTax(
        [
          { isCancelled: true, ledgerEntries: [{ ledgerName: "Sales A/c", amount: -500 }] },
          { ledgerEntries: [{ ledgerName: "Sales A/c", amount: -1000 }] },
        ],
        names
      ).exclusiveTotal
    ).toBe(1000);
  });

  it("states gross and net sales separately", () => {
    const payload = {
      ok: true,
      currentCompany: "HEALTHXMART CORP - (26-27)",
      fromDate: "2026-11-01",
      toDate: "2026-11-16",
      summary: {
        count: 10,
        rowsWithAmount: 10,
        absoluteTotal: 1100,
        amountBasis: "excluding_gst" as const,
        exclusiveTotal: 1000,
        creditNotesExcluded: 100,
        creditNoteVouchers: 2,
        creditNotesNotOnSales: 1,
        netExclusiveTotal: 900,
        taxSplitComplete: true,
        vouchersWithLedgers: 8,
        emptyVouchers: 1,
        cancelledVouchers: 1,
        lastEntryDate: "2026-11-14",
      },
    };
    const gross = formatDirectTallyReply({
      intent: "sales",
      periodLabel: "1–16 November 2026",
      payload,
      returnTreatment: "gross",
    });
    expect(gross).toMatch(/## Gross Sales Excluding GST/);
    expect(gross).toMatch(/\*\*₹1,000\.00\*\*/);
    expect(gross).toMatch(/not deducted/i);
    expect(gross).toMatch(/₹900\.00/);
    expect(gross).not.toMatch(/₹1,100/);
    expect(gross).not.toMatch(/Which figure do you want/i);

    const net = formatDirectTallyReply({
      intent: "sales",
      periodLabel: "1–16 November 2026",
      payload,
      returnTreatment: "net",
    });
    expect(net).toMatch(/## Net Sales Excluding GST/);
    expect(net.indexOf("₹900.00")).toBeLessThan(net.indexOf("₹1,000.00"));
    expect(net).toMatch(/\| Credit Notes \| ₹100\.00 \|/);

    const ambiguous = formatDirectTallyReply({
      intent: "sales",
      periodLabel: "1–16 November 2026",
      payload,
      returnTreatment: "unspecified",
    });
    expect(ambiguous).not.toMatch(/Which figure do you want/i);
    expect(ambiguous).toMatch(/## Net Sales Excluding GST/);
    expect(ambiguous.indexOf("**₹900.00**")).toBeLessThan(ambiguous.indexOf("₹1,000.00"));
    expect(ambiguous).toMatch(/\| Gross Sales Excluding GST \| ₹1,000\.00 \|/);
    expect(ambiguous).toMatch(/\| Credit Notes \| ₹100\.00 \|/);
    expect(ambiguous).toMatch(/Last entry date: 2026-11-14/);
    expect(ambiguous).toMatch(/Source: TallyPrime Sales Accounts ledger on these vouchers/);

    const inclusive = formatDirectTallyReply({
      intent: "sales",
      periodLabel: "1–16 November 2026",
      payload: {
        ok: true,
        currentCompany: "HEALTHXMART CORP - (26-27)",
        summary: {
          count: 10,
          rowsWithAmount: 10,
          absoluteTotal: 1100,
          netVoucherTotal: 980,
        },
      },
      returnTreatment: "net",
    });
    expect(inclusive).toMatch(/including GST: ₹980\.00/);
    expect(inclusive).toMatch(/₹1,100\.00/);

    const payloads = [JSON.stringify({ summary: payload.summary })];
    expect(salesReplyMatchesTreatment(gross, payloads, "gross", true)).toBe(true);
    expect(salesReplyMatchesTreatment("Net only ₹900.00", payloads, "gross", true)).toBe(false);
    expect(salesReplyMatchesTreatment("Only ₹900.00", payloads, "unspecified", true)).toBe(false);
    expect(salesReplyMatchesTreatment(ambiguous, payloads, "unspecified", true)).toBe(true);
  });

  it("removes credit-note Sales Accounts amounts from sales excluding GST", () => {
    const creditNotes = [
      { ledgerEntries: [{ ledgerName: "Sales A/c", amount: -2071.43 }] },
      { ledgerEntries: [{ ledgerName: "Sales A/c", amount: -8333.35 }] },
      { ledgerEntries: [{ ledgerName: "Sales A/c", amount: -1905 }] },
    ];
    const names = new Set(["sales a/c"]);
    const creditTotal = creditNotes.reduce(
      (sum, record) => sum + (matchedAccountAmount(record, names) ?? 0),
      0
    );
    expect(Math.round(creditTotal * 100) / 100).toBe(12309.78);
    expect(Math.round((6039926.79 - creditTotal) * 100) / 100).toBe(6027617.01);
  });

  it("ignores empty vouchers when calculating sales excluding GST", () => {
    const summary = summarizeExcludingTax(
      [
        {
          amount: 1180,
          amountAbs: 1180,
          ledgerEntries: [
            { ledgerName: "Sales A/c", amount: -1000 },
            { ledgerName: "CGST", amount: -90 },
            { ledgerName: "SGST", amount: -90 },
          ],
        },
        { amount: null, ledgerEntries: [] },
      ],
      new Set(["sales a/c"])
    );
    expect(summary.emptyVouchers).toBe(1);
    expect(summary.taxSplitComplete).toBe(true);
    expect(summary.exclusiveTotal).toBe(1000);
  });

  it("does not present the including-GST total as the excluding-GST figure", () => {
    const reply = formatDirectTallyReply({
      intent: "sales",
      periodLabel: "October 2026",
      payload: {
        ok: true,
        currentCompany: "HEALTHXMART CORP - (26-27)",
        summary: {
          count: 114,
          rowsWithAmount: 114,
          absoluteTotal: 6514002,
          amountBasis: "excluding_gst",
          exclusiveTotal: 5520339,
          taxTotal: 993663,
          taxSplitComplete: true,
        },
      },
    });
    expect(reply).toMatch(/## Sales Excluding GST/);
    expect(reply).toMatch(/\*\*₹55,20,339\.00\*\*/);
    expect(reply).not.toMatch(/65,14,002/);
  });

  it("recognizes a party breakdown and keeps narrated amounts inside the Tally facts", () => {
    expect(wantsPartyBreakdown("October sales by customer")).toBe(true);
    expect(wantsPartyBreakdown("October sales")).toBe(false);

    const facts = buildTallyAnswerFacts({
      intent: "sales",
      periodLabel: "October 2026",
      excludeGst: false,
      byParty: true,
      payload: {
        ok: true,
        currentCompany: "HEALTHXMART CORP - (26-27)",
        summary: {
          count: 2,
          rowsWithAmount: 2,
          absoluteTotal: 3000,
        },
        groups: [
          { key: "Apollo", count: 1, absoluteTotal: 2000 },
          { key: "Medplus", count: 1, absoluteTotal: 1000 },
        ],
      },
    });

    expect(facts.mustQuote).toContain("₹3,000.00");
    expect(facts.rows.map((row) => row.label)).toEqual([
      "Sales including GST",
      "Apollo",
      "Medplus",
    ]);
    expect(
      replyUsesOnlyFacts(
        "HEALTHXMART CORP - (26-27) sold ₹3,000.00 in October, including ₹2,000.00 from Apollo.",
        facts
      )
    ).toBe(true);
    expect(
      replyUsesOnlyFacts(
        "HEALTHXMART CORP - (26-27) sold ₹3,000.00, and a calculated extra of ₹50.00.",
        facts
      )
    ).toBe(false);
  });

  it("builds a future profit forecast from completed Tally months", () => {
    expect(wantsProfitForecast("Give me October 2026 profit")).toBe(false);
    expect(wantsProfitForecast("predict next month profit")).toBe(true);
    expect(wantsProfitForecast("what will the profit be next quarter")).toBe(true);

    const today = new Date(2026, 10, 12);
    expect(completedMonths(today, 3).map((month) => month.label)).toEqual([
      "August 2026",
      "September 2026",
      "October 2026",
    ]);
    expect(forecastTarget("predict next month profit", today)).toEqual({
      months: 1,
      label: "December 2026",
    });
    expect(forecastFromMonthlyProfits([100000, 200000, 300000], 1)).toBe(200000);

    const answer = buildProfitForecastAnswer({
      company: "HEALTHXMART CORP - (26-27)",
      months: [
        { label: "September 2026", amount: 100000 },
        { label: "October 2026", amount: 300000 },
      ],
      target: { months: 1, label: "December 2026" },
    });
    expect(answer.reply).toMatch(/Forecast for December 2026: Net profit ₹2,00,000\.00/);
    expect(answer.reply).toMatch(/not a Tally report/);
    expect(answer.facts?.mustQuote).toEqual([
      "₹1,00,000.00",
      "₹3,00,000.00",
      "₹2,00,000.00",
    ]);
    expect(
      buildProfitForecastAnswer({
        company: "HEALTHXMART CORP - (26-27)",
        months: [{ label: "October 2026", amount: 100000 }],
        target: { months: 1, label: "December 2026" },
      }).facts
    ).toBeNull();
  });

  it("does not invent profit when Tally omitted the line", () => {
    const reply = formatDirectTallyReply({
      intent: "profit",
      periodLabel: "1–28 October 2026",
      payload: {
        ok: true,
        currentCompany: "HEALTHXMART CORP - (26-27)",
        lines: [{ name: "Sales Accounts", amount: 50000 }],
      },
    });
    expect(reply).toMatch(/did not include a parseable net or gross profit line/i);
    expect(reply).not.toMatch(/₹50,000/);
  });
});
