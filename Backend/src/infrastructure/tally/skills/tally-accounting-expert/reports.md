---
id: reports
title: Financial reports
description: Gross profit, net profit, cost of sales, balance sheet, trial balance, and period comparisons.
topics: profit loss gross net cost sales balance sheet trial comparison report earnings
---

# Financial reports

Profit, earnings, and loss for the whole company come from `tally_report` with `profit_and_loss`. Gross profit and net profit are different. Gross profit is sales minus cost of sales and direct expenses. Net profit continues from gross profit through indirect incomes and indirect expenses. If Tally omits a Gross Profit row, use `statementProfit.grossProfit` when the tool computed it from the exported lines. Do not say gross profit is unavailable only because the row title is missing.

Cost of sales on that report is opening stock plus purchases minus closing stock. It includes stock movement for items that were not sold. It is not the same figure as the profit of only the stock items sold in the period. A question about stock that was sold uses `query_tally` resource `stock_profit`.

Balance sheet and trial balance are separate reports. A sales total is not a profit figure and is not a balance-sheet total. Do not derive a company profit by subtracting purchases from sales when the Profit & Loss report is available.

For a comparison, or a question about why a figure changed, call the tool once for each period. Explain only differences present in those results.

A forecast is labeled as a forecast. It is not a Tally actual.
