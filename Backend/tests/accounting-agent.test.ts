import { describe, expect, it } from "vitest";
import { questionUsesDeterministicForecast } from "../src/infrastructure/tally/accounting-agent";
import {
  collectGroundedAmounts,
  payloadSuppressesInvoiceTotal,
  replyAmountsAreGrounded,
} from "../src/infrastructure/tally/ground-amounts";
import { getTallyFunctionTools } from "../src/infrastructure/tally/tools";

describe("accounting agent tool discovery", () => {
  it("exposes the existing Tally tools, including the catalog", () => {
    expect(getTallyFunctionTools().map((tool) => tool.name)).toEqual([
      "query_tally",
      "tally_report",
      "tally_describe",
    ]);
  });

  it("keeps a future profit question on the tested forecast path", () => {
    expect(questionUsesDeterministicForecast("predict next month profit")).toBe(true);
    expect(questionUsesDeterministicForecast("Why did my profit decrease?")).toBe(false);
    expect(questionUsesDeterministicForecast("How much did I earn this month?")).toBe(false);
    expect(
      questionUsesDeterministicForecast("what will it be", [
        { role: "user", content: "October profit" },
      ])
    ).toBe(true);
  });
});

describe("grounded Tally amounts", () => {
  const salesPayload = JSON.stringify({
    ok: true,
    currentCompany: "HEALTHXMART CORP - (26-27)",
    summary: {
      count: 114,
      absoluteTotal: 6514002,
      exclusiveTotal: 6039926.79,
      amountBasis: "excluding_gst",
      taxSplitComplete: true,
    },
  });

  it("allows the Sales Accounts total and rejects the invoice total when GST is excluded", () => {
    expect(payloadSuppressesInvoiceTotal(salesPayload, { excludeTax: true })).toBe(true);
    const allowed = collectGroundedAmounts(salesPayload, true);
    expect(allowed.has("₹60,39,926.79")).toBe(true);
    expect(allowed.has("₹65,14,002.00")).toBe(false);
    expect(
      replyAmountsAreGrounded(
        "October sales without GST were ₹60,39,926.79.",
        allowed
      )
    ).toBe(true);
    expect(
      replyAmountsAreGrounded(
        "October sales were ₹65,14,002.00.",
        allowed
      )
    ).toBe(false);
  });

  it("rejects a rupee amount that was not in the Tally payload", () => {
    const allowed = collectGroundedAmounts(
      JSON.stringify({ lines: [{ name: "Nett Profit", amount: 8000 }] })
    );
    expect(replyAmountsAreGrounded("Net profit was ₹8,000.00.", allowed)).toBe(true);
    expect(replyAmountsAreGrounded("Net profit was ₹8,000.00, up ₹500.00.", allowed)).toBe(
      false
    );
  });
});
