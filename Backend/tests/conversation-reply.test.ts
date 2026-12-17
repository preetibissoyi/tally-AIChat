import { describe, expect, it } from "vitest";
import { composeChangeReply, comparableExpenseMoves, composeRecordReply } from "../src/infrastructure/tally/compose-reply";
import { understandQuestion, wantsPartyBreakdown, wantsStockItemProfit } from "../src/infrastructure/tally/intent";
import { previousCalendarMonth, resolvePeriod } from "../src/infrastructure/tally/period";
import { answerDepth, asksForChange, memoryKey } from "../src/infrastructure/tally/reply-style";
import { clearReportMemory, recallReport, rememberReport } from "../src/infrastructure/tally/report-memory";

describe("conversational replies", () => {
  it("keeps a short list brief and a report in a table", () => {
    const rows = [
      { name: "Apollo", amount: 2000 },
      { name: "Medplus", amount: 1000 },
      { name: "Blank", amount: null },
    ];
    const brief = composeRecordReply({
      subject: "Outstanding receivables",
      company: "Sample Co",
      period: "October 2026",
      rows,
      depth: "brief",
      empty: "none",
    });
    expect(brief).toContain("**Apollo**");
    expect(brief).toContain("₹2,000.00");
    expect(brief).toContain("not treated as zero");
    expect(brief).not.toContain("| Name |");

    const report = composeRecordReply({
      subject: "Trial balance",
      company: "Sample Co",
      period: "October 2026",
      rows,
      depth: "report",
      empty: "none",
    });
    expect(report).toContain("| Name | Amount |");
    expect(report).toContain("Apollo");
  });

  it("compares only figures Tally returned and does not invent a cause", () => {
    const missing = composeChangeReply({
      subject: "Sales",
      company: "Sample Co",
      earlierLabel: "September 2026",
      laterLabel: "October 2026",
      earlierAmount: 1000,
      laterAmount: null,
    });
    expect(missing).toContain("did not return a comparable figure");
    expect(missing).toContain("No reason was invented");
    expect(missing).not.toContain("₹1,000.00 then");

    const compared = composeChangeReply({
      subject: "Sales",
      company: "Sample Co",
      earlierLabel: "September 2026",
      laterLabel: "October 2026",
      earlierAmount: 1000,
      laterAmount: 700,
    });
    expect(compared).toContain("was lower");
    expect(compared).toContain("₹1,000.00");
    expect(compared).toContain("₹700.00");
    expect(compared).toContain("do not identify a customer");
  });

  it("names an expense movement only when both periods returned that line", () => {
    const detail = comparableExpenseMoves(
      [
        { name: "Indirect Expenses", amount: 100 },
        { name: "Rent", amount: 40 },
      ],
      [
        { name: "Indirect Expenses", amount: 180 },
        { name: "Rent" },
      ]
    );
    expect(detail).toContain("Indirect Expenses");
    expect(detail).toContain("₹100.00");
    expect(detail).toContain("₹180.00");
    expect(detail).not.toContain("Rent");
  });

  it("reuses a stored report for the same period and chooses answer depth from the question", () => {
    clearReportMemory("conversation:one");
    rememberReport("conversation:one", {
      intent: "sales",
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
      periodLabel: "October 2026",
      payload: { ok: true, summary: { absoluteTotal: 500 } },
    });
    expect(recallReport("conversation:one", "sales", "2026-10-01", "2026-10-31")?.payload.summary?.absoluteTotal).toBe(500);
    expect(recallReport("conversation:one", "sales", "2026-09-01", "2026-09-30")).toBeNull();
    expect(memoryKey("conversation-id", [])).toBe("conversation:conversation-id");
    expect(answerDepth("What were my total October sales?")).toBe("brief");
    expect(answerDepth("Give me a detailed balance sheet", "balance_sheet")).toBe("report");
    expect(answerDepth("Why did sales decrease?")).toBe("analysis");
    expect(asksForChange("Why is my gross profit low?")).toBe(false);
    expect(asksForChange("Why did sales decrease?")).toBe(true);
    expect(previousCalendarMonth({ fromDate: "2026-10-01", toDate: "2026-10-31", label: "October 2026" })).toMatchObject({
      fromDate: "2026-09-01",
      toDate: "2026-09-30",
    });
    expect(wantsPartyBreakdown("Which customers contribute the most revenue?")).toBe(true);
    expect(understandQuestion("Which expenses increased?").intents).toContain("profit");
  });

  it("keeps period, ledger, company, and calculation choices across related follow-ups", () => {
    const today = new Date(2026, 11, 2);
    const context = [
      {
        role: "user" as const,
        content: "September 2026 sales without GST and credit notes for company \"Healthxmart\" on the Rent ledger",
      },
      { role: "assistant" as const, content: "Net sales excluding GST were returned." },
      { role: "user" as const, content: "by customer" },
    ];

    const october = understandQuestion("what about October", context);
    expect(october).toMatchObject({
      continuesTopic: true,
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
      byParty: true,
      ledger: "Rent",
      namedCompany: "Healthxmart",
    });
    expect(resolvePeriod(october.text, today)?.fromDate).toBe("2026-10-01");
    expect(resolvePeriod(october.periodSource, today)?.fromDate).toBe("2026-09-01");

    const sameLedger = understandQuestion("same ledger", context);
    expect(sameLedger.continuesTopic).toBe(true);
    expect(sameLedger.ledger).toBe("Rent");
    expect(sameLedger.excludeTax).toBe(true);
  });

  it("drops the earlier period and calculation choices when the subject changes", () => {
    const context = [
      { role: "user" as const, content: "September 2026 sales without GST and credit notes" },
      { role: "assistant" as const, content: "Net sales excluding GST were returned." },
      { role: "user" as const, content: "by customer" },
    ];
    const balanceSheet = understandQuestion("show the balance sheet", context);
    expect(balanceSheet).toMatchObject({
      continuesTopic: false,
      intents: ["balance_sheet"],
      excludeTax: false,
      returnTreatment: "unspecified",
      byParty: false,
      periodSource: "",
      ledger: null,
    });

    expect(understandQuestion("switch to cash", context)).toMatchObject({
      continuesTopic: false,
      intents: ["cash"],
      excludeTax: false,
    });
    expect(
      wantsStockItemProfit("what about September", [
        { role: "user", content: "Show stock-wise profit for October" },
        { role: "user", content: "October sales without GST" },
      ])
    ).toBe(false);
  });
});
