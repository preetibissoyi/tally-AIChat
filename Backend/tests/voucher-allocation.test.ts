import { describe, expect, it } from "vitest";
import { parseTallyResponse } from "../../mcp-connector/lib/parse.js";
import { allocateReturnVouchers } from "../../mcp-connector/lib/voucher-allocation.js";

const creditNoteXml = `
<ENVELOPE>
  <COLLECTION>
    <VOUCHER>
      <DATE>20260905</DATE>
      <VOUCHERNUMBER>CN-1</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <PARTYLEDGERNAME>Sample Customer</PARTYLEDGERNAME>
      <AMOUNT>118.00</AMOUNT>
      <MASTERID>10</MASTERID>
      <ALTERID>11</ALTERID>
      <ISCANCELLED>No</ISCANCELLED>
      <ISOPTIONAL>No</ISOPTIONAL>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sample Customer</LEDGERNAME>
        <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
        <AMOUNT>118.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-100.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>CGST Output</LEDGERNAME>
        <AMOUNT>-9.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>SGST Output</LEDGERNAME>
        <AMOUNT>-9.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>CGST Output</LEDGERNAME>
        <AMOUNT>-9.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>SGST Output</LEDGERNAME>
        <AMOUNT>-9.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <INVENTORYENTRIES.LIST>
        <STOCKITEMNAME>Sample Item</STOCKITEMNAME>
        <AMOUNT>-100.00</AMOUNT>
        <BILLEDQTY>1 nos</BILLEDQTY>
        <RATE>100.00/nos</RATE>
      </INVENTORYENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260906</DATE>
      <VOUCHERNUMBER>CN-2</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <PARTYLEDGERNAME>Second Customer</PARTYLEDGERNAME>
      <AMOUNT>59.00</AMOUNT>
      <MASTERID>12</MASTERID>
      <ALTERID>12</ALTERID>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Second Customer</LEDGERNAME>
        <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
        <AMOUNT>59.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-20.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-20.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>IGST Output</LEDGERNAME>
        <AMOUNT>-19.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260907</DATE>
      <VOUCHERNUMBER>CN-3</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <PARTYLEDGERNAME>Other Customer</PARTYLEDGERNAME>
      <AMOUNT>25.00</AMOUNT>
      <MASTERID>13</MASTERID>
      <ALTERID>13</ALTERID>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Other Customer</LEDGERNAME>
        <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
        <AMOUNT>25.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Discount Allowed</LEDGERNAME>
        <AMOUNT>-25.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260908</DATE>
      <VOUCHERNUMBER>CN-4</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <AMOUNT>40.00</AMOUNT>
      <MASTERID>14</MASTERID>
      <ALTERID>14</ALTERID>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260909</DATE>
      <VOUCHERNUMBER>CN-5</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <AMOUNT>10.00</AMOUNT>
      <MASTERID>15</MASTERID>
      <ALTERID>15</ALTERID>
      <ISCANCELLED>Yes</ISCANCELLED>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-10.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260905</DATE>
      <VOUCHERNUMBER>CN-1</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <PARTYLEDGERNAME>Sample Customer</PARTYLEDGERNAME>
      <AMOUNT>118.00</AMOUNT>
      <MASTERID>16</MASTERID>
      <ALTERID>16</ALTERID>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-100.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260910</DATE>
      <VOUCHERNUMBER>CN-6</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <AMOUNT>5.00</AMOUNT>
      <MASTERID>17</MASTERID>
      <ALTERID>17</ALTERID>
      <ISOPTIONAL>Yes</ISOPTIONAL>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales A/c</LEDGERNAME>
        <AMOUNT>-5.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <DATE>20260911</DATE>
      <VOUCHERNUMBER>CN-7</VOUCHERNUMBER>
      <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
      <AMOUNT>15.00</AMOUNT>
      <MASTERID>18</MASTERID>
      <ALTERID>18</ALTERID>
      <ALLLEDGERENTRIES.LIST>
        <AMOUNT>-15.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
  </COLLECTION>
</ENVELOPE>
`;

