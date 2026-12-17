---
id: vouchers
title: Tally vouchers
description: Sales, purchase, receipt, payment, journal, contra, credit note, and debit note treatment, including cancelled and unverified vouchers.
topics: sales purchase voucher credit notes debit note receipt payment journal contra cancelled optional inventory allocation
---

# Tally vouchers

Use `query_tally` with the voucher resource that matches the question: sales, purchases, receipts, payments, journals, contra, credit_notes, or debit_notes.

A voucher has a date, number, type, party, and amount. When details are requested, Tally can also return ledger lines and inventory lines. The ledger line has a ledger name and an amount. The inventory line has the stock item, quantity, rate, amount, and the sales or purchase ledger it posts to. GST ledgers are separate lines.

Sales excluding GST is the Sales Accounts amount on sales vouchers. Purchases excluding GST is the Purchase Accounts amount. The voucher total includes GST, so do not quote it as the exclusive amount.

A credit note reduces sales only when it posts to Sales Accounts. A debit note reduces purchases only when it posts to Purchase Accounts. A return posted to another ledger is excluded from that adjustment. "Without credit notes" or "excluding credit notes" means deduct the notes posted to the sales or purchase account once. "Before credit notes" means do not deduct them.

Each credit or debit note allocation can show the customer or supplier ledger, the sales or purchase ledger, the GST ledgers, the basic amount, and the contribution. Status UNVERIFIED means the basic amount is not available. Cancelled, optional, and duplicate vouchers are not part of the adjustment.

Do not invent a ledger name when the allocation has none.
