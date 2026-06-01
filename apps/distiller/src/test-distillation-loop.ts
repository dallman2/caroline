import './env';
import { createLLMClient } from './llm';
import { WHITEBOARD_TOOLS, applyToolCall as executeToolCall } from '@caroline/shared/node';
import type { ToolCallArgs } from '@caroline/shared/node';
import { constructDistillerContext } from './context';
import { WhiteboardDoc } from '@caroline/shared';
import { logger } from '@caroline/shared';

async function main() {
  logger.info('🚀 Starting Integrated Distillation Loop Smoke Test...');

  // 1. Initial State
  const doc: WhiteboardDoc = {
    records: {},
    meta: { lobbyId: 'test-lobby', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  };

  // 2. Mock Transcript
  const transcripts = [
    { userId: 'user:1', content: 'We should really focus on the mobile experience first.', timestamp: new Date().toISOString() },
    { userId: 'user:2', content: 'Agreed. Let\'s create a task to audit the current responsive design.', timestamp: new Date().toISOString() }
  ];

  try {
    const client = createLLMClient();
    const messages = constructDistillerContext(doc, transcripts);

    logger.info('Sending context to Baseten...', { messageCount: messages.length });

    const response = await client.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      messages,
      tools: WHITEBOARD_TOOLS,
      tool_choice: 'auto',
    });

    const toolCalls = response.choices[0]?.message.tool_calls;

    if (!toolCalls || toolCalls.length === 0) {
      logger.warn('LLM did not return any tool calls. Perhaps the content wasn\'t "distillable"?');
      return;
    }

    logger.info(`Received ${toolCalls.length} tool calls from LLM.`);

    for (const call of toolCalls) {
      const fn = (call as unknown as Record<string, unknown>).function as Record<string, unknown>;
      const name = fn.name as string;
      const args = JSON.parse(fn.arguments as string);
      
      logger.info(`Executing tool: ${name}`, { args });
      executeToolCall(doc, name, args as unknown as ToolCallArgs);
    }

    // 3. Validation
    const recordCount = Object.keys(doc.records).length;
    logger.info(`Final document state has ${recordCount} records.`);

    if (recordCount > 0) {
      logger.info('✅ Integrated Smoke Test PASSED!');
      console.log('Final Document Records:', JSON.stringify(doc.records, null, 2));
    } else {
      logger.error('❌ Integrated Smoke Test FAILED: Document remained empty.');
      process.exit(1);
    }

  } catch (error) {
    logger.error('Unexpected error in Integrated Smoke Test', { error: error as Error });
    process.exit(1);
  }
}

main();
