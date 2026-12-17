import { describe, expect, it } from "vitest";
import { parseTallyResponse } from "../../mcp-connector/lib/parse.js";
import { buildStockProfitability } from "../../mcp-connector/lib/stock-profit.js";
import { deriveStatementProfit } from "../../mcp-connector/lib/statement-profit.js";
import { wantsStockItemProfit } from "../src/infrastructure/tally/intent";
import {
  computeProfitFromStatement,
  formatDirectTallyReply,
} from "../src/infrastructure/tally/format-report";

const salesXml = `
<ENVELOPE>
  <VOUCHER>
    <DATE>20260910</DATE>
    <VOUCHERNUMBER>S-1</VOUCHERNUMBER>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <MASTERID>1</MASTERID>
    <ISCANCELLED>No</ISCANCELLED>
    <ISOPTIONAL>No</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Sample Valve</STOCKITEMNAME>
      <RATE>1000.00/nos</RATE>
      <AMOUNT>1000.00</AMOUNT>
      <BILLEDQTY>1 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>1000.00</AMOUNT>
      </ACCOUNTINGALLOCATIONS.LIST>
      <BATCHALLOCATIONS.LIST>
        <GODOWNNAME>Main Location</GODOWNNAME>
        <AMOUNT>1000.00</AMOUNT>
      </BATCHALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>CGST Output</LEDGERNAME>
      <AMOUNT>-90.00</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
  </VOUCHER>
  <VOUCHER>
    <DATE>20260911</DATE>
    <VOUCHERNUMBER>S-1-COPY</VOUCHERNUMBER>
    <MASTERID>1</MASTERID>
    <ISCANCELLED>No</ISCANCELLED>
    <ISOPTIONAL>No</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Sample Valve</STOCKITEMNAME>
      <AMOUNT>1000.00</AMOUNT>
      <BILLEDQTY>1 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>1000.00</AMOUNT>
      </ACCOUNTINGALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
  <VOUCHER>
    <DATE>20260912</DATE>
    <VOUCHERNUMBER>S-CANCEL</VOUCHERNUMBER>
    <MASTERID>2</MASTERID>
    <ISCANCELLED>Yes</ISCANCELLED>
    <ISOPTIONAL>No</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Cancelled Item</STOCKITEMNAME>
      <AMOUNT>5000.00</AMOUNT>
      <BILLEDQTY>5 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>5000.00</AMOUNT>
      </ACCOUNTINGALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
  <VOUCHER>
    <DATE>20260913</DATE>
    <VOUCHERNUMBER>S-OPT</VOUCHERNUMBER>
    <MASTERID>3</MASTERID>
    <ISCANCELLED>No</ISCANCELLED>
    <ISOPTIONAL>Yes</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Optional Item</STOCKITEMNAME>
      <AMOUNT>50.00</AMOUNT>
      <BILLEDQTY>1 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>50.00</AMOUNT>
      </ACCOUNTINGALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
  <VOUCHER>
    <DATE>20260914</DATE>
    <VOUCHERNUMBER>S-GAP</VOUCHERNUMBER>
    <MASTERID>4</MASTERID>
    <ISCANCELLED>No</ISCANCELLED>
    <ISOPTIONAL>No</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Unpriced Item</STOCKITEMNAME>
      <BILLEDQTY>2 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
      </ACCOUNTINGALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
</ENVELOPE>`;

const creditXml = `
<ENVELOPE>
  <VOUCHER>
    <DATE>20260920</DATE>
    <VOUCHERNUMBER>CN-1</VOUCHERNUMBER>
    <MASTERID>8</MASTERID>
    <ISCANCELLED>No</ISCANCELLED>
    <ISOPTIONAL>No</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Sample Valve</STOCKITEMNAME>
      <AMOUNT>-100.00</AMOUNT>
      <BILLEDQTY>1 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-100.00</AMOUNT>
      </ACCOUNTINGALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
  <VOUCHER>
    <DATE>20260921</DATE>
    <VOUCHERNUMBER>CN-OTHER</VOUCHERNUMBER>
    <MASTERID>9</MASTERID>
    <ISCANCELLED>No</ISCANCELLED>
    <ISOPTIONAL>No</ISOPTIONAL>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Other Item</STOCKITEMNAME>
      <AMOUNT>-40.00</AMOUNT>
      <BILLEDQTY>1 nos</BILLEDQTY>
      <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>Discount Allowed</LEDGERNAME>
        <AMOUNT>-40.00</AMOUNT>
      </ACCOUNTINGALLOCATIONS.LIST>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
</ENVELOPE>`;

