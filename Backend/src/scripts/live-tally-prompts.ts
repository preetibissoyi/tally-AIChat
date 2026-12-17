import "../config/env";
import { tryDirectTallyAnswer } from "../infrastructure/tally/direct-answer";
import { isTallyReady } from "../infrastructure/tally/connector";

const prompts = [
  "What is our current company name?",
  "Give me this month's profit.",
  "Give me October 2026 profit.",
  "What were our sales this month?",
  "Show last month's purchases.",
  "Give me net profit for FY 2026–27.",
  "Show customer outstanding balances.",
];

async function main(): Promise<void> {
  if (!(await isTallyReady())) {
    console.error("LIVE_TALLY_SKIP tally connector is not ready");
    process.exitCode = 2;
    return;
  }

  for (const prompt of prompts) {
    const started = Date.now();
    const result = await tryDirectTallyAnswer(prompt);
    const ms = Date.now() - started;
    const preview = (result?.reply || "(no direct answer)").slice(0, 240).replace(/\s+/g, " ");
    console.log(`LIVE_TALLY_PROMPT\t${ms}ms\t${JSON.stringify(prompt)}\t${preview}`);
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
