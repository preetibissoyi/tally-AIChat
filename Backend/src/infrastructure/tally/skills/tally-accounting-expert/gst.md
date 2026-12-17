---
id: gst
title: GST
description: CGST, SGST, and IGST on vouchers, and the difference between inclusive and exclusive amounts.
topics: gst tax cgst sgst igst exclusive inclusive output input duties
---

# GST

GST ledgers usually sit under Duties & Taxes. Output tax on a sale is commonly CGST, SGST, or IGST. Input tax on a purchase uses the tax ledgers Tally returns. The names and amounts must come from the voucher lines Tally returned.

Pass `excludeTax` when the user wants sales or purchases without GST. Quote `summary.exclusiveTotal` for the gross account total before credit or debit notes. Quote `summary.netExclusiveTotal` when the user wants the figure without credit notes or debit notes, or after those notes. Quote `summary.exclusiveTotal` when the user wants the figure before those notes.

Do not subtract GST from the voucher total. If `gstLedgers` is empty, the GST split was not returned. A repeated GST line is marked and is not a second tax charge.

If the user says without GST but does not say whether credit notes should be deducted, lead with net sales or purchases excluding GST. Show gross sales or purchases and the credit notes or debit notes as the breakdown. Do not ask which figure they want when both amounts are present. A question that asks for both with GST and without GST needs both figures, not one of them.
