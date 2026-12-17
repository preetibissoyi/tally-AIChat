import {
  formatInr,
  type TallyAnswerFacts,
} from "./format-report";

export type MonthWindow = {
  fromDate: string;
  toDate: string;
  label: string;
};

export type ForecastTarget = {
  months: number;
  label: string;
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function monthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

export function completedMonths(today: Date, count = 3): MonthWindow[] {
  const windows: MonthWindow[] = [];
  for (let offset = count; offset >= 1; offset -= 1) {
    const start = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    const end = new Date(today.getFullYear(), today.getMonth() - offset + 1, 0);
    windows.push({
      fromDate: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`,
      toDate: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`,
      label: monthLabel(start.getFullYear(), start.getMonth()),
    });
  }
  return windows;
}

export function forecastTarget(text: string, today: Date): ForecastTarget {
  if (/\b(next|coming|upcoming)\s+year\b/i.test(text) || /\bnext\s+12\s+months\b/i.test(text)) {
    return { months: 12, label: "the next 12 months" };
  }
  if (/\b(next|coming|upcoming)\s+quarter\b/i.test(text)) {
    const nextQuarterStart = Math.floor(today.getMonth() / 3) * 3 + 3;
    const start = new Date(today.getFullYear(), nextQuarterStart, 1);
    const end = new Date(today.getFullYear(), nextQuarterStart + 3, 0);
    return {
      months: 3,
      label: `${monthLabel(start.getFullYear(), start.getMonth())} to ${monthLabel(end.getFullYear(), end.getMonth())}`,
    };
  }
  const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  return { months: 1, label: monthLabel(next.getFullYear(), next.getMonth()) };
}

export function forecastFromMonthlyProfits(amounts: number[], months: number): number {
  const average = amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length;
  return Math.round(average * months * 100) / 100;
}

function describedAmount(amount: number): { label: string; text: string } {
  const loss = amount < 0;
  return {
    label: loss ? "Net loss" : "Net profit",
    text: formatInr(Math.abs(amount)),
  };
}

export function buildProfitForecastAnswer(input: {
  company: string;
  months: Array<{ label: string; amount: number }>;
  target: ForecastTarget;
}): { reply: string; facts: TallyAnswerFacts | null } {
  const { company, months, target } = input;
  if (months.length < 2) {
    return {
      reply: [
        `Company: ${company}`,
        "A future profit figure was not calculated.",
        "Tally returned net profit for fewer than two completed months, so there is no average to extend.",
        "No forecast was invented.",
      ].join("\n"),
      facts: null,
    };
  }

  const forecast = forecastFromMonthlyProfits(
    months.map((month) => month.amount),
    target.months
  );
  const forecastAmount = describedAmount(forecast);
  const rows = months.map((month) => {
    const described = describedAmount(month.amount);
    return {
      label: `${month.label} ${described.label}`,
      amount: described.text,
      note: "Tally Profit & Loss net profit for this completed month.",
    };
  });
  rows.push({
    label: `${forecastAmount.label} forecast for ${target.label}`,
    amount: forecastAmount.text,
    note: "Forecast. This is the average of the Tally months above, extended over this period. It is not a Tally figure and is not a guaranteed result.",
  });
  const allowedAmounts = rows.map((row) => row.amount);
  const meaning =
    "The monthly amounts are Tally net profit. The forecast repeats their average and is not a figure exported by Tally.";

  const reply = [
    `Company: ${company}`,
    "Tally net profit for the last completed months:",
    ...months.map((month) => {
      const described = describedAmount(month.amount);
      return `- ${month.label}: ${described.label} ${described.text}`;
    }),
    `Forecast for ${target.label}: ${forecastAmount.label} ${forecastAmount.text}`,
    "The forecast is the average of those Tally months. It is not a Tally report and is not a guaranteed result.",
  ].join("\n");

  return {
    reply,
    facts: {
      company,
      period: target.label,
      intent: "profit_forecast",
      requested: { excludeGst: false, byParty: false },
      meaning,
      rows,
      unavailable: null,
      mustQuote: allowedAmounts,
      allowedAmounts,
    },
  };
}