const movementXml = `
<ENVELOPE>
  <DSPACCNAME><DSPDISPNAME>Sample Group</DSPDISPNAME></DSPACCNAME>
  <STKANALINFO>
    <STKMIN><STKINQTY></STKINQTY><STKINVALUE>-9999.00</STKINVALUE></STKMIN>
    <STKMOUT><STKOUTQTY></STKOUTQTY><STKOUTVALUE>1000.00</STKOUTVALUE></STKMOUT>
  </STKANALINFO>
  <DSPACCNAME><DSPDISPNAME>Sample Valve</DSPDISPNAME></DSPACCNAME>
  <STKANALINFO>
    <STKMIN><STKINQTY>1 nos</STKINQTY><STKINCOST>400.00</STKINCOST><STKINVALUE>-400.00</STKINVALUE></STKMIN>
    <STKMOUT><STKOUTQTY>1 nos</STKOUTQTY><STKOUTPRICE>1000.00</STKOUTPRICE><STKOUTVALUE>1000.00</STKOUTVALUE></STKMOUT>
  </STKANALINFO>
</ENVELOPE>`;

const summaryXml = `
<ENVELOPE>
  <DSPACCNAME><DSPDISPNAME>Sample Group</DSPDISPNAME></DSPACCNAME>
  <DSPSTKINFO>
    <DSPSTKOP><DSPOPQTY></DSPOPQTY><DSPOPAMTA>-99999.00</DSPOPAMTA></DSPSTKOP>
    <DSPSTKCL><DSPCLQTY></DSPCLQTY><DSPCLAMTA>-99999.00</DSPCLAMTA></DSPSTKCL>
  </DSPSTKINFO>
  <DSPACCNAME><DSPDISPNAME>Sample Valve</DSPDISPNAME></DSPACCNAME>
  <DSPSTKINFO>
    <DSPSTKOP><DSPOPQTY>4 nos</DSPOPQTY><DSPOPRATE>250.00</DSPOPRATE><DSPOPAMTA>-800.00</DSPOPAMTA></DSPSTKOP>
    <DSPSTKCL><DSPCLQTY>4 nos</DSPCLQTY><DSPCLRATE>250.00</DSPCLRATE><DSPCLAMTA>-700.00</DSPCLAMTA></DSPSTKCL>
  </DSPSTKINFO>
</ENVELOPE>`;

const pnlLines = [
  { name: "Sales Accounts", amount: 900, mainAmount: 900 },
  { name: "Cost of Sales :", amount: -400, mainAmount: -400 },
  { name: "Opening Stock", subAmount: -1000 },
  { name: "Add: Purchase Accounts", subAmount: -500 },
  { name: "Less: Closing Stock", subAmount: -1100 },
  { name: "Direct Expenses" },
  { name: "Indirect Expenses", amount: -50, mainAmount: -50 },
];

