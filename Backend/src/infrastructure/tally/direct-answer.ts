import type { AccountingIntent, ChatTurn } from "./intent";
import {
  buildProfitForecastAnswer,
  completedMonths,
  forecastTarget,
} from "./forecast";
import {
  asksToListReturnVouchers,
  understandQuestion,
  wantsProfitForecast,
  wantsStockItemProfit,
} from "./intent";
import { defaultPeriod, previousCalendarMonth, resolvePeriod, resolvePeriodComparison, type ResolvedPeriod } from "./period";
import { resolveStockProfitRequest } from "./stock-request";
import { formatStockProfitComparison } from "./stock-profit-report";
import { composeChangeReply, composeRecordReply, comparableExpenseMoves, headlineAmount } from "./compose-reply";
import { answerDepth, asksForChange, asksToRefresh, memoryKey, voucherListResource } from "./reply-style";
import { recallReport, rememberReport } from "./report-memory";
import {
  buildTallyAnswerFacts,
  companyName,
  formatDirectTallyReply,
  mergeTallyAnswerFacts,
  netProfitAmount,
  type TallyAnswerFacts,
  type TallyPayload,
} from "./format-report";
import { executeTallyCall } from "./tools";

const PERIOD_INTENTS = new Set<AccountingIntent>([
  "profit",
  "sales",
  "purchases",
  "vouchers",
  "balance_sheet",
  "trial_balance",
]);

function carriedPeriod(message: string, frame: { continuesTopic: boolean; periodSource: string }): ResolvedPeriod | null {
  return (
    resolvePeriod(message) ||
    (frame.continuesTopic
      ? resolvePeriod(message, new Date(), frame.periodSource) || resolvePeriod(frame.periodSource)
      : null)
  );
}

function logTiming(phase: string, startedAt: number, extra = ""): void {
  const ms = Date.now() - startedAt;
  console.log(`[tally-chat] ${phase} ${ms}ms${extra ? ` ${extra}` : ""}`);
}

function toolForIntent(
  intent: AccountingIntent,
  period: ResolvedPeriod | null,
  excludeTax: boolean,
  byParty: boolean,
  adjustReturns: boolean,
  scope: { company?: string | null; ledger?: string | null } = {}
) {
  const fromDate = period?.fromDate;
  const toDate = period?.toDate;
  const financialYear = period?.financialYear;
  const company = scope.company || undefined;
  const ledger = intent === "ledger" ? scope.ledger || undefined : undefined;

  switch (intent) {
    case "company":
      return { name: "query_tally", args: { resource: "companies", limit: 20 } };
    case "profit":
      return {
        name: "tally_report",
        args: { report: "profit_and_loss", fromDate, toDate, financialYear, company },
      };
    case "balance_sheet":
      return {
        name: "tally_report",
        args: { report: "balance_sheet", fromDate, toDate, financialYear, company },
      };
    case "trial_balance":
      return {
        name: "tally_report",
        args: { report: "trial_balance", fromDate, toDate, financialYear, company },
      };
    case "sales":
      return {
        name: "query_tally",
        args: {
          resource: "sales",
          company,
          fromDate,
          toDate,
          includeTotals: true,
          limit: 150,
          ...(excludeTax ? { excludeTax: true } : {}),
          ...(adjustReturns ? { adjustReturns: true } : {}),
          ...(byParty ? { groupBy: "party" } : {}),
        },
      };
    case "purchases":
      return {
        name: "query_tally",
        args: {
          resource: "purchases",
          company,
          fromDate,
          toDate,
          includeTotals: true,
          limit: 150,
          ...(excludeTax ? { excludeTax: true } : {}),
          ...(adjustReturns ? { adjustReturns: true } : {}),
          ...(byParty ? { groupBy: "party" } : {}),
        },
      };
    case "outstanding_receivables":
      return {
        name: "query_tally",
        args: {
          resource: "outstanding_receivables",
          company,
          sortBy: "amount",
          sortDir: "desc",
          includeTotals: true,
          limit: 20,
        },
      };
    case "outstanding_payables":
      return {
        name: "query_tally",
        args: {
          resource: "outstanding_payables",
          company,
          sortBy: "amount",
          sortDir: "desc",
          includeTotals: true,
          limit: 20,
        },
      };
    case "cash":
      return { name: "query_tally", args: { resource: "cash", company, includeTotals: true, limit: 50 } };
    case "bank":
      return { name: "query_tally", args: { resource: "bank", company, includeTotals: true, limit: 50 } };
    case "ledger":
      return {
        name: "query_tally",
        args: { resource: "ledgers", company, nameContains: ledger, limit: ledger ? 20 : 30 },
      };
    case "vouchers":
      return {
        name: "query_tally",
        args: { resource: "vouchers", company, fromDate, toDate, includeTotals: true, limit: 50 },
      };
    default:
      return null;
  }
}

