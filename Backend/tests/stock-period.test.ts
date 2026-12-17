import { describe, expect, it } from "vitest";
import { formatDirectTallyReply } from "../src/infrastructure/tally/format-report";
import {
  clarifyAmbiguousPeriod,
  resolvePeriod,
  resolvePeriodComparison,
} from "../src/infrastructure/tally/period";
import { resolveStockProfitRequest } from "../src/infrastructure/tally/stock-request";

const october = new Date(2026, 9, 28);
const november = new Date(2026, 10, 19);

describe("stock profit periods", () => {
  it("resolves named months, a previous financial year, and a custom range", () => {
    expect(resolvePeriod("stock-wise profit for September", october)).toMatchObject({
      fromDate: "2026-09-01",
      toDate: "2026-09-30",
    });
    expect(resolvePeriod("item-wise gross profit for November 2026", november)).toMatchObject({
      fromDate: "2026-11-01",
      toDate: "2026-11-19",
    });
    expect(resolvePeriod("stock sales for the previous month", october)).toMatchObject({
      fromDate: "2026-09-01",
      toDate: "2026-09-30",
    });
    expect(resolvePeriod("item-wise gross profit for March 2026", october)).toMatchObject({
      fromDate: "2026-03-01",
      toDate: "2026-03-31",
    });
    expect(resolvePeriod("stock-wise profit from 1 July to 30 September 2026", october)).toMatchObject({
      fromDate: "2026-07-01",
      toDate: "2026-09-30",
    });
    expect(resolvePeriod("top 10 profitable stock items this financial year", october)).toMatchObject({
      fromDate: "2026-04-01",
      toDate: "2026-10-28",
    });
  });

  it("asks when a bare month has not started and compares two past months", () => {
    expect(clarifyAmbiguousPeriod("item-wise gross profit for November", october)).toMatch(/November/);
    expect(clarifyAmbiguousPeriod("item-wise gross profit for November 2026", october)).toBeNull();
    expect(resolvePeriodComparison("Compare stock-wise profit between August and September", october)).toEqual([
      expect.objectContaining({ fromDate: "2026-08-01", toDate: "2026-08-31" }),
      expect.objectContaining({ fromDate: "2026-09-01", toDate: "2026-09-30" }),
    ]);
  });

  it("keeps the period and view across follow-up questions", () => {
    const first = resolveStockProfitRequest("Show stock-wise profit for October", [], october);
    expect(first).toMatchObject({
      action: "report",
      periods: [expect.objectContaining({ fromDate: "2026-10-01", toDate: "2026-10-28" })],
    });

    const september = resolveStockProfitRequest(
      "Now show September",
      [{ role: "user", content: "Show stock-wise profit for October" }],
      october
    );
    expect(september).toMatchObject({
      action: "report",
      periods: [expect.objectContaining({ fromDate: "2026-09-01", toDate: "2026-09-30" })],
      view: { limit: null, showQuantity: true },
    });

    const top = resolveStockProfitRequest(
      "Show only the top 10",
      [
        { role: "user", content: "Show stock-wise profit for October" },
        { role: "user", content: "Now show September" },
      ],
      october
    );
    expect(top).toMatchObject({
      action: "report",
      periods: [expect.objectContaining({ fromDate: "2026-09-01", toDate: "2026-09-30" })],
      view: { limit: 10, showQuantity: true },
    });

    const quantity = resolveStockProfitRequest(
      "Include sales quantity",
      [
        { role: "user", content: "Show stock-wise profit for October" },
        { role: "user", content: "Now show September" },
        { role: "user", content: "Show only the top 10" },
      ],
      october
    );
    expect(quantity).toMatchObject({
      action: "report",
      periods: [expect.objectContaining({ fromDate: "2026-09-01" })],
      view: { limit: 10, showQuantity: true },
    });
  });
});

describe("stock profit report", () => {
  it("renders a table and withholds full verification when cost does not reconcile", () => {
    const reply = formatDirectTallyReply({
      intent: "stock_profit",
      periodLabel: "1 July 2026 to 30 September 2026",
      stockView: { limit: 1, lossesOnly: false, showQuantity: true, detail: true },
      payload: {
        ok: true,
        currentCompany: "Sample Co",
        fromDate: "2026-07-01",
        toDate: "2026-09-30",
        items: [
          {
            stockItemName: "Sample Kit",
            quantitySold: 2,
            unit: "nos",
            netSalesExcludingGst: 200,
            costOfGoodsSold: 40,
            grossProfit: 160,
            grossProfitPercent: 80,
            status: "VERIFIED",
            reason: "Cost is opening stock plus purchases minus closing stock.",
          },
          {
            stockItemName: "Unvalued Item",
            quantitySold: 1,
            netSalesExcludingGst: 50,
            costOfGoodsSold: null,
            grossProfit: null,
            grossProfitPercent: null,
            status: "PARTIAL",
            reason: "Tally did not return a purchase or stock value.",
          },
        ],
        totals: {
          itemCount: 2,
          soldGrossProfit: 160,
          soldSales: 200,
          soldCost: 40,
          salesWithoutCost: 50,
          itemsWithoutCost: 1,
          netSalesExcludingGst: null,
        },
        reconciliation: {
          pnlGrossProfit: 500,
          salesReconciled: false,
          salesDifference: 12,
          costReconciled: false,
          profitDifference: -340,
          fullyVerified: false,
        },
        voucherCounts: { sales: 2, creditNotes: 1, stockJournals: 1 },
      },
    });

    expect(reply).toContain("Verified item gross profit");
    expect(reply).toContain("**₹160.00**");
    expect(reply).toContain("Sample Co");
    expect(reply).toContain("FY 2026-27");
    expect(reply).toContain("| Stock item | Quantity sold | Net sales | Cost | Gross profit | Margin |");
    expect(reply).toContain("Sample Kit");
    expect(reply).not.toContain("| Unvalued Item |");
    expect(reply).toContain("Cost was unavailable for 1 sold item");
    expect(reply).toContain("not fully verified");
    expect(reply).toContain("**₹500.00**");
    expect(reply).toContain("**₹-340.00**");
    expect(reply).not.toContain("Gross profit = net sales");
  });

  it("answers a follow-up from the same period and can compare the previous one", () => {
    const context = [
      { role: "user" as const, content: "Show stock-wise profit for October" },
    ];
    const highest = resolveStockProfitRequest(
      "Which product generated the highest profit?",
      context,
      october
    );
    expect(highest).toMatchObject({
      action: "report",
      comparison: false,
      periods: [expect.objectContaining({ fromDate: "2026-10-01" })],
      view: { focus: "highlight", limit: 1 },
    });

    const losses = resolveStockProfitRequest("Show only loss-making products", context, october);
    expect(losses).toMatchObject({
      action: "report",
      view: { lossesOnly: true },
      periods: [expect.objectContaining({ fromDate: "2026-10-01" })],
    });

    const compared = resolveStockProfitRequest("Now compare September", context, october);
    expect(compared).toMatchObject({
      action: "report",
      comparison: true,
      periods: [
        expect.objectContaining({ fromDate: "2026-10-01" }),
        expect.objectContaining({ fromDate: "2026-09-01" }),
      ],
    });
  });
});