describe("stock item profit", () => {
  it("keeps sales excluding GST and does not treat movement sales value as cost", () => {
    const sales = parseTallyResponse(salesXml);
    const notes = parseTallyResponse(creditXml);
    const valve = sales.records.find((record) => record.voucherNumber === "S-1");
    expect(valve?.inventoryEntries?.[0]).toMatchObject({
      stockItemName: "Sample Valve",
      salesLedgers: [{ ledgerName: "Sales A/c", amount: 1000 }],
      godowns: ["Main Location"],
    });

    const result = buildStockProfitability({
      salesRecords: sales.records,
      creditNoteRecords: notes.records,
      salesAccountNames: ["Sales A/c"],
      movementXml,
      summaryXml,
      pnlLines,
      stockJournalVouchers: 0,
    });

    const priced = result.items.find((item) => item.stockItemName === "Sample Valve");
    const unpriced = result.items.find((item) => item.stockItemName === "Unpriced Item");
    expect(result.items.some((item) => item.stockItemName === "Cancelled Item")).toBe(false);
    expect(result.items.some((item) => item.stockItemName === "Optional Item")).toBe(false);
    expect(result.items.some((item) => item.stockItemName === "Other Item")).toBe(false);
    expect(priced).toMatchObject({
      grossSalesExcludingGst: 1000,
      creditNotesExcludingGst: 100,
      netSalesExcludingGst: 900,
      quantitySold: 1,
      quantityReturned: 1,
      costOfGoodsSold: null,
      grossProfit: null,
      status: "PARTIAL",
    });
    expect(priced?.godowns).toEqual(["Main Location"]);
    expect(unpriced).toMatchObject({
      netSalesExcludingGst: null,
      status: "UNVERIFIED",
    });
    expect(result.reconciliation.outwardFollowsSales).toBe(true);
    expect(result.reconciliation.valuationReconciled).toBe(false);
    expect(result.reconciliation.pnlGrossProfit).toBe(500);
    expect(result.voucherCounts.cancelled).toBe(1);
    expect(result.voucherCounts.optional).toBe(1);
    expect(result.voucherCounts.duplicates).toBe(1);
    expect(result.voucherCounts.excludedLines).toBe(1);
    expect(result.statementProfit?.computedNetProfit).toBe(450);
  });

  it("calculates item cost when valuation reconciles and outward quantity matches sales", () => {
    const result = buildStockProfitability({
      salesRecords: [
        {
          masterId: "10",
          isCancelled: false,
          isOptional: false,
          inventoryEntries: [
            {
              stockItemName: "Sample Kit",
              billedQty: "2 nos",
              salesLedgers: [{ ledgerName: "Sales A/c", amount: 200 }],
            },
          ],
        },
      ],
      creditNoteRecords: [],
      salesAccountNames: ["Sales A/c"],
      summaryRows: [
        {
          name: "Sample Group",
          openingQty: null,
          openingValue: -999,
          closingQty: null,
          closingValue: -999,
          quantified: false,
        },
        {
          name: "Sample Kit",
          openingQty: "10 nos",
          openingValue: -100,
          closingQty: "8 nos",
          closingValue: -60,
          quantified: true,
        },
      ],
      movementRows: [
        {
          name: "Sample Kit",
          inQty: null,
          inValue: 0,
          outQty: "2 nos",
          outValue: 40,
          quantified: true,
        },
      ],
      pnlLines: [
        { name: "Sales Accounts", amount: 200 },
        { name: "Cost of Sales :", amount: -40 },
        { name: "Opening Stock", amount: -100 },
        { name: "Add: Purchase Accounts", amount: 0 },
        { name: "Less: Closing Stock", amount: -60 },
      ],
    });

    expect(result.items[0]).toMatchObject({
      stockItemName: "Sample Kit",
      netSalesExcludingGst: 200,
      costOfGoodsSold: 40,
      grossProfit: 160,
      grossProfitPercent: 80,
      status: "VERIFIED",
    });
    expect(result.reconciliation.salesReconciled).toBe(true);
    expect(result.reconciliation.costReconciled).toBe(true);
    expect(result.reconciliation.valuationReconciled).toBe(true);
    expect(result.reconciliation.fullyVerified).toBe(true);
    expect(result.reconciliation.profitDifference).toBe(0);
  });

  it("prices stock that was sold even when the company stock total does not match the Profit & Loss", () => {
    const result = buildStockProfitability({
      salesRecords: [
        {
          masterId: "21",
          isCancelled: false,
          isOptional: false,
          inventoryEntries: [
            {
              stockItemName: "Sold Item",
              billedQty: "2 nos",
              salesLedgers: [{ ledgerName: "Sales A/c", amount: 200 }],
            },
          ],
        },
      ],
      creditNoteRecords: [],
      salesAccountNames: ["Sales A/c"],
      summaryRows: [
        {
          name: "Sold Item",
          openingQty: "5 nos",
          openingValue: -50,
          closingQty: "3 nos",
          closingValue: -30,
          quantified: true,
        },
      ],
      movementRows: [
        {
          name: "Sold Item",
          inQty: null,
          inValue: null,
          outQty: "2 nos",
          outValue: 200,
          quantified: true,
        },
      ],
      pnlLines: [
        { name: "Sales Accounts", amount: 200 },
        { name: "Cost of Sales :", amount: -999 },
        { name: "Opening Stock", amount: -999 },
        { name: "Add: Purchase Accounts", amount: -999 },
        { name: "Less: Closing Stock", amount: -999 },
      ],
    });

    expect(result.items[0]).toMatchObject({
      costOfGoodsSold: 20,
      grossProfit: 180,
      status: "VERIFIED",
    });
    expect(result.totals.soldGrossProfit).toBe(180);
    expect(result.reconciliation.valuationReconciled).toBe(false);
    expect(result.reconciliation.fullyVerified).toBe(false);
  });

  it("rejects a negative stock value and leaves a missing valuation unavailable", () => {
    const negative = buildStockProfitability({
      salesRecords: [
        {
          masterId: "30",
          isCancelled: false,
          isOptional: false,
          inventoryEntries: [
            {
              stockItemName: "Negative Item",
              billedQty: "2 nos",
              salesLedgers: [{ ledgerName: "Sales A/c", amount: 80 }],
            },
          ],
        },
      ],
      creditNoteRecords: [],
      salesAccountNames: ["Sales A/c"],
      summaryRows: [
        {
          name: "Negative Item",
          openingQty: "1 nos",
          openingValue: -10,
          closingQty: "4 nos",
          closingValue: -40,
          quantified: true,
        },
      ],
      movementRows: [
        {
          name: "Negative Item",
          inQty: "5 nos",
          inValue: 5,
          outQty: "2 nos",
          outValue: 80,
          quantified: true,
        },
      ],
      pnlLines,
      stockJournalVouchers: 2,
    });
    expect(negative.items[0].costOfGoodsSold).toBeNull();
    expect(negative.items[0].grossProfit).toBeNull();
    expect(negative.items[0].reason).toMatch(/negative/i);
    expect(negative.voucherCounts.stockJournals).toBe(2);
    expect(negative.reconciliation.fullyVerified).toBe(false);

    const missing = buildStockProfitability({
      salesRecords: [
        {
          masterId: "31",
          isCancelled: false,
          isOptional: false,
          inventoryEntries: [
            {
              stockItemName: "Unvalued Item",
              billedQty: "1 nos",
              salesLedgers: [{ ledgerName: "Sales A/c", amount: 50 }],
            },
          ],
        },
      ],
      creditNoteRecords: [],
      salesAccountNames: ["Sales A/c"],
      pnlLines: [],
    });
    expect(missing.items[0]).toMatchObject({
      netSalesExcludingGst: 50,
      costOfGoodsSold: null,
      grossProfit: null,
    });
    expect(missing.totals.soldGrossProfit).toBeNull();
  });
});