function needsOpenLookup(message: string): boolean {
  return (
    asksToListReturnVouchers(message) ||
    /\b(godowns?|gstr|gst\s*reports?|ratio|ageing|aging|bill[-\s]?wise)\b/i.test(message)
  );
}

function numericAmount(row: { amount?: number | null; closingBalance?: number | null; mainAmount?: number | null; subAmount?: number | null }): number | null {
  const value = [row.amount, row.closingBalance, row.mainAmount, row.subAmount].find(
    (item) => typeof item === "number" && Number.isFinite(item)
  );
  return typeof value === "number" ? value : null;
}

function cleanArgs(args: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (value !== undefined && value !== "") {
      next[key] = value;
    }
  }
  return next;
}

export type DirectTallyResult = {
  reply: string;
  facts: TallyAnswerFacts | null;
};

function parseTallyPayload(raw: string): TallyPayload {
  try {
    return JSON.parse(raw) as TallyPayload;
  } catch {
    return {
      ok: false,
      error: "Tally returned a response that could not be parsed as JSON.",
    };
  }
}

async function answerProfitForecast(
  message: string,
  signal?: AbortSignal
): Promise<{ reply: string; facts: TallyAnswerFacts | null }> {
  const today = new Date();
  const windows = completedMonths(today, 3);
  const months: Array<{ label: string; amount: number }> = [];
  let company = "currently loaded company";

  if (signal?.aborted) {
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }
  const started = Date.now();
  const payloads = await Promise.all(
    windows.map((window) =>
      executeTallyCall("tally_report", {
        report: "profit_and_loss",
        fromDate: window.fromDate,
        toDate: window.toDate,
      }).then((raw) => ({ window, payload: parseTallyPayload(raw) }))
    )
  );
  logTiming("mcp", started, `tool=tally_report intent=profit_forecast periods=${windows.length}`);
  for (const item of payloads) {
    const named = companyName(item.payload);
    if (named !== "currently loaded company") {
      company = named;
    }
    const net = netProfitAmount(item.payload);
    if (net) {
      months.push({ label: item.window.label, amount: net.amount });
    }
  }

  return buildProfitForecastAnswer({
    company,
    months,
    target: forecastTarget(message, today),
  });
}

async function readPayload(
  key: string,
  intent: string,
  period: ResolvedPeriod | null,
  call: { name: string; args: Record<string, unknown> },
  refresh: boolean
): Promise<TallyPayload> {
  const cached =
    !refresh && period
      ? recallReport(key, intent, period.fromDate, period.toDate)
      : !refresh
        ? recallReport(key, intent)
        : null;
  if (cached?.payload.ok) {
    return cached.payload;
  }
  const raw = await executeTallyCall(call.name, cleanArgs(call.args), { fresh: refresh });
  const payload = parseTallyPayload(raw);
  if (payload.ok) {
    rememberReport(key, {
      intent,
      fromDate: period?.fromDate,
      toDate: period?.toDate,
      periodLabel: period?.label || "Company current period in Tally",
      payload,
    });
  }
  return payload;
}

