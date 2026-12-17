import { describe, expect, it } from "vitest";
import { selectChatModel } from "../src/infrastructure/openai/openai.service";
import { executeToolBatch } from "../src/infrastructure/tally/skill-loader";

describe("response speed", () => {
  it("runs independent Tally tool calls together", async () => {
    const started = Date.now();
    const outputs = await executeToolBatch(
      [
        { name: "query_tally", arguments: JSON.stringify({ resource: "sales" }) },
        { name: "tally_report", arguments: JSON.stringify({ report: "profit_and_loss" }) },
      ],
      async (name) => {
        await new Promise((resolve) => setTimeout(resolve, 180));
        return JSON.stringify({ ok: true, name });
      }
    );
    const elapsed = Date.now() - started;
    expect(outputs.map((item) => item.name)).toEqual(["query_tally", "tally_report"]);
    expect(elapsed).toBeLessThan(320);
  });

  it("keeps the stronger model for analysis and the fast model for a plain lookup", () => {
    const previous = process.env.OPENAI_FAST_MODEL;
    const strong = process.env.OPENAI_MODEL;
    process.env.OPENAI_MODEL = "strong-model";
    process.env.OPENAI_FAST_MODEL = "fast-model";
    try {
      expect(selectChatModel("total sales for October")).toBe("fast-model");
      expect(selectChatModel("why did gross profit fall in October")).toBe("strong-model");
    } finally {
      if (previous === undefined) delete process.env.OPENAI_FAST_MODEL;
      else process.env.OPENAI_FAST_MODEL = previous;
      if (strong === undefined) delete process.env.OPENAI_MODEL;
      else process.env.OPENAI_MODEL = strong;
    }
  });
});
