import { resolvePeriod } from "./period";
import { isStockProfitFollowUp, isStockProfitQuestion, isStockRefinement } from "./stock-request";

export type AccountingIntent =
  | "company"
  | "profit"
  | "sales"
  | "purchases"
  | "outstanding_receivables"
  | "outstanding_payables"
  | "cash"
  | "bank"
  | "balance_sheet"
  | "trial_balance"
  | "ledger"
  | "vouchers";

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export function normalizeAccountingText(text: string): string {
  return text
    .replace(/\b(salse|salese|salee)\b/gi, "sales")
    .replace(/\b(proft|prfit|profitt)\b/gi, "profit")
    .replace(/\b(purchse|purcahse)\b/gi, "purchase")
    .replace(/\b(outstandng|outstandin)\b/gi, "outstanding")
    .replace(/\bbalnce\s+sheet\b/gi, "balance sheet")
    .replace(/\bw\/o\s+(gst|tax|taxes)\b/gi, "without $1")
    .replace(/\b(?:wo|no|remove|exclude)\s+(gst|tax|taxes)\b/gi, "without $1")
    .replace(/\b(gst|tax)\s+excluded\b/gi, "without $1");
}

function lastUserText(context: ChatTurn[]): string {
  for (let index = context.length - 1; index >= 0; index -= 1) {
    if (context[index].role === "user") {
      return context[index].content;
    }
  }
  return "";
}

const INTENT_PATTERNS: Array<[AccountingIntent, RegExp]> = [
  [
    "company",
    /\b(connected|connection|current company|company name|which company|loaded company)\b/,
  ],
  ["balance_sheet", /\b(balance sheet|balancesheet)\b/],
  ["trial_balance", /\btrial\s*balance\b/],
  [
    "outstanding_receivables",
    /\b(receivable|debtor|who owes|customer outstanding|outstanding (from )?customer)/,
  ],
  [
    "outstanding_payables",
    /\b(payable|creditor|we owe|supplier outstanding|outstanding (to )?supplier)/,
  ],
  ["outstanding_receivables", /\boutstanding\b/],
  [
    "profit",
    /\b(gross\s+profit|net(?:t)?\s+profit|net(?:t)?\s+loss|p\s*&\s*l|profit\s*and\s*loss|\bprofit\b)/,
  ],
  ["sales", /\bsales?\b|\brevenue\b|\bturnover\b|\b(?:sell|sold)\b/],
  ["purchases", /\bpurchase[s]?\b|\b(?:buy|bought)\b/],
  ["cash", /\bcash\b/],
  ["bank", /\bbank\b/],
  ["ledger", /\bledger\b/],
  ["vouchers", /\bvouchers?\b|\bday\s*book\b/],
];

const MONTH_WORD =
  "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";

export function detectAccountingIntents(text: string): AccountingIntent[] {
  const value = text.toLowerCase();
  const found: AccountingIntent[] = [];
  for (const [intent, pattern] of INTENT_PATTERNS) {
    if (pattern.test(value) && !found.includes(intent)) {
      found.push(intent);
    }
  }
  return found;
}

function isPeriodOnlyFollowUp(text: string): boolean {
  const period = `(?:last\\s+month|this\\s+month|current\\s+month|${MONTH_WORD}(?:\\s+\\d{4})?|(?:fy\\s*)?\\d{4}(?:\\s*[-–—]\\s*(?:\\d{2}|\\d{4}))?)`;
  return new RegExp(
    `^(?:(?:what|how)\\s+about\\s+)?(?:the\\s+)?(?:same(?:\\s+for)?\\s+)?(?:for\\s+)?${period}\\s*\\??$`,
    "i"
  ).test(text.trim());
}

function isAdditiveFollowUp(text: string): boolean {
  return /^(?:and|also|plus)\b/i.test(text.trim()) || /\b(?:as well|too)\b/i.test(text);
}

function isVagueFollowUp(text: string): boolean {
  const value = text.trim();
  if (!value || detectAccountingIntents(value).length > 0) {
    return false;
  }
  return /^(?:same|again|that|the total|total|net|net amount|basic|basic value|break it down|more details|do that again)\b/i.test(
    value
  );
}

