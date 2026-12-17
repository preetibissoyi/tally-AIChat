---
id: cashflow
title: Cash and bank movement
description: Cash, bank, receipts, payments, and contra movement. This is not profit.
topics: cash bank flow receipt payment contra liquidity
---

# Cash and bank movement

Cash flow in this connector means cash and bank movement from Tally: cash ledgers, bank ledgers, receipts, payments, and contra vouchers. It is not net profit and it is not sales.

Use `query_tally` with resource `cash` or `bank` for balances. Use `receipts`, `payments`, or `contra` for vouchers in a period. A receipt is money received. A payment is money paid. A contra moves money between cash and bank.

If the user asks for a formal cash-flow statement and Tally does not return one, say that statement is unavailable. Do not build it by rearranging profit, debtors, and stock.
