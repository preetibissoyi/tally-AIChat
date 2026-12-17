import { describe, expect, it } from "vitest";
import { understandQuestion } from "../src/infrastructure/tally/intent";
import { getTallyFunctionTools } from "../src/infrastructure/tally/tools";
import {
  accountingSkillTool,
  buildAccountingPrompt,
  executeToolBatch,
  listSkillReferences,
  loadAccountingSkill,
  readSkillReference,
  suggestSkillReferences,
} from "../src/infrastructure/tally/skill-loader";

describe("Tally accounting skill", () => {
  it("loads the skill and every reference", () => {
    const skill = loadAccountingSkill();
    expect(skill.instructions).toMatch(/does not contain this company's figures/i);
    expect(listSkillReferences().map((reference) => reference.id).sort()).toEqual([
      "analysis",
      "cashflow",
      "examples",
      "fundamentals",
      "gst",
      "inventory",
      "outstanding",
      "reconciliation",
      "reports",
      "vouchers",
    ]);
    for (const reference of listSkillReferences()) {
      expect(reference.title.length).toBeGreaterThan(0);
      expect(reference.description.length).toBeGreaterThan(0);
      expect(reference.body.length).toBeGreaterThan(0);
    }
  });

  it("suggests references without hiding the rest of the catalog", () => {
    const suggestions = suggestSkillReferences(
      "November sales without gst and credit notes"
    ).map((reference) => reference.id);
    expect(suggestions).toContain("gst");
    expect(suggestions).toContain("vouchers");
    expect(listSkillReferences().map((reference) => reference.id)).toEqual(
      expect.arrayContaining(["inventory", "outstanding", "reports"])
    );
    expect(readSkillReference("inventory")).toMatch(/stock/i);
    expect(readSkillReference("missing")).toMatch(/Unknown accounting reference/);
  });

  it("keeps the original question and its credit-note condition", () => {
    const question = "November sales without gst and credit notes";
    const prompt = buildAccountingPrompt(question, "October sales");
    expect(prompt).toContain(question);
    expect(prompt).toMatch(/do not limit the question/i);
    expect(prompt).toMatch(/substitute for live Tally/i);
    expect(understandQuestion(question)).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
    });
    expect(
      understandQuestion("what about october", [{ role: "user", content: question }])
    ).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
    });
    expect(
      understandQuestion("without creditnote and gst", [{ role: "user", content: question }])
    ).toMatchObject({
      intents: ["sales"],
      excludeTax: true,
      returnTreatment: "net",
    });
  });

  it("executes a skill read and a Tally tool in one round", async () => {
    const tools = [...getTallyFunctionTools(), accountingSkillTool()].map((tool) => tool.name);
    expect(tools).toEqual([
      "query_tally",
      "tally_report",
      "tally_describe",
      "read_accounting_skill",
    ]);

    const tallyCalls: string[] = [];
    const outputs = await executeToolBatch(
      [
        {
          name: "read_accounting_skill",
          arguments: JSON.stringify({ reference: "reconciliation" }),
        },
        {
          name: "query_tally",
          arguments: JSON.stringify({ resource: "credit_notes", fromDate: "2026-09-01" }),
        },
      ],
      async (name) => {
        tallyCalls.push(name);
        return JSON.stringify({ ok: true, resource: "credit_notes", invented: false });
      }
    );

    expect(tallyCalls).toEqual(["query_tally"]);
    expect(outputs[0].tally).toBe(false);
    expect(outputs[0].output).toMatch(/Gross sales excluding GST/);
    expect(outputs[0].output).toMatch(/not a Tally figure|must come from a Tally tool/i);
    expect(outputs[1].tally).toBe(true);
    expect(outputs[1].output).toMatch(/credit_notes/);
  });

  it("combines concepts and keeps an unfamiliar question open", () => {
    const profitAndOutstanding = suggestSkillReferences(
      "October gross profit and customer outstanding"
    ).map((reference) => reference.id);
    expect(profitAndOutstanding).toEqual(expect.arrayContaining(["reports", "outstanding"]));

    const stockSold = suggestSkillReferences(
      "gross profit of the stocks we sold"
    ).map((reference) => reference.id);
    expect(stockSold).toContain("inventory");
    expect(stockSold).toContain("reports");

    const customerProfit = suggestSkillReferences(
      "customer wise profitability"
    ).map((reference) => reference.id);
    expect(customerProfit).toEqual(expect.arrayContaining(["analysis", "outstanding"]));

    const prompt = buildAccountingPrompt("how should a new depot be recorded");
    expect(prompt).toContain("cashflow:");
    expect(prompt).toContain("analysis:");
    expect(prompt).toMatch(/do not limit the question/i);
    expect(prompt).toContain("how should a new depot be recorded");
  });
});
