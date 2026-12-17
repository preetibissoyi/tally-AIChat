export type ResolvedPeriod = {
  fromDate: string;
  toDate: string;
  label: string;
  financialYear?: string;
};

const MONTHS: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function formatRangeLabel(fromDate: string, toDate: string): string {
  const from = new Date(`${fromDate}T00:00:00`);
  const to = new Date(`${toDate}T00:00:00`);
  const sameMonth =
    from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth();
  if (sameMonth) {
    const month = from.toLocaleString("en-GB", { month: "long" });
    if (from.getDate() === 1 && to.getDate() === lastDayOfMonth(to.getFullYear(), to.getMonth())) {
      return `${month} ${to.getFullYear()}`;
    }
    return `${from.getDate()}–${to.getDate()} ${month} ${to.getFullYear()}`;
  }
  return `${fromDate} to ${toDate}`;
}

export function parseIndianFinancialYear(text: string): ResolvedPeriod | null {
  const normalized = text.replace(/[–—]/g, "-");
  const labeled = normalized.match(
    /(?:fy|financial\s*year)\s*(?:of\s*)?(20)?(\d{2})\s*-\s*(20)?(\d{2})/i
  );
  const bare = labeled
    ? null
    : normalized.match(/\b(20)(\d{2})\s*-\s*(20)?(\d{2})\b/);
  const match = labeled || bare;
  if (!match) {
    return null;
  }

  const startYear = Number(`${match[1] || "20"}${match[2]}`);
  const endYear = Number(`${match[3] || "20"}${match[4]}`);
  if (endYear !== startYear + 1) {
    return null;
  }
  const fromDate = `${startYear}-04-01`;
  const toDate = `${startYear + 1}-03-31`;
  return {
    fromDate,
    toDate,
    financialYear: `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`,
    label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
  };
}

function monthRange(
  year: number,
  month: number,
  today: Date,
  preferMonthToDate: boolean
): ResolvedPeriod {
  const isCurrentMonth =
    year === today.getFullYear() && month === today.getMonth();
  const endDay =
    isCurrentMonth && preferMonthToDate
      ? today.getDate()
      : lastDayOfMonth(year, month);
  const fromDate = `${year}-${pad(month + 1)}-01`;
  const toDate = `${year}-${pad(month + 1)}-${pad(endDay)}`;
  return {
    fromDate,
    toDate,
    label: formatRangeLabel(fromDate, toDate),
  };
}

const MONTH_PATTERN =
  "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";

export function isYearOnlyFollowUp(text: string): boolean {
  return /^\s*(?:fy\s*)?\d{4}(?:\s*[-–—]\s*(?:\d{2}|\d{4}))?\s*$/i.test(text.trim());
}

export function financialYearLabel(fromDate: string, toDate = fromDate): string {
  const start = fyStartYear(fromDate);
  const end = fyStartYear(toDate);
  if (start === end) {
    return `FY ${start}-${String(start + 1).slice(-2)}`;
  }
  return `FY ${start}-${String(start + 1).slice(-2)} to FY ${end}-${String(end + 1).slice(-2)}`;
}

function fyStartYear(isoDate: string): number {
  const date = new Date(`${isoDate}T00:00:00`);
  return date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
}

function monthPeriod(year: number, month: number, today: Date, explicitYear: boolean): ResolvedPeriod {
  const preferMonthToDate =
    !explicitYear || (year === today.getFullYear() && month === today.getMonth());
  return monthRange(year, month, today, preferMonthToDate);
}

function validDay(year: number, month: number, day: number): boolean {
  return day >= 1 && day <= lastDayOfMonth(year, month);
}

export function parseExplicitRange(text: string): ResolvedPeriod | null {
  const iso = text.match(
    /\b(20\d{2}-\d{2}-\d{2})\b\s*(?:to|through|until|-)\s*(20\d{2}-\d{2}-\d{2})\b/i
  );
  if (iso) {
    const from = new Date(`${iso[1]}T00:00:00`);
    const to = new Date(`${iso[2]}T00:00:00`);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      return null;
    }
    return {
      fromDate: iso[1],
      toDate: iso[2],
      label: formatRangeLabel(iso[1], iso[2]),
      financialYear: financialYearLabel(iso[1], iso[2]),
    };
  }

  const named = text.match(
    new RegExp(
      `\\b(?:from\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\s*(20\\d{2})?\\s+(?:to|through|until|-)\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\s*(20\\d{2})?`,
      "i"
    )
  );
  if (!named || (!named[3] && !named[6])) {
    return null;
  }
  const startMonth = MONTHS[named[2].toLowerCase()];
  const endMonth = MONTHS[named[5].toLowerCase()];
  let startYear = named[3] ? Number(named[3]) : Number(named[6]);
  let endYear = named[6] ? Number(named[6]) : Number(named[3]);
  if (!named[3]) {
    startYear = startMonth <= endMonth ? endYear : endYear - 1;
  } else if (!named[6]) {
    endYear = endMonth >= startMonth ? startYear : startYear + 1;
  }
  const startDay = Number(named[1]);
  const endDay = Number(named[4]);
  if (!validDay(startYear, startMonth, startDay) || !validDay(endYear, endMonth, endDay)) {
    return null;
  }
  const fromDate = `${startYear}-${pad(startMonth + 1)}-${pad(startDay)}`;
  const toDate = `${endYear}-${pad(endMonth + 1)}-${pad(endDay)}`;
  if (fromDate > toDate) {
    return null;
  }
  return {
    fromDate,
    toDate,
    label: formatRangeLabel(fromDate, toDate),
    financialYear: financialYearLabel(fromDate, toDate),
  };
}

