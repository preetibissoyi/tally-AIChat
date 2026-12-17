import OpenAI from "openai";
import type { EasyInputMessage } from "openai/resources/responses/responses";
import { splitAttachments } from "../../modules/chat/attachments";
import {
  buildDocumentPrompt,
  type ProcessedAttachment,
} from "../../modules/chat/file.processor";
import {
  rethrowAbort,
  runAccountingAgent,
} from "../tally/accounting-agent";
import { isTallyReady } from "../tally/connector";
import { tryDirectTallyAnswer } from "../tally/direct-answer";
import { wantsProfitForecast, wantsStockItemProfit, type ChatTurn } from "../tally/intent";
import { accountingSkillTool, compactAccountingPrompt, executeToolBatch } from "../tally/skill-loader";
import {
  getTallyFunctionTools,
  TALLY_INSTRUCTIONS,
} from "../tally/tools";

const MAX_TALLY_TOOL_ROUNDS = 4;

const COMPLEX_QUESTION =
  /\b(why|explain|analy[sz]|compare|versus|\bvs\b|forecast|predict|project|reconcil|ratio|break\s*down|what changed|increas|decreas|drop)\b/i;

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "APIUserAbortError");
}

export function selectChatModel(message: string, context: ChatTurn[] = []): string {
  const strong = getChatModel();
  const fast = process.env.OPENAI_FAST_MODEL?.trim() || strong;
  const earlier = context
    .filter((turn) => turn.role === "user")
    .slice(-2)
    .map((turn) => turn.content)
    .join("\n");
  const text = `${earlier}\n${message}`;
  if (
    fast !== strong &&
    (COMPLEX_QUESTION.test(text) ||
      wantsProfitForecast(text) ||
      wantsStockItemProfit(message, context))
  ) {
    return strong;
  }
  return fast;
}

function modelHistory(context: ChatTurn[]): EasyInputMessage[] {
  return context.slice(-8).map((turn) => ({
    role: turn.role,
    content: turn.content.slice(0, 800),
  }));
}

function getOpenAIClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set. Add it to src/.env");
  }

  return new OpenAI({ apiKey });
}

export function getChatModel(): string {
  return process.env.OPENAI_MODEL?.trim() || "gpt-6.1-sol";
}

export function getVisionModel(): string {
  return process.env.OPENAI_VISION_MODEL?.trim() || getChatModel();
}

function conversationInput(
  prompt: string,
  images: ProcessedAttachment[],
  context: ChatTurn[]
): EasyInputMessage[] {
  const history = modelHistory(context);

  if (images.length === 0) {
    return [...history, { role: "user", content: prompt }];
  }

  return [
    ...history,
    {
      role: "user",
      content: [
        { type: "input_text", text: prompt },
        ...images.map((file) => ({
          type: "input_image" as const,
          detail: "auto" as const,
          image_url: file.imageDataUrl as string,
        })),
      ],
    },
  ];
}

async function completeResponse(
  openai: OpenAI,
  input: EasyInputMessage[],
  model: string,
  useTally: boolean,
  signal?: AbortSignal,
  onDelta?: (text: string) => void
): Promise<string> {
  const requestOptions = signal ? { signal } : undefined;
  const tools = useTally ? [...getTallyFunctionTools(), accountingSkillTool()] : undefined;
  const skillPrompt = useTally ? `\n\n${compactAccountingPrompt("")}` : "";
  const generateStarted = Date.now();

  let response = await openai.responses.create(
    {
      model,
      instructions: useTally ? `${TALLY_INSTRUCTIONS}${skillPrompt}` : undefined,
      input,
      tools,
    },
    requestOptions
  );

  if (!useTally || !tools) {
    console.log(`[tally-chat] openai ${Date.now() - generateStarted}ms`);
    onDelta?.(response.output_text);
    return response.output_text;
  }

  for (let round = 0; round < MAX_TALLY_TOOL_ROUNDS; round += 1) {
    const calls = response.output.filter(
      (item) => item.type === "function_call"
    );
    if (calls.length === 0) {
      console.log(`[tally-chat] openai ${Date.now() - generateStarted}ms`);
      onDelta?.(response.output_text);
      return response.output_text;
    }

    const mcpStarted = Date.now();
    const batch = await executeToolBatch(
      calls.map((call) => ({ name: call.name, arguments: call.arguments }))
    );
    const outputs = calls.map((call, index) => ({
      type: "function_call_output" as const,
      call_id: call.call_id,
      output: batch[index].output,
    }));
    console.log(
      `[tally-chat] mcp ${Date.now() - mcpStarted}ms tool=${calls.map((call) => call.name).join(",")}`
    );

    response = await openai.responses.create(
      {
        model,
        instructions: `${TALLY_INSTRUCTIONS}${skillPrompt}`,
        previous_response_id: response.id,
        input: outputs,
        tools,
      },
      requestOptions
    );
  }

  console.log(`[tally-chat] openai ${Date.now() - generateStarted}ms`);
  const reply =
    response.output_text ||
    "I reached the Tally lookup limit. Ask a narrower question, such as one party or a shorter date range.";
  onDelta?.(reply);
  return reply;
}

export async function generateOpenAIResponse(
  message: string,
  attachments: ProcessedAttachment[] = [],
  signal?: AbortSignal,
  options?: {
    useTally?: boolean;
    context?: ChatTurn[];
    conversationId?: string;
    onStatus?: (text: string) => void;
    onDelta?: (text: string) => void;
  }
): Promise<string> {
  const started = Date.now();
  const openai = getOpenAIClient();
  const { documents, images } = splitAttachments(attachments);
  const prompt = buildDocumentPrompt(message, documents);
  const useTally = Boolean(options?.useTally) && (await isTallyReady());
  const context = options?.context ?? [];
  const model = images.length > 0 ? getVisionModel() : selectChatModel(message, context);

  if (useTally && images.length === 0) {
    options?.onStatus?.("Checking your Tally books");
    const direct = await tryDirectTallyAnswer(
      message,
      context,
      signal,
      options?.conversationId
    );
    if (direct) {
      options?.onDelta?.(direct.reply);
      console.log(`[tally-chat] route direct ${Date.now() - started}ms`);
      return direct.reply;
    }

    try {
      const agent = await runAccountingAgent({
        openai,
        model,
        message,
        context,
        signal,
        onDelta: options?.onDelta,
      });
      if (agent?.verified || (agent?.reply && !/₹/.test(agent.reply))) {
        console.log(
          `[tally-chat] route agent ${Date.now() - started}ms model=${model} verified=${agent.verified}`
        );
        return agent.reply;
      }
      console.log("[tally-chat] agent reply was not verified");
    } catch (error) {
      rethrowAbort(error);
      if (isAbortError(error)) {
        throw error;
      }
      console.log("[tally-chat] agent failed");
    }
  }

  const reply = await completeResponse(
    openai,
    conversationInput(prompt, images, context),
    model,
    useTally,
    signal,
    options?.onDelta
  );
  console.log(`[tally-chat] route model ${Date.now() - started}ms model=${model}`);
  return reply;
}

export const generateAIResponse = generateOpenAIResponse;
