import Groq from "groq-sdk";
import { z } from "zod/v4";

export type ChatMessage = Groq.Chat.Completions.ChatCompletionMessageParam;
type Completion = Groq.Chat.Completions.ChatCompletion;

let client: Groq | undefined;

export function getGroq(): Groq | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  if (!client || client.apiKey !== apiKey) {
    client = new Groq({ apiKey, timeout: 60000, maxRetries: 0 });
  }
  return client;
}

export function textModel() {
  const model = process.env.GROQ_TEXT_MODEL?.trim() || "openai/gpt-oss-120b";
  if (model.startsWith("openai/gpt-oss-")) {
    return { model, reasoning_effort: "low" as const, include_reasoning: false };
  }
  return { model };
}

export function visionModel() {
  return { model: process.env.GROQ_VISION_MODEL?.trim() || "qwen/qwen3.8-27b" };
}

class InvalidCompletion extends Error {
  constructor(readonly stage: "completion" | "json" | "validation") {
    super("The provider returned an incomplete or invalid result.");
  }
}

export function completedText(response: Completion): string {
  const choice = response?.choices?.[0];
  const text = choice?.message?.content;
  if (choice?.finish_reason !== "stop" || typeof text !== "string" || !text.trim()) {
    throw new InvalidCompletion("completion");
  }
  return text.trim();
}

export async function generateObject<T extends z.ZodObject>(
  groq: Groq,
  schema: T,
  options: {
    name: string;
    messages: ChatMessage[];
    vision?: boolean;
    maxTokens?: number;
    temperature?: number;
  },
): Promise<z.infer<T>> {
  const { $schema, ...jsonSchema } = z.toJSONSchema(schema);
  const response = await groq.chat.completions.create({
    ...(options.vision ? visionModel() : textModel()),
    messages: options.messages,
    response_format: {
      type: "json_schema",
      json_schema: { name: options.name, strict: true, schema: jsonSchema },
    },
    max_completion_tokens: options.maxTokens ?? 3072,
    temperature: options.temperature ?? 0.7,
  });

  const raw = completedText(response);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidCompletion("json");
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new InvalidCompletion("validation");
  return result.data;
}

export function logGroqFailure(feature: string, error: unknown, model = textModel().model) {
  const apiError = error instanceof Groq.APIError ? error : undefined;
  const upstreamStatus = apiError?.status;
  const details = apiError?.error as { error?: { code?: unknown } } | undefined;
  const code = details?.error?.code;
  const timedOut = error instanceof Groq.APIConnectionTimeoutError || upstreamStatus === 408;
  const busy = upstreamStatus === 429 || upstreamStatus === 503;

  // Exception messages and provider responses can include private user content.
  console.error("[" + feature + "] error:", {
    stage: error instanceof InvalidCompletion ? error.stage : apiError ? "provider" : "application",
    model,
    upstreamStatus,
    modelUnavailable: code === "model_decommissioned" || code === "model_not_found",
    timedOut,
  });

  if (timedOut) return 504;
  if (busy) return 503;
  if (apiError || error instanceof InvalidCompletion) return 502;
  return 500;
}