export function resolvePeriodComparison(
  text: string,
  today = new Date()
): [ResolvedPeriod, ResolvedPeriod] | null {
  if (!/\b(compare|comparison|between|versus|vs\.?)\b/i.test(text)) {
    return null;
  }
  const matches = [
    ...text.matchAll(new RegExp(`\\b(${MONTH_PATTERN})\\b(?:\\s+(20\\d{2}))?`, "gi")),
  ];
  if (matches.length < 2) {
    return null;
  }
  const first = monthPeriod(
    matches[0][2] ? Number(matches[0][2]) : today.getFullYear(),
    MONTHS[matches[0][1].toLowerCase()],
    today,
    Boolean(matches[0][2])
  );
  const second = monthPeriod(
    matches[1][2] ? Number(matches[1][2]) : today.getFullYear(),
    MONTHS[matches[1][1].toLowerCase()],
    today,
    Boolean(matches[1][2])
  );
  return [first, second];
}

export function clarifyAmbiguousPeriod(text: string, today = new Date()): string | null {
  if (parseIndianFinancialYear(text) || parseExplicitRange(text)) {
    return null;
  }
  const hasMonthName = new RegExp(`\\b(?:${MONTH_PATTERN})\\b`, "i").test(text);
  if (
    !hasMonthName &&
    /\b(?:last|previous|this|current)\s+(?:month|financial\s+year|year)\b/i.test(text)
  ) {
    return null;
  }
  if (/\bfinancial\s+year\b/i.test(text) && !parseIndianFinancialYear(text)) {
    return "Which financial year should I use?";
  }
  const ranged = new RegExp(
    `\\b(?:from\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_PATTERN})\\b[\\s\\S]{0,40}\\b(?:to|through|until)\\b`,
    "i"
  );
  if (ranged.test(text) && !parseExplicitRange(text)) {
    return "I could not read that date range. Please give the start and end as a day, month, and year.";
  }
  const matches = [
    ...text.matchAll(new RegExp(`\\b(${MONTH_PATTERN})\\b(?:\\s+(20\\d{2}))?`, "gi")),
  ];
  for (const match of matches) {
    if (match[2]) {
      continue;
    }
    const month = MONTHS[match[1].toLowerCase()];
    const start = new Date(today.getFullYear(), month, 1);
    if (start <= today) {
      continue;
    }
    const name = start.toLocaleString("en-GB", { month: "long" });
    return `${name} ${today.getFullYear()} has not started. ${name} can also mean ${today.getFullYear() - 1}. Which period should I use?`;
  }
  return null;
}

export function resolvePeriod(
  text: string,
  today = new Date(),
  previousUserText = ""
): ResolvedPeriod | null {
  const combined = `${previousUserText} ${text}`.trim();
  const range = parseExplicitRange(text);
  if (range) {
    return range;
  }

  const fy = parseIndianFinancialYear(combined);
  if (fy) {
    return fy;
  }

  if (isYearOnlyFollowUp(text) && previousUserText) {
    return resolvePeriod(`${previousUserText} ${text}`, today, "");
  }

  if (/\b(?:last|previous)\s+month\b/i.test(combined)) {
    const last = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    return monthRange(last.getFullYear(), last.getMonth(), today, false);
  }

  if (/\b(?:last|previous)\s+financial\s+year\b/i.test(combined)) {
    const currentStart = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
    const startYear = currentStart - 1;
    const fromDate = `${startYear}-04-01`;
    const toDate = `${startYear + 1}-03-31`;
    return {
      fromDate,
      toDate,
      financialYear: `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`,
      label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
    };
  }

  const monthMatch = combined.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b(?:\s+(\d{4}))?/i
  );
  if (monthMatch) {
    const month = MONTHS[monthMatch[1].toLowerCase()];
    const year = monthMatch[2]
      ? Number(monthMatch[2])
      : today.getMonth() === month
        ? today.getFullYear()
        : today.getFullYear();
    const explicitYear = Boolean(monthMatch[2]);
    const preferMtd = !explicitYear || (year === today.getFullYear() && month === today.getMonth());
    return monthRange(year, month, today, preferMtd);
  }

  if (/\bthis\s+month\b|\bcurrent\s+month\b/i.test(combined)) {
    return monthRange(today.getFullYear(), today.getMonth(), today, true);
  }

  if (/\bthis\s+year\b|\bcurrent\s+year\b|\b(?:this|current)\s+financial\s+year\b/i.test(combined)) {
    const fyStartYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
    return {
      fromDate: `${fyStartYear}-04-01`,
      toDate: isoDate(today),
      financialYear: `${String(fyStartYear).slice(-2)}-${String(fyStartYear + 1).slice(-2)}`,
      label: `1 April ${fyStartYear} to ${formatRangeLabel(isoDate(today), isoDate(today))}`,
    };
  }

  return null;
}

export function resolvePeriodInConversation(
  message: string,
  previous = "",
  today = new Date()
): ResolvedPeriod | null {
  return (
    resolvePeriod(message, today) ||
    (isYearOnlyFollowUp(message) ? resolvePeriod(message, today, previous) : null) ||
    resolvePeriod(previous, today)
  );
}

export function previousCalendarMonth(period: ResolvedPeriod): ResolvedPeriod {
  const from = new Date(`${period.fromDate}T00:00:00`);
  const prev = new Date(from.getFullYear(), from.getMonth() - 1, 1);
  const last = new Date(prev.getFullYear(), prev.getMonth() + 1, 0);
  const fromDate = isoDate(prev);
  const toDate = isoDate(last);
  return {
    fromDate,
    toDate,
    label: formatRangeLabel(fromDate, toDate),
  };
}

export function defaultPeriod(today = new Date()): ResolvedPeriod {
  return monthRange(today.getFullYear(), today.getMonth(), today, true);
}