export function isSameTopicFollowUp(message: string): boolean {
  const text = message.trim();
  if (!text || detectAccountingIntents(text).length > 0) {
    return false;
  }
  return (
    isPeriodOnlyFollowUp(text) ||
    isVagueFollowUp(text) ||
    wantsAmountExclusiveOfTax(text) ||
    wantsAmountInclusiveOfTax(text) ||
    wantsPartyBreakdown(text) ||
    creditNoteTreatment(text) === "gross" ||
    creditNoteTreatment(text) === "net"
  );
}

export type ReturnTreatment = "gross" | "net" | "unspecified";

export type UnderstoodQuestion = {
  text: string;
  previous: string;
  intents: AccountingIntent[];
  excludeTax: boolean;
  includeTax: boolean;
  byParty: boolean;
  returnTreatment: ReturnTreatment;
  continuesTopic: boolean;
  periodSource: string;
  ledger: string | null;
  namedCompany: string | null;
};

function isTopicReset(text: string): boolean {
  return /\b(?:new question|new topic|start over|start again|forget that|ignore the previous|something else|switch to|moving on)\b/i.test(
    text
  );
}

export function continuesTopic(text: string): boolean {
  const value = text.trim();
  if (!value || isTopicReset(value)) {
    return false;
  }
  if (isSameTopicFollowUp(value) || isAdditiveFollowUp(value)) {
    return true;
  }
  if (/^(?:same(?:\s+for)?|again|that|those|it|this)\b/i.test(value)) {
    return true;
  }
  if (/\b(?:same|that)\s+(?:period|month|year|financial year|company|ledger)\b/i.test(value)) {
    return true;
  }
  if (/^(?:why|explain|how come|break(?:\s+it)?\s+down|more details?)\b/i.test(value)) {
    return true;
  }
  return /^(?:what|how)\s+about\b/i.test(value) && detectAccountingIntents(value).length > 0;
}

function priorUserTexts(context: ChatTurn[]): string[] {
  return context
    .filter((turn) => turn.role === "user")
    .map((turn) => normalizeAccountingText(turn.content).trim())
    .filter(Boolean);
}

function topicEarlierTurns(message: string, context: ChatTurn[]): string[] {
  if (!continuesTopic(message)) {
    return [];
  }
  const prior = priorUserTexts(context);
  const earlier: string[] = [];
  for (let index = prior.length - 1; index >= 0; index -= 1) {
    earlier.unshift(prior[index]);
    if (!continuesTopic(prior[index])) {
      break;
    }
  }
  return earlier;
}

function collectIntents(turns: string[]): AccountingIntent[] {
  const intents: AccountingIntent[] = [];
  for (const turn of turns) {
    const found = detectAccountingIntents(turn);
    if (found.length === 0) {
      continue;
    }
    if (isAdditiveFollowUp(turn)) {
      for (const intent of found) {
        if (!intents.includes(intent)) {
          intents.push(intent);
        }
      }
      continue;
    }
    intents.splice(0, intents.length, ...found);
  }
  return intents;
}

function latestTaxChoice(turns: string[]): { excludeTax: boolean; includeTax: boolean } {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    const includeTax = wantsAmountInclusiveOfTax(turn);
    const excludeTax =
      wantsAmountExclusiveOfTax(turn) || /^(?:net|net amount|basic|basic value)$/i.test(turn);
    if (!includeTax && !excludeTax) {
      continue;
    }
    return {
      excludeTax: excludeTax && !(includeTax && excludeTax),
      includeTax,
    };
  }
  return { excludeTax: false, includeTax: false };
}

function latestReturnTreatment(turns: string[]): ReturnTreatment | null {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const treatment = creditNoteTreatment(turns[index]);
    if (treatment) {
      return treatment;
    }
  }
  return null;
}

function cleanName(value: string): string | null {
  const name = value.replace(/^(?:the|a|an)\s+/i, "").replace(/[?.!,;:]+$/g, "").trim();
  if (!name || /^(?:that|this|same|those|it|which|what|current|loaded|name|names)$/i.test(name)) {
    return null;
  }
  return name;
}

