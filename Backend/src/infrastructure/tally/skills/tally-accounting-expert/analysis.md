---
id: analysis
title: Financial analysis
description: Profitability, margins, customer or item comparisons, and ratios using figures Tally already returned.
topics: profitability margin customer analysis ratio compare trend performance
---

# Financial analysis

Analysis explains figures that Tally tools already returned. It does not create a new rupee total in the reply.

Customer outstanding and customer profitability are different. Outstanding is what the customer still owes. Profitability needs sales and the matching cost for that customer. If the cost by customer was not returned, say the profit is unavailable and still report the sales or outstanding that was returned.

Item profitability uses `stock_profit`. Company profitability uses the Profit & Loss report. A ratio or a comparison needs one tool call for each period or report. `tally_report` with `ratio_analysis` is the ratio report when the user asks for Tally's ratios.

An unfamiliar question still starts from the words the user used. Read the references that match those words, then call the Tally tools that hold the figures. Do not force the question onto a prepared example.
