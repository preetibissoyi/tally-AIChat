---
id: inventory
title: Inventory and stock valuation
description: Stock items, godowns, quantities, opening and closing values, and profit on stock that was sold.
topics: stock inventory godown valuation quantity cost sold profitability item wise opening closing
---

# Inventory and stock valuation

Use stock items, godowns, or the stock summary when the question is about quantity, items, or where stock is held. A stock quantity is not a rupee sales total.

Opening quantity, opening value, closing quantity, and closing value are stock balances. They are not sales. A movement outward value that matches the selling rate is sales value, not cost. A purchase rate is not cost of goods sold unless the stock calculation says that quantity was purchased and sold in the period.

If Tally does not return a quantity, a stock item name, or a cost, say it is unavailable. Do not fill the gap from the sales voucher amount and do not treat the missing cost as zero.

Inventory lines on a voucher show the item, quantity, rate, amount, and the sales or purchase ledger Tally returned. Item sales excluding GST are the Sales Accounts amounts on those lines.

A question about profit or sales of stock that was sold uses `query_tally` with resource `stock_profit` and the dates the user named. The same calculation is used for every month and every date range. A follow-up that only changes the month, asks for the top items, or asks for quantity keeps the earlier stock question and the other choices. Quote `totals.soldGrossProfit` for the items whose cost was returned. Items without a cost stay out of that profit. Company Profit & Loss gross profit is a different figure because it includes stock that was not sold. The report is fully verified only when `reconciliation.fullyVerified` is true.
