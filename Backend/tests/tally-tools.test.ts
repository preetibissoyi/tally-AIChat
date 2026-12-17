import { describe, expect, it } from "vitest";
import {
  getTallyFunctionTools,
  stringifyTallyResult,
  TALLY_INSTRUCTIONS,
} from "../src/infrastructure/tally/tools";

describe("chatbot Tally tools", () => {
  it("exposes query, report, and describe tools for the chat model", () => {
    const names = getTallyFunctionTools().map((tool) => tool.name);
    expect(names).toEqual(["query_tally", "tally_report", "tally_describe"]);
  });

  it("requires a resource or report name", () => {
    const tools = getTallyFunctionTools();
    const query = tools.find((tool) => tool.name === "query_tally");
    const report = tools.find((tool) => tool.name === "tally_report");
    expect(query?.parameters).toMatchObject({ required: ["resource"] });
    expect(report?.parameters).toMatchObject({ required: ["report"] });
  });

  it("tells the model not to invent Tally figures", () => {
    expect(TALLY_INSTRUCTIONS).toMatch(/Never invent/i);
  });

  it("truncates large record pages instead of sending huge payloads", () => {
    const records = Array.from({ length: 400 }, (_, index) => ({
      name: `Row ${index}`,
      note: "x".repeat(800),
    }));
    const text = stringifyTallyResult({ records, ok: true });
    expect(text.length).toBeLessThan(120_000);
    expect(text).toContain("truncated");
  });
});