describe("aggregate gross profit", () => {
  it("uses absolute cost when Tally exports debits as negative", () => {
    const derived = deriveStatementProfit(pnlLines);
    expect(derived?.computedGrossProfit).toBe(500);
    expect(derived?.computedNetProfit).toBe(450);
    expect(computeProfitFromStatement(pnlLines)?.gross?.amount).toBe(500);
  });

  it("shows computed gross profit when the gross profit row is missing", () => {
    const reply = formatDirectTallyReply({
      intent: "profit",
      periodLabel: "September 2026",
      payload: {
        ok: true,
        currentCompany: "Sample Co",
        lines: [
          { name: "Sales Accounts", amount: 1000, mainAmount: 1000 },
          { name: "Cost of Sales :", amount: -400, mainAmount: -400 },
          { name: "Nett Profit", amount: 500 },
        ],
      },
    });
    expect(reply).toContain("Gross profit: ₹600.00");
    expect(reply).toContain("Net profit: ₹500.00");
    expect(reply).toContain("Credit notes posted to Sales Accounts are already inside this amount.");
    expect(reply).toContain("cost of sales was ₹400.00");
  });

  it("recognises a stock-wise profit question", () => {
    expect(wantsStockItemProfit("Give me the stock profit of September. The result should be stock-wise.")).toBe(true);
    expect(wantsStockItemProfit("only share the gross profit of those stocks which we sale only in october")).toBe(true);
    expect(wantsStockItemProfit("Show gross profit")).toBe(false);
    expect(wantsStockItemProfit("Which products are low in stock?")).toBe(false);
    expect(wantsStockItemProfit("Which products were sold in September?")).toBe(true);
    expect(wantsStockItemProfit("Show the top 10 profitable stock items this financial year")).toBe(true);
    expect(
      wantsStockItemProfit("Now show September", [
        { role: "user", content: "Show stock-wise profit for October" },
      ])
    ).toBe(true);
    expect(
      wantsStockItemProfit("Show only the top 10", [
        { role: "user", content: "Show stock-wise profit for October" },
        { role: "assistant", content: "Here is the stock table." },
        { role: "user", content: "Now show September" },
      ])
    ).toBe(true);
  });
});
