---
name: tally-accounting-expert
description: Guides TallyPrime accounting questions about vouchers, GST, reports, inventory, outstanding balances, cash, analysis, and reconciliation. Use it to choose a method. Company figures still come from live Tally tools.
---

# TallyPrime Accounting Expert

Use this skill to decide which Tally tool answers the question. The skill explains accounting method. It does not contain this company's figures.

## Rules

- Keep the user's question and every condition they stated, including month, GST treatment, credit notes, stock, and party.
- Read a reference when the method is unclear. Suggestions are not a closed list. Any reference can be read, and several references can be combined.
- Call `query_tally` or `tally_report` for company figures. Use `tally_describe` when the resource is unclear.
- Quote rupee amounts only from tool JSON. Do not calculate a new total in the reply.
- For every important figure, state the company, the period, the Tally source, the method, and whether the figure is verified.
- If a tool fails or a split is missing, say that figure is unavailable. Do not treat a missing amount as zero.
- Do not replace the question with a nearby concept. Sales excluding GST, sales excluding credit notes, net sales, gross profit, net profit, cost of goods sold, stock valuation, and customer outstanding are different questions.
- Follow-up questions keep the company, period, and conditions already established.

## References

- [fundamentals.md](fundamentals.md) — double entry, ledgers, groups, year, and the active company
- [vouchers.md](vouchers.md) — sales, purchases, returns, and voucher status
- [gst.md](gst.md) — tax ledgers and exclusive versus inclusive amounts
- [reports.md](reports.md) — profit, balance sheet, trial balance, and comparisons
- [inventory.md](inventory.md) — stock, valuation, and stock sold
- [outstanding.md](outstanding.md) — receivables and payables
- [cashflow.md](cashflow.md) — cash, bank, receipts, and payments
- [analysis.md](analysis.md) — profitability, ratios, and comparisons
- [reconciliation.md](reconciliation.md) — gross, net, verification, and voucher contributions
- [examples.md](examples.md) — question shapes, not a closed list of questions
