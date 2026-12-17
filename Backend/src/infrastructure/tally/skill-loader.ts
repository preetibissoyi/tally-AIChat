import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { FunctionTool } from "openai/resources/responses/responses";
import { executeTallyTool } from "./tools";

function skillDirectory(): string {
  const candidates = [
    path.join(__dirname, "skills", "tally-accounting-expert"),
    path.join(process.cwd(), "src/infrastructure/tally/skills/tally-accounting-expert"),
    path.join(process.cwd(), "Backend/src/infrastructure/tally/skills/tally-accounting-expert"),
  ];
  return candidates.find((dir) => existsSync(path.join(dir, "SKILL.md"))) ?? candidates[0];
}

export type SkillReference = {
  id: string;
  title: string;
  description: string;
  topics: string;
  body: string;
};

type SkillFile = {
  meta: Record<string, string>;
  body: string;
};

function parseSkillFile(raw: string): SkillFile {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  const meta: Record<string, string> = {};
  if (!match) {
    return { meta, body: raw.trim() };
  }
  for (const line of match[1].split(/\r?\n/)) {
    const split = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (split) {
      meta[split[1]] = split[2].trim();
    }
  }
  return { meta, body: match[2].trim() };
}

let cached: { instructions: string; references: SkillReference[] } | null = null;

export function loadAccountingSkill(): { instructions: string; references: SkillReference[] } {
  if (cached) {
    return cached;
  }
  const skillDir = skillDirectory();
  const skill = parseSkillFile(readFileSync(path.join(skillDir, "SKILL.md"), "utf8"));
  const references = readdirSync(skillDir)
    .filter((name) => name.endsWith(".md") && name !== "SKILL.md")
    .sort()
    .map((name) => {
      const file = parseSkillFile(readFileSync(path.join(skillDir, name), "utf8"));
      return {
        id: file.meta.id || name.replace(/\.md$/, ""),
        title: file.meta.title || name,
        description: file.meta.description || "",
        topics: file.meta.topics || "",
        body: file.body,
      };
    });
  cached = { instructions: skill.body, references };
  return cached;
}

export function listSkillReferences(): SkillReference[] {
  return loadAccountingSkill().references;
}

export function skillCatalogText(): string {
  const skill = loadAccountingSkill();
  const lines = skill.references.map(
    (reference) => `- ${reference.id}: ${reference.description}`
  );
  return `${skill.instructions}\n\nReference catalog:\n${lines.join("\n")}`;
}

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 2)
  );
}

export function suggestSkillReferences(question: string, previous = ""): SkillReference[] {
  const words = tokens(`${question}\n${previous}`);
  return listSkillReferences()
    .map((reference) => {
      const haystack = tokens(
        `${reference.id} ${reference.title} ${reference.description} ${reference.topics}`
      );
      let score = 0;
      for (const word of words) {
        if (haystack.has(word)) {
          score += 1;
        }
      }
      return { reference, score };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.reference.id.localeCompare(right.reference.id))
    .map((item) => item.reference);
}

export function readSkillReference(id: string): string {
  const reference = listSkillReferences().find((item) => item.id === id);
  if (!reference) {
    const known = listSkillReferences().map((item) => item.id).join(", ");
    return `Unknown accounting reference "${id}". Known references: ${known}. This text is not a Tally figure.`;
  }
  return `${reference.title}\n\n${reference.body}\n\nThis reference is accounting method only. Company figures must come from a Tally tool.`;
}

export function compactAccountingPrompt(message: string, previous = ""): string {
  const suggestions = suggestSkillReferences(message, previous).slice(0, 2);
  const catalog = listSkillReferences()
    .map((reference) => `${reference.id}: ${reference.description}`)
    .join("\n");
  const closest = suggestions.length
    ? `Closest references: ${suggestions.map((reference) => reference.id).join(", ")}.`
    : "";
  return [
    "Accounting method references. These are not company figures.",
    catalog,
    closest,
    "Call read_accounting_skill only when the method is unclear. Amounts come from Tally tools.",
    "Honor the month, GST, and credit-note wording in the question.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildAccountingPrompt(message: string, previous = ""): string {
  const suggestions = suggestSkillReferences(message, previous).slice(0, 4);
  const suggestionText = suggestions.length
    ? suggestions.map((reference) => reference.id).join(", ")
    : "none";
  return [
    skillCatalogText(),
    `Suggested references for this wording: ${suggestionText}.`,
    "Suggestions do not limit the question. Read any reference with read_accounting_skill.",
    `User question: ${message}`,
    "The user question is unchanged. Honor every month, GST, credit-note, and party condition in it.",
    "Do not use this skill as a substitute for live Tally data.",
  ].join("\n");
}

export function accountingSkillTool(): FunctionTool {
  const ids = listSkillReferences().map((reference) => reference.id);
  return {
    type: "function",
    name: "read_accounting_skill",
    description:
      "Read one Tally accounting reference for method only. It does not return company figures. Use query_tally or tally_report for amounts.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        reference: {
          type: "string",
          enum: ids,
          description: "Reference id from the accounting skill catalog.",
        },
      },
      required: ["reference"],
      additionalProperties: false,
    },
  };
}

export function accountingTools(): FunctionTool[] {
  return [accountingSkillTool()];
}

export type ToolCallInput = {
  name: string;
  arguments: string;
};

export type ToolCallOutput = {
  name: string;
  tally: boolean;
  output: string;
};

export async function executeToolBatch(
  calls: ToolCallInput[],
  tally: (name: string, rawArguments: string) => Promise<string> = executeTallyTool
): Promise<ToolCallOutput[]> {
  return Promise.all(
    calls.map(async (call) => {
      if (call.name === "read_accounting_skill") {
        let reference = "";
        try {
          reference = String(JSON.parse(call.arguments).reference || "");
        } catch {
          reference = "";
        }
        return {
          name: call.name,
          tally: false,
          output: readSkillReference(reference),
        };
      }
      return {
        name: call.name,
        tally: true,
        output: await tally(call.name, call.arguments),
      };
    })
  );
}
