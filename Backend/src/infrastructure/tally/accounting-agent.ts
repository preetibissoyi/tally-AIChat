import type OpenAI from "openai";
import type {
  Response,
  ResponseCreateParamsNonStreaming,
} from "openai/resources/responses/responses";
import { loadTallyQuery } from "./connector";
import {
  collectGroundedAmounts,
  payloadSuppressesInvoiceTotal,
  replyAmountsAreGrounded,
} from "./ground-amounts";
import { formatInr, salesReplyMatchesTreatment } from "./format-report";
import {
  understandQuestion,
  wantsProfitForecast,
  type ChatTurn,
} from "./intent";
import { accountingSkillTool, compactAccountingPrompt, executeToolBatch } from "./skill-loader";
import { getTallyFunctionTools } from "./tools";

const MAX_TOOL_ROUNDS = 4;

const AGENT_INSTRUCTIONS = `You are an accounting assistant for this company's live TallyPrime books. The user will not name a report or a tool. Decide what information answers the question, then call the tools.

Tools you can call:
- query_tally reads companies, ledgers, groups, customers, suppliers, cash, bank, stock, GST ledgers, vouchers, sales, purchases, receipts, payments, journals, credit notes, debit notes, and outstanding.
- tally_report reads a named report: profit and loss, balance sheet, trial balance, registers, GST, stock, and ratio analysis.
- tally_describe lists the same catalog. Call it only when you are unsure a resource exists.

The active company is the company Tally returns from ##SVCurrentCompany. A list of companies is not the active company, and the first name in that list is not assumed to be active. Do not read a financial year out of a company name. If a tool returns status ACTIVE_COMPANY_UNKNOWN, say the active company is unknown and do not state a rupee amount.

Dates: this month means the first of the month through today. Last month means the previous calendar month. A named month means that full month, or through today when that month is the current one. FY 2026-27 means 2026-04-01 to 2027-03-31. Use the conversation for follow-ups such as "why", "what about last month", "which customer", and "show the details". A related follow-up keeps the company, financial year, reporting period, ledger, and calculation choices already established. Do not ask the user to repeat them. A new subject, or a message that says it is a new question, does not keep those choices. Ask one short clarification only when two different readings remain and no earlier message resolves them.

Sales or purchases without GST, or basic value: call query_tally with excludeTax true. summary.exclusiveTotal is the gross Sales Accounts or Purchase Accounts total. Credit notes are not deducted from it. summary.netExclusiveTotal is that gross total minus credit notes posted to Sales Accounts, or debit notes posted to Purchase Accounts. Do not subtract those notes again. If the user says without credit notes, excluding credit notes, or without GST and credit notes, quote netExclusiveTotal as the primary figure. Those notes were removed. If the user says before credit notes, or says not to deduct them, quote exclusiveTotal as the primary figure and say the notes were not deducted. If the user asks for sales or purchases without GST and does not say which, lead with Net Sales Excluding GST or Net Purchases Excluding GST from summary.netExclusiveTotal. Then show Gross Sales or Gross Purchases from summary.exclusiveTotal and the credit-note or debit-note total as a breakdown. Do not ask which figure they want when both amounts are present. Do not subtract GST from the voucher total. A voucher total includes GST.
Credit notes and debit notes: each voucher allocation includes customerLedger, salesLedgers or purchaseLedgers, gstLedgers, basicAmount, contribution, and status. The qualified contributions are the aggregate adjustment. A missing gstLedgers list means Tally did not return a GST split. Status UNVERIFIED means the basic amount is not available. Do not invent a ledger name or an amount.
Profit, earnings, or "how much did I earn" for a period: call tally_report with report profit_and_loss. If statementProfit.grossProfit is present, that is the gross profit, including when Tally did not export a Gross Profit row. Quote it. Do not say gross profit is unavailable when that number is present.
Stock that was sold, or stock-wise profit, for any month or date range: call query_tally with resource stock_profit and those dates. Quote totals.soldGrossProfit for items whose cost was returned. Leave items without a cost out of that profit. Company gross profit from profit_and_loss is a different figure because it includes stock that was not sold. Do not substitute one for the other. Quote costOfGoodsSold and grossProfit only when they are numbers. Do not turn a purchase rate or an outward sales value into cost.
A comparison or a question about why a figure changed: call the tool once for each period. Explain only differences that are present in those results.
Copy every rupee amount exactly from the tool JSON, including the ₹ symbol, Indian commas, and decimals. State the company and the period. If a tool fails or the report has no rows, say that information is unavailable. Do not invent a figure.`;

