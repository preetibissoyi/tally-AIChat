import { describe, expect, it } from "vitest";
import { parseTallyResponse } from "../../mcp-connector/lib/parse.js";
import { extractProfitFigures } from "../src/infrastructure/tally/format-report";

const samplePlXml = `
<ENVELOPE>
  <SVCURRENTCOMPANY>HEALTHXMART CORP - (26-27)</SVCURRENTCOMPANY>
  <DSPACCNAME>
    <DSPDISPNAME>Sales Accounts</DSPDISPNAME>
  </DSPACCNAME>
  <DSPACCINFO>
    <DSPPLAMT>
      <DSPPLAMTA>50000.00</DSPPLAMTA>
    </DSPPLAMT>
  </DSPACCINFO>
  <DSPACCNAME>
    <DSPDISPNAME>Gross Profit</DSPDISPNAME>
  </DSPACCNAME>
  <DSPACCINFO>
    <DSPPLAMT>
      <DSPPLAMTA>12000.00</DSPPLAMTA>
    </DSPPLAMT>
  </DSPACCINFO>
  <DSPACCNAME>
    <DSPDISPNAME>Nett Profit</DSPDISPNAME>
  </DSPACCNAME>
  <DSPACCINFO>
    <DSPPLAMT>
      <DSPPLAMTA>8000.00</DSPPLAMTA>
    </DSPPLAMT>
  </DSPACCINFO>
</ENVELOPE>
`;

describe("Tally P&L XML parsing", () => {
  it("pairs DSPDISPNAME rows with DSPPLAMTA amounts and keeps the company name", () => {
    const parsed = parseTallyResponse(samplePlXml);
    expect(parsed.ok).toBe(true);
    expect(parsed.currentCompany).toBe("HEALTHXMART CORP - (26-27)");
    const figures = extractProfitFigures(parsed.reportLines);
    expect(figures.gross).toEqual({ label: "Gross Profit", amount: 12000 });
    expect(figures.net).toEqual({ label: "Nett Profit", amount: 8000 });
  });
});