describe("credit note voucher allocations", () => {
  it("parses ledger and inventory lines and reconciles each voucher to the aggregate", () => {
    const parsed = parseTallyResponse(creditNoteXml);
    expect(parsed.ok).toBe(true);
    const records = parsed.records.filter((record: { voucherNumber?: string }) => record.voucherNumber);
    expect(records).toHaveLength(8);
    expect(records[0].ledgerEntries?.map((line: { ledgerName?: string }) => line.ledgerName)).toEqual([
      "Sample Customer",
      "Sales A/c",
      "CGST Output",
      "SGST Output",
      "CGST Output",
      "SGST Output",
    ]);
    expect(records[0].inventoryEntries).toEqual([
      expect.objectContaining({ stockItemName: "Sample Item", amount: -100, billedQty: "1 nos" }),
    ]);

    const { vouchers, reconciliation } = allocateReturnVouchers(
      records,
      new Set(["sales a/c"]),
      new Set(["cgst output", "sgst output", "igst output"])
    );

    const first = vouchers.find((voucher) => voucher.voucherNumber === "CN-1" && voucher.status === "QUALIFIED");
    expect(first).toMatchObject({
      status: "QUALIFIED",
      customerLedger: "Sample Customer",
      basicAmount: 100,
      contribution: 100,
      gstAmount: 18,
      altered: true,
    });
    expect(first?.salesLedgers).toEqual([{ ledgerName: "Sales A/c", amount: -100 }]);
    expect(first?.gstLedgers).toEqual([
      { ledgerName: "CGST Output", amount: -9 },
      { ledgerName: "SGST Output", amount: -9 },
      { ledgerName: "CGST Output", amount: -9, repeated: true },
      { ledgerName: "SGST Output", amount: -9, repeated: true },
    ]);
    expect(first?.inventory[0].stockItemName).toBe("Sample Item");

    const repeated = vouchers.find((voucher) => voucher.voucherNumber === "CN-2");
    expect(repeated).toMatchObject({
      status: "QUALIFIED",
      basicAmount: 40,
      contribution: 40,
      repeatedAccountLines: 1,
      altered: false,
      gstAmount: 19,
    });

    expect(vouchers.find((voucher) => voucher.voucherNumber === "CN-3")).toMatchObject({
      status: "EXCLUDED",
      contribution: null,
      basicAmount: null,
    });
    expect(vouchers.find((voucher) => voucher.voucherNumber === "CN-4")).toMatchObject({
      status: "UNVERIFIED",
      contribution: null,
    });
    expect(vouchers.find((voucher) => voucher.voucherNumber === "CN-5")?.status).toBe("CANCELLED");
    expect(vouchers.find((voucher) => voucher.voucherNumber === "CN-6")?.status).toBe("OPTIONAL");
    expect(vouchers.filter((voucher) => voucher.voucherNumber === "CN-1" && voucher.status === "DUPLICATE")).toHaveLength(1);
    expect(vouchers.find((voucher) => voucher.voucherNumber === "CN-7")).toMatchObject({
      status: "UNVERIFIED",
      contribution: null,
    });
    expect(vouchers.find((voucher) => voucher.voucherNumber === "CN-7")?.salesLedgers).toEqual([]);

    const listed = vouchers.reduce((sum, voucher) => sum + (voucher.contribution || 0), 0);
    expect(listed).toBe(140);
    expect(reconciliation.qualifiedBasicTotal).toBe(140);
    expect(reconciliation.sumOfContributions).toBe(140);
    expect(reconciliation.qualifiedCount).toBe(2);
    expect(reconciliation.excludedCount).toBe(1);
    expect(reconciliation.unverifiedCount).toBe(2);
    expect(reconciliation.cancelledCount).toBe(1);
    expect(reconciliation.optionalCount).toBe(1);
    expect(reconciliation.duplicateCount).toBe(1);
    expect(reconciliation.alteredCount).toBe(1);
    expect(reconciliation.reconciles).toBe(true);
    expect(reconciliation.complete).toBe(false);
  });
});
