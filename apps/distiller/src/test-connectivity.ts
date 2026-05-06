import './env';
import { createLLMClient, streamCompletion } from './llm';
import { logger } from '@caroline/shared';

async function main() {
  logger.info('Starting Baseten connectivity smoke test...');

  try {
    const client = createLLMClient();
    
    logger.info('1. Testing simple token stream...');
    const stream = streamCompletion(client, [
      { role: 'user', content: 'Say "Hello, Caroline!" and nothing else.' }
    ]);

    let fullContent = '';
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      fullContent += content;
      process.stdout.write(content);
    }
    process.stdout.write('\n');

    if (fullContent.trim().includes('Hello, Caroline!')) {
      logger.info('✅ Simple token stream successful.');
    } else {
      logger.error('❌ Simple token stream failed or returned unexpected content.', { content: fullContent });
    }

    logger.info('2. Testing tool call emission (Proof-of-Concept)...');
    const toolStream = await client.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      messages: [
        { role: 'system', content: 'You are a whiteboard assistant. Use the provided tools to help the user.' },
        { role: 'user', content: 'Create a node with the text "Brainstorming Session".' }
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'create_node',
            description: 'Creates a new node on the whiteboard.',
            parameters: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                type: { type: 'string', enum: ['summary', 'action_item', 'concept'] }
              },
              required: ['text']
            }
          }
        }
      ],
      tool_choice: 'auto',
      stream: true
    });

    let hasToolCall = false;
    for await (const chunk of toolStream) {
      const toolCalls = chunk.choices[0]?.delta?.tool_calls;
      if (toolCalls && toolCalls.length > 0) {
        hasToolCall = true;
        logger.info('Found tool call delta:', { toolCall: toolCalls[0] });
      }
    }

    if (hasToolCall) {
      logger.info('✅ Tool call emission successful.');
    } else {
      logger.warn('⚠️ Tool call emission failed (no tool calls detected in stream). Check model capabilities.');
    }

  } catch (error) {
    logger.error('Unexpected error during connectivity test', { error: error as Error });
    process.exit(1);
  }
}

main();