export async function tryDirectTallyAnswer(
  message: string,
  context: ChatTurn[] = [],
  signal?: AbortSignal,
  conversationId?: string
): Promise<DirectTallyResult | null> {
  const intentStarted = Date.now();
  const key = memoryKey(conversationId, context);
  const refresh = asksToRefresh(message);
  if (wantsStockItemProfit(message, context)) {
    const request = resolveStockProfitRequest(message, context);
    if (request.action === "clarify") {
      logTiming("intent", intentStarted, "intent=stock_profit clarification");
      return { reply: request.question, facts: null };
    }
    const stockStarted = Date.now();
    const sections = await Promise.all(
      request.periods.map(async (period) => {
        const payload = await readPayload(
          key,
          "stock_profit",
          period,
          {
            name: "query_tally",
            args: cleanArgs({
              resource: "stock_profit",
              fromDate: period.fromDate,
              toDate: period.toDate,
              financialYear: period.financialYear,
            }),
          },
          refresh
        );
        return {
          label: period.label,
          payload,
          profit: typeof payload.totals?.soldGrossProfit === "number" ? payload.totals.soldGrossProfit : null,
        };
      })
    );
    logTiming("mcp", stockStarted, `tool=query_tally intent=stock_profit periods=${request.periods.length}`);
    logTiming("reply", Date.now());
    const reply = request.comparison
      ? formatStockProfitComparison({ left: sections[0], right: sections[1], view: request.view })
      : formatDirectTallyReply({
          intent: "stock_profit",
          periodLabel: request.periods[0].label,
          payload: sections[0].payload,
          stockView: request.view,
        });
    return { reply, facts: null };
  }
  const listed = voucherListResource(message);
  if (listed) {
    const frame = understandQuestion(message, context);
    const period = carriedPeriod(message, frame) || defaultPeriod();
    const payload = await readPayload(
      key,
      listed,
      period,
      { name: "query_tally", args: { resource: listed === "inventory" ? "inventory" : listed, fromDate: period.fromDate, toDate: period.toDate, limit: 30 } },
      refresh
    );
    const rows = [...(payload.records ?? []), ...(payload.lines ?? [])].map((row) => ({
      name: row.name || ("party" in row ? row.party : undefined) || "Unnamed",
      amount: numericAmount(row),
    }));
    return {
      reply: composeRecordReply({
        subject: listed[0].toUpperCase() + listed.slice(1),
        company: companyName(payload),
        period: period.label,
        rows,
        depth: answerDepth(message, listed),
        truncated: payload.truncated,
        empty: payload.ok ? `Tally returned no ${listed} rows.` : payload.error || "Tally could not return that list.",
      }),
      facts: null,
    };
  }
  if (needsOpenLookup(message)) {
    logTiming("intent", intentStarted, "intent=open");
    return null;
  }

  const understood = understandQuestion(message, context);
  const previous = [understood.continuesTopic ? understood.periodSource : "", understood.previous]
    .filter(Boolean)
    .join("\n");
  const forecast =
    wantsProfitForecast(understood.text) ||
    (/\b(predict|prediction|forecast|projected|projection|future|what will)\b/i.test(understood.text) &&
      wantsProfitForecast(`${previous}\n${understood.text}`));
  const intents = understood.intents.filter(
    (intent) => !(forecast && intent === "profit")
  );
  logTiming(
    "intent",
    intentStarted,
    intents.length ? `intent=${intents.join("+")}${forecast ? "+profit_forecast" : ""}` : forecast ? "intent=profit_forecast" : "intent=none"
  );
  if (intents.length === 0 && !forecast) {
    return null;
  }

  if (signal?.aborted) {
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }

  const period =
    carriedPeriod(understood.text, understood) ||
    (intents.some((intent) => PERIOD_INTENTS.has(intent)) ? defaultPeriod() : null);
  const compared = resolvePeriodComparison(understood.text);
  const changePeriods =
    asksForChange(understood.text) && intents.length === 1 && period
      ? compared ?? [previousCalendarMonth(period), period]
      : null;
  if (changePeriods && !forecast) {
    const intent = intents[0];
    const changeStarted = Date.now();
    const sides = (
      await Promise.all(
        changePeriods.map(async (side) => {
          const call = toolForIntent(
            intent,
            side,
            understood.excludeTax,
            understood.byParty,
            understood.returnTreatment !== "unspecified" || understood.excludeTax,
            { company: understood.namedCompany, ledger: understood.ledger }
          );
          if (!call) return null;
          const payload = await readPayload(
            key,
            `${intent}${understood.excludeTax ? ":exgst" : ""}`,
            side,
            call,
            refresh
          );
          return { period: side, payload };
        })
      )
    ).filter((side): side is NonNullable<typeof side> => side != null);
    logTiming("mcp", changeStarted, `tool=compare intent=${intent} periods=${sides.length}`);
    if (sides.length === 2) {
      const [earlier, later] = sides;
      const expenseDetail = /\bexpenses?\b/i.test(understood.text)
        ? comparableExpenseMoves(earlier.payload.lines ?? [], later.payload.lines ?? [])
        : null;
      return {
        reply: composeChangeReply({
          subject: intent === "profit" ? "Gross profit" : intent === "purchases" ? "Purchases" : "Sales",
          company: companyName(later.payload.ok ? later.payload : earlier.payload),
          earlierLabel: earlier.period.label,
          laterLabel: later.period.label,
          earlierAmount: headlineAmount(intent, earlier.payload, understood.excludeTax),
          laterAmount: headlineAmount(intent, later.payload, understood.excludeTax),
          detail: expenseDetail,
        }),
        facts: null,
      };
    }
  }
  const excludeTax = understood.excludeTax;
  const includeBothTaxTotals = understood.includeTax;
  const byParty = understood.byParty;
  const adjustReturns = understood.returnTreatment !== "unspecified" || excludeTax;
  const periodLabel = period?.label || "Company current period in Tally";
  const replies: string[] = [];
  const facts: TallyAnswerFacts[] = [];
  const jobs: Array<{
    intent: AccountingIntent;
    taxMode: boolean;
    call: { name: string; args: Record<string, unknown> };
  }> = [];

  for (const intent of intents) {
    const taxModes =
      includeBothTaxTotals && (intent === "sales" || intent === "purchases")
        ? [false, true]
        : [excludeTax];
    for (const taxMode of taxModes) {
      const call = toolForIntent(intent, period, taxMode, byParty, adjustReturns, {
        company: understood.namedCompany,
        ledger: understood.ledger,
      });
      if (call) jobs.push({ intent, taxMode, call });
    }
  }

  const fetchStarted = Date.now();
  const fetched = await Promise.all(
    jobs.map(async (job) => ({
      ...job,
      payload: await readPayload(
        key,
        `${job.intent}${job.taxMode ? ":exgst" : ""}`,
        period,
        job.call,
        refresh
      ),
    }))
  );
  if (jobs.length > 0) {
    logTiming("mcp", fetchStarted, `tools=${jobs.length} intent=${jobs.map((job) => job.intent).join("+")}`);
  }

  for (const item of fetched) {
    const { intent, taxMode, payload } = item;
    const hasCompany =
      (payload.currentCompany && payload.currentCompany !== "currently loaded company") ||
      (payload.company && payload.company !== "currently loaded company");
    if (payload.ok && !hasCompany) {
      const activeRaw = await executeTallyCall("query_tally", {
        resource: "active_company",
      });
      try {
        const active = JSON.parse(activeRaw) as TallyPayload & { status?: string };
        if (active.status === "ACTIVE_COMPANY_IDENTIFIED" && active.currentCompany) {
          payload.currentCompany = active.currentCompany;
        } else {
          payload.ok = false;
          payload.error =
            active.error ||
            "ACTIVE_COMPANY_UNKNOWN. The active Tally company could not be established.";
        }
      } catch {
        payload.ok = false;
        payload.error = "ACTIVE_COMPANY_UNKNOWN. The active Tally company could not be established.";
      }
    }

    const depth = answerDepth(understood.text, intent);
    const recordIntents = new Set([
      "outstanding_receivables",
      "outstanding_payables",
      "cash",
      "bank",
      "ledger",
      "balance_sheet",
      "trial_balance",
      "vouchers",
    ]);
    if (recordIntents.has(intent)) {
      const source = intent === "balance_sheet" || intent === "trial_balance" ? payload.lines ?? [] : payload.records ?? [];
      replies.push(
        composeRecordReply({
          subject: intent.replaceAll("_", " "),
          company: companyName(payload),
          period: periodLabel,
          rows: source.map((row) => ({
            name: row.name || ("party" in row ? row.party : undefined) || "Unnamed",
            amount: numericAmount(row),
          })),
          depth,
          truncated: payload.truncated,
          empty: payload.ok ? "Tally did not return any rows." : payload.error || "Tally could not return that report.",
        })
      );
    } else {
      replies.push(
        formatDirectTallyReply({
          intent,
          periodLabel,
          payload,
          returnTreatment: understood.returnTreatment,
        })
      );
    }
    if (payload.ok) {
      facts.push(
        buildTallyAnswerFacts({
          intent,
          periodLabel,
          payload,
          excludeGst: taxMode,
          byParty,
          returnTreatment: understood.returnTreatment,
        })
      );
    }
  }

  if (forecast) {
    const predicted = await answerProfitForecast(message, signal);
    replies.push(predicted.reply);
    if (predicted.facts) {
      facts.push(predicted.facts);
    }
  }

  if (replies.length === 0) {
    return null;
  }

  logTiming("reply", Date.now());
  return {
    reply: replies.join("\n\n"),
    facts: facts.length === 0 ? null : facts.length === 1 ? facts[0] : mergeTallyAnswerFacts(facts),
  };
}