function mentionedLedger(text: string): string | null {
  const quoted =
    text.match(/\bledger\s+["']([^"']{2,80})["']/i) ||
    text.match(/["']([^"']{2,80})["']\s+ledger\b/i);
  if (quoted) {
    return cleanName(quoted[1]);
  }
  const called = text.match(/\b(?:ledger|account)\s+(?:named|called)\s+([^?.!\n]{2,80})/i);
  if (called) {
    return cleanName(called[1]);
  }
  const before = text.match(/\b((?:[A-Za-z][\w.&/-]*\s+){1,4})ledger\b/i);
  if (!before) {
    return null;
  }
  const words = before[1]
    .trim()
    .split(/\s+/)
    .filter((word) => !/^(?:the|a|an|for|of|on|in|show|give|me|my|our|to|that|this|same|about|what|how)$/i.test(word));
  return words.length > 0 && words.length <= 4 ? cleanName(words.join(" ")) : null;
}

function mentionedCompany(text: string): string | null {
  const quoted = text.match(/\b(?:for\s+)?company\s+["']([^"']{2,80})["']/i);
  if (quoted) {
    return cleanName(quoted[1]);
  }
  const called = text.match(/\bcompany\s+(?:named|called)\s+([^?.!\n]{2,80})/i);
  return called ? cleanName(called[1]) : null;
}

function latestMatch(turns: string[], read: (text: string) => string | null): string | null {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const found = read(turns[index]);
    if (found) {
      return found;
    }
  }
  return null;
}

function latestPeriodSource(turns: string[]): string {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    if (resolvePeriod(turns[index])) {
      return turns[index];
    }
  }
  return "";
}

export function understandQuestion(
  message: string,
  context: ChatTurn[] = []
): UnderstoodQuestion {
  const text = normalizeAccountingText(message).trim();
  const previous = normalizeAccountingText(lastUserText(context)).trim();
  const continued = continuesTopic(text);
  const earlier = topicEarlierTurns(text, context);
  const scope = continued ? [...earlier, text] : [text];
  let intents = collectIntents(scope);
  if (intents.length === 0 && continued) {
    intents = collectIntents(earlier);
  }

  const asksForNetAmount = /^(?:net|net amount|basic|basic value)$/i.test(text);
  const tax = latestTaxChoice(scope);
  const excludeTax = tax.includeTax && (wantsAmountExclusiveOfTax(text) || asksForNetAmount)
    ? false
    : tax.excludeTax || asksForNetAmount;
  const mentionedTreatment = creditNoteTreatment(text);
  const returnTreatment =
    mentionedTreatment ??
    (continued ? latestReturnTreatment(earlier) ?? "unspecified" : "unspecified");
  if (/\bexpenses?\b/i.test(text) && !intents.includes("profit") && !/\bpurchase/i.test(text)) {
    intents = ["profit", ...intents];
  }
  const ledger = latestMatch(scope, mentionedLedger);
  if (ledger && intents.includes("ledger") && intents.length > 1) {
    intents = intents.filter((intent) => intent !== "ledger");
  }

  return {
    text,
    previous,
    intents,
    excludeTax,
    includeTax: tax.includeTax && (wantsAmountExclusiveOfTax(text) || asksForNetAmount),
    byParty: scope.some((turn) => wantsPartyBreakdown(turn)),
    returnTreatment,
    continuesTopic: continued,
    periodSource: continued ? latestPeriodSource(earlier) : "",
    ledger,
    namedCompany: latestMatch(scope, mentionedCompany),
  };
}

export function resolveQuestionIntents(
  message: string,
  context: ChatTurn[] = []
): AccountingIntent[] {
  return understandQuestion(message, context).intents;
}

export function detectAccountingIntent(
  message: string,
  context: ChatTurn[] = []
): AccountingIntent | null {
  return resolveQuestionIntents(message, context)[0] ?? null;
}

export function previousUserMessage(context: ChatTurn[]): string {
  return lastUserText(context);
}

