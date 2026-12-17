import { describe, expect, it } from "vitest";
import {
  buildActiveCompanyPayload,
  companyContext,
} from "../../mcp-connector/lib/active-company.js";

const loaded = {
  ok: true,
  records: [
    { name: "HEALTHXMART CORP - (24-25)" },
    { name: "HEALTHXMART CORP - (25-26)" },
    { name: "HEALTHXMART CORP - (from 1-Apr-23)" },
  ],
};

describe("active Tally company", () => {
  it("uses the single company selected by Tally and reads the year from its dates", () => {
    const payload = buildActiveCompanyPayload(
      {
        ok: true,
        records: [
          {
            name: "HEALTHXMART CORP - (from 1-Apr-23)",
            startingFrom: "2023-04-01",
            booksFrom: "2023-04-01",
            endingAt: "2024-03-31",
            guid: "f690f89a-7afe-4a5b-bda3-903ffeb74a15",
          },
        ],
      },
      loaded
    );

    expect(payload.status).toBe("ACTIVE_COMPANY_IDENTIFIED");
    expect(payload.activeCompany).toBe("HEALTHXMART CORP - (from 1-Apr-23)");
    expect(payload.financialYear).toMatchObject({
      fromDate: "2023-04-01",
      toDate: "2024-03-31",
      label: "FY 2023-24",
    });
    expect(payload.activeCompany).not.toBe(loaded.records[0].name);
  });

  it("returns ACTIVE_COMPANY_UNKNOWN when Tally does not identify one company", () => {
    expect(buildActiveCompanyPayload({ ok: true, records: [] }, loaded).status).toBe(
      "ACTIVE_COMPANY_UNKNOWN"
    );
    expect(
      buildActiveCompanyPayload(
        {
          ok: true,
          records: [{ name: "A" }, { name: "B" }],
        },
        loaded
      ).status
    ).toBe("ACTIVE_COMPANY_UNKNOWN");
    expect(companyContext({ status: "ACTIVE_COMPANY_UNKNOWN" }, undefined).allowAccounting).toBe(
      false
    );
  });

  it("does not calculate for a company that is not loaded", () => {
    const active = buildActiveCompanyPayload(
      {
        ok: true,
        records: [
          {
            name: "HEALTHXMART CORP - (from 1-Apr-23)",
            startingFrom: "2023-04-01",
            endingAt: "2024-03-31",
          },
        ],
      },
      loaded
    );
    const context = companyContext(active, "HEALTHXMART CORP - (26-27)");
    expect(context.allowAccounting).toBe(false);
    expect(context.payload.status).toBe("COMPANY_NOT_LOADED");
  });
});
