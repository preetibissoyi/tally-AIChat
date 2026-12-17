---
id: reconciliation
title: Reconciliation
description: How gross sales, credit notes, stock costs, and voucher contributions are verified.
topics: reconcile gross net credit adjustment verify source period company status unavailable
---

# Reconciliation

Gross sales excluding GST counts sales vouchers and does not deduct credit notes. Net sales excluding GST deducts credit notes posted to Sales Accounts once.

The credit-note adjustment is the sum of qualified contributions. An excluded note is not in that sum. An unverified note is not treated as zero, and the net figure stays unavailable until every required note can be read.

Show the gross amount, the adjustment, and the net amount when both exist. The reply's main figure follows the user's wording: without or excluding credit notes means net; before credit notes means gross. Sales or purchases without GST, with no separate instruction about those notes, lead with the net amount. Gross sales or purchases and the notes are the breakdown. Do not ask which figure the user wants.

A figure is verified only when the tool JSON contains it and the company and period are known. State the source, the method, the period, the company, and the verification status. A missing amount stays missing.

A follow-up that only changes the month keeps the earlier GST and credit-note choice.

Company gross profit from Profit & Loss and the profit of stock items sold in the period answer different questions. Do not present one as the other.
