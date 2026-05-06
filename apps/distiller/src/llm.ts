import OpenAI from 'openai';

/**
 * Creates an OpenAI-compatible client configured for Baseten.
 */
export function createLLMClient() {
  const apiKey = process.env['BASETEN_API_KEY'];
  if (!apiKey) {
    throw new Error('BASETEN_API_KEY is not set in environment variables');
  }

  return new OpenAI({
    apiKey: apiKey,
    baseURL: 'https://inference.baseten.co/v1',
  });
}

export const DEFAULT_MODEL = 'openai/gpt-oss-120b';

/**
 * Simple wrapper for chat completions, optimized for the Distiller's streaming needs.
 */
export async function* streamCompletion(
  client: OpenAI,
  messages: OpenAI.Chat.ChatCompletionMessageParam[],
  options: Partial<OpenAI.Chat.ChatCompletionCreateParamsStreaming> = {}
) {
  const response = await client.chat.completions.create({
    model: DEFAULT_MODEL,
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
