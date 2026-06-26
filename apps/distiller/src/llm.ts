import OpenAI from 'openai';

/**
 * Creates an OpenAI-compatible client configured via DISTILLER_PROVIDER env var.
 *
 * Supported providers:
 *   deepseek — DeepSeek V4-Flash (default, ~98% cache discount for multi-round)
 *   baseten  — Baseten (legacy, gpt-oss-120b)
 */
const PROVIDER_CONFIG: Record<string, { baseURL: string; envKey: string; defaultModel: string }> = {
  deepseek: {
    baseURL: 'https://api.deepseek.com',
    envKey: 'DEEPSEEK_API_KEY',
    defaultModel: 'deepseek-v4-flash',
  },
  baseten: {
    baseURL: 'https://inference.baseten.co/v1',
    envKey: 'BASETEN_API_KEY',
    defaultModel: 'openai/gpt-oss-120b',
  },
};

export function createLLMClient() {
  const provider = process.env['DISTILLER_PROVIDER'] || 'deepseek';
  const config = PROVIDER_CONFIG[provider];
  if (!config) {
    throw new Error(`Unknown DISTILLER_PROVIDER: ${provider}. Valid options: ${Object.keys(PROVIDER_CONFIG).join(', ')}`);
  }

  const apiKey = process.env[config.envKey];
  if (!apiKey) {
    throw new Error(`${config.envKey} is not set in environment variables`);
  }

  return new OpenAI({
    apiKey: apiKey,
    baseURL: config.baseURL,
  });
}

export function getDefaultModel(): string {
  const provider = process.env['DISTILLER_PROVIDER'] || 'deepseek';
  return PROVIDER_CONFIG[provider]?.defaultModel || 'deepseek-v4-flash';
}

/**
 * DeepSeek-specific extension to the OpenAI Chat Completions params.
 * DeepSeek adds a `thinking` field (not in the openai typings) that controls
 * the model's reasoning mode. This interface is the typed boundary for that
 * third-party API extension — used instead of `as any` at call sites.
 */
export interface DeepSeekChatCompletionCreateParams extends OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming {
  thinking?: { type: 'enabled' | 'disabled' };
}

/**
 * Type guard for the DeepSeek provider — only DeepSeek accepts the `thinking` field.
 */
export function isDeepSeekProvider(): boolean {
  return (process.env['DISTILLER_PROVIDER'] || 'deepseek') === 'deepseek';
}

/**
 * Simple wrapper for chat completions, optimized for the Distiller's streaming needs.
 */
export async function* streamCompletion(
  client: OpenAI,
  messages: OpenAI.Chat.ChatCompletionMessageParam[],
  options: Partial<OpenAI.Chat.ChatCompletionCreateParamsStreaming> = {}
) {
  const response = await client.chat.completions.create({
    model: getDefaultModel(),
    messages,
    stream: true,
    stream_options: {
      include_usage: true,
    },
    temperature: 0.1, // Lower temperature for more structural consistency in distillation
    ...options,
  } as OpenAI.Chat.ChatCompletionCreateParamsStreaming);

  for await (const chunk of response) {
    yield chunk;
  }
}