const GROSS_RETURN =
  /\b(?:ignoring|before)\s+(?:the\s+)?(?:credit|debit)\s*notes?\b|\b(?:credit|debit)\s*notes?\s+(?:not deducted|ignored)\b|\b(?:do not|don't|without)\s+deducting\s+(?:the\s+)?(?:credit|debit)\s*notes?\b/;

const NET_RETURN =
  /\b(?:without|excluding|exclude|after|less|minus|deducting|net of)\s+(?:the\s+)?(?:credit|debit)\s*notes?\b|\b(?:without|excluding|exclude)\s+(?:the\s+)?(?:gst|tax|taxes)\s+and\s+(?:without\s+|excluding\s+)?(?:the\s+)?(?:credit|debit)\s*notes?\b|\b(?:without|excluding|exclude)\s+(?:the\s+)?(?:credit|debit)\s*notes?\s+and\s+(?:without\s+|excluding\s+)?(?:the\s+)?(?:gst|tax|taxes)\b|\bnet\s+(?:sales?|sale|purchases?|purchase)\b|\b(?:credit|debit)\s*notes?\s+(?:excluded|deducted|adjusted|subtracted)\b/;

export function creditNoteTreatment(text: string): ReturnTreatment | null {
  const value = text.toLowerCase();
  const gross = GROSS_RETURN.test(value);
  const net = NET_RETURN.test(value);
  if (gross && net) {
    return "unspecified";
  }
  if (gross) {
    return "gross";
  }
  if (net) {
    return "net";
  }
  return null;
}

export function asksToListReturnVouchers(text: string): boolean {
  const stripped = text
    .toLowerCase()
    .replace(
      /\b(?:without|excluding|exclude|ignoring|before|after|less|minus|net of)\s+(?:the\s+)?(?:credit|debit)\s*notes?\b/g,
      " "
    )
    .replace(
      /\b(?:gst|tax|taxes)\s+and\s+(?:without\s+)?(?:the\s+)?(?:credit|debit)\s*notes?\b/g,
      " "
    );
  return /\b(?:credit|debit)\s*notes?\b/.test(stripped);
}

export function wantsAmountInclusiveOfTax(text: string): boolean {
  const value = text.toLowerCase();
  return (
    /\b(with|including|inclusive of|incl\.?)\s+(the\s+)?(gst|tax|taxes)\b/.test(value) ||
    /\b(gst|tax)\s+included\b/.test(value)
  );
}

export function wantsAmountExclusiveOfTax(text: string): boolean {
  const value = text.toLowerCase();
  return (
    /\b(without|excluding|exclusive of|excl\.?|net of|before|pre-?|w\/o)\s+(the\s+)?(gst|tax|taxes)\b/.test(
      value
    ) ||
    /\bwithout\b[\s\S]{0,40}\b(gst|tax|taxes)\b/.test(value) ||
    /\b(taxable value|assessable value|basic value|ex[-\s]?gst|gst exclusive)\b/.test(value)
  );
}

export function wantsProfitForecast(text: string): boolean {
  const value = text.toLowerCase();
  const asksForFuture =
    /\b(predict|prediction|forecast|projected|projection|future)\b/.test(value) ||
    /\bexpected\s+profit\b/.test(value) ||
    /\b(next|coming|upcoming)\s+(month|quarter|year)\b/.test(value) ||
    /\bwhat will\b/.test(value);
  return asksForFuture && /\b(profit|loss|p\s*&\s*l)\b/.test(value);
}

export function wantsStockItemProfit(text: string, context: ChatTurn[] = []): boolean {
  if (isStockProfitQuestion(text) && !isStockRefinement(text)) {
    return true;
  }
  const earlier = context.filter((turn) => turn.role === "user").map((turn) => turn.content);
  for (let index = earlier.length - 1; index >= 0; index -= 1) {
    const turn = earlier[index];
    if (isStockProfitQuestion(turn) && !isStockRefinement(turn)) {
      return isStockProfitFollowUp(text) || isStockRefinement(text);
    }
    if (!continuesTopic(turn)) {
      return false;
    }
  }
  return false;
}

export function wantsPartyBreakdown(text: string): boolean {
  const value = text.toLowerCase();
  return (
    /\b(by|per|each)\s+(customer|customers|party|parties|client|clients|debtor|debtors)\b/.test(
      value
    ) ||
    /\b(customer|party|client)[-\s]?wise\b/.test(value) ||
    /\btop\s+(customers|parties|clients)\b/.test(value) ||
    (/\b(which|top)\b/.test(value) &&
      /\b(customer|customers|supplier|suppliers)\b/.test(value) &&
      /\b(sales|revenue|purchase|purchases|contribute)\b/.test(value))
  );
}