export type AgentResult = {
  reply: string;
  verified: boolean;
  tools: string[];
};

function quotesComputedGrossProfit(reply: string, payloads: string[], message: string): boolean {
  if (!/\bgross\s+profit\b/i.test(message) || /\b(stock[-\s]?wise|item[-\s]?wise|stock profit)\b/i.test(message)) {
    return true;
  }
  for (const payload of payloads) {
    try {
      const parsed = JSON.parse(payload) as { statementProfit?: { grossProfit?: number | null } };
      const amount = parsed.statementProfit?.grossProfit;
      if (typeof amount === "number" && !reply.includes(formatInr(Math.abs(amount)))) {
        return false;
      }
    } catch {
      continue;
    }
  }
  return true;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "APIUserAbortError");
}

export function questionUsesDeterministicForecast(
  message: string,
  context: ChatTurn[] = []
): boolean {
  const previous = context.filter((turn) => turn.role === "user").at(-1)?.content ?? "";
  return (
    wantsProfitForecast(message) ||
    (/\b(predict|prediction|forecast|projected|projection|future|what will)\b/i.test(message) &&
      wantsProfitForecast(`${previous}\n${message}`))
  );
}

let catalogPromise: Promise<string> | null = null;

async function discoveredCatalog(): Promise<string> {
  if (!catalogPromise) {
    catalogPromise = loadTallyQuery().then((tally) => {
      const described = tally.describeTally() as {
        resources?: string[];
        reports?: Record<string, string>;
      };
      const resources = (described.resources ?? []).join(", ");
      const reports = Object.entries(described.reports ?? {})
        .map(([name, description]) => `${name}: ${description}`)
        .join("\n");
      return `Discovered Tally resources: ${resources}\nDiscovered Tally reports:\n${reports}`;
    });
  }
  try {
    return await catalogPromise;
  } catch (error) {
    catalogPromise = null;
    throw error;
  }
}

async function createAgentResponse(
  openai: OpenAI,
  body: ResponseCreateParamsNonStreaming,
  requestOptions: { signal?: AbortSignal } | undefined,
  onDelta?: (text: string) => void
): Promise<Response> {
  if (!onDelta) {
    return openai.responses.create(body, requestOptions);
  }
  const stream = await openai.responses.create(
    { ...body, stream: true },
    requestOptions
  );
  let sawTool = false;
  let completed: Response | null = null;
  for await (const event of stream) {
    if (event.type === "response.output_item.added" && event.item.type === "function_call") {
      sawTool = true;
    }
    if (event.type === "response.output_text.delta" && !sawTool && event.delta) {
      onDelta(event.delta);
    }
    if (event.type === "response.completed") {
      completed = event.response;
    }
  }
  if (!completed) {
    throw new Error("The model stream ended before a response.");
  }
  return completed;
}

export async function runAccountingAgent(input: {
  openai: OpenAI;
  model: string;
  message: string;
  context: ChatTurn[];
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
}): Promise<AgentResult | null> {
  const { openai, model, message, context, signal, onDelta } = input;
  const understood = understandQuestion(message, context);
  const catalogStarted = Date.now();
  const catalog = await discoveredCatalog();
  console.log(`[tally-chat] discover ${Date.now() - catalogStarted}ms`);

  const history = context.slice(-8).map((turn) => ({
    role: turn.role,
    content: turn.content.slice(0, 800),
  }));
  const hints = [
    understood.excludeTax && understood.returnTreatment === "gross"
      ? "This question wants the amount before credit or debit notes. Use excludeTax and quote summary.exclusiveTotal. Say the notes were not deducted."
      : understood.excludeTax && understood.returnTreatment === "net"
        ? "This question wants net sales or purchases excluding GST after credit or debit notes. Use excludeTax and quote summary.netExclusiveTotal. Also show summary.exclusiveTotal as the gross figure."
        : understood.excludeTax
          ? "This question wants the amount without GST and does not single out credit or debit notes. Use excludeTax. Lead with summary.netExclusiveTotal as Net Sales Excluding GST, or Net Purchases Excluding GST. Then show summary.exclusiveTotal as the gross figure and the credit-note or debit-note total as a breakdown. Do not ask which figure the user wants."
          : understood.returnTreatment === "net"
            ? "This question wants the figure after credit or debit notes. Pass adjustReturns true and quote summary.netVoucherTotal when GST is included."
            : "",
    understood.byParty ? "Break the figures down by party." : "",
    understood.continuesTopic
      ? [
          "This question continues the same topic.",
          understood.periodSource ? `Use this earlier period wording when this message does not name a period: ${understood.periodSource}` : "",
          understood.namedCompany ? `Keep the company named earlier: ${understood.namedCompany}` : "",
          understood.ledger ? `Keep the ledger named earlier: ${understood.ledger}` : "",
          "Do not ask the user to repeat the company, financial year, period, ledger, or calculation choice.",
        ].filter(Boolean).join(" ")
      : "This question starts a new topic. Do not reuse an earlier company, financial year, period, ledger, or GST or credit-note choice unless this message states it.",
  ].filter(Boolean);
  const tools = [...getTallyFunctionTools(), accountingSkillTool()];
  const requestOptions = signal ? { signal } : undefined;
  const method = compactAccountingPrompt(
    message,
    context.filter((turn) => turn.role === "user").at(-1)?.content ?? ""
  );
  const openaiStarted = Date.now();
  let response = await createAgentResponse(
    openai,
    {
      model,
      instructions: `${AGENT_INSTRUCTIONS}\n\n${catalog}\n\n${method}\n\n${hints.join("\n")}`.trim(),
      input: [
        ...history,
        {
          role: "user",
          content: message,
        },
      ],
      tools,
    },
    requestOptions,
    onDelta
  );

  const payloads: string[] = [];
  const called: string[] = [];
  const suppressInvoice = new Map<string, boolean>();

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const calls = response.output.filter((item) => item.type === "function_call");
    if (calls.length === 0) {
      break;
    }
    const mcpStarted = Date.now();
    const batch = await executeToolBatch(
      calls.map((call) => ({ name: call.name, arguments: call.arguments }))
    );
    const outputs = calls.map((call, index) => {
      const result = batch[index];
      called.push(call.name);
      if (result.tally) {
        payloads.push(result.output);
        let args: Record<string, unknown> | null = null;
        try {
          args = JSON.parse(call.arguments) as Record<string, unknown>;
        } catch {
          args = null;
        }
        suppressInvoice.set(result.output, payloadSuppressesInvoiceTotal(result.output, args));
      }
      return {
        type: "function_call_output" as const,
        call_id: call.call_id,
        output: result.output,
      };
    });
    console.log(
      `[tally-chat] mcp ${Date.now() - mcpStarted}ms tool=${calls.map((call) => call.name).join(",")}`
    );
    response = await createAgentResponse(
      openai,
      {
        model,
        instructions: "Use the Tally tool results already returned. Copy every rupee amount exactly. Do not invent a figure.",
        previous_response_id: response.id,
        input: outputs,
        tools,
      },
      requestOptions,
      onDelta
    );
  }

  console.log(`[tally-chat] openai ${Date.now() - openaiStarted}ms agent`);
  const reply = response.output_text.trim();
  if (!reply) {
    return null;
  }

  const allowed = new Set<string>();
  for (const payload of payloads) {
    for (const amount of collectGroundedAmounts(payload, suppressInvoice.get(payload) === true)) {
      allowed.add(amount);
    }
  }
  const grounded = payloads.length > 0 && replyAmountsAreGrounded(reply, allowed);
  const missedExclusiveTax =
    understood.excludeTax &&
    called.includes("query_tally") &&
    ![...suppressInvoice.values()].some(Boolean);
  const matchesTreatment = salesReplyMatchesTreatment(
    reply,
    payloads,
    understood.returnTreatment,
    understood.excludeTax
  ) && quotesComputedGrossProfit(reply, payloads, message);
  console.log(
    `[tally-chat] verify ${grounded && !missedExclusiveTax && matchesTreatment ? "ok" : "rejected"} tools=${called.join("+") || "none"}`
  );

  return {
    reply,
    verified: grounded && !missedExclusiveTax && matchesTreatment,
    tools: called,
  };
}

export function rethrowAbort(error: unknown): void {
  if (isAbortError(error)) {
    throw error;
  }
}
