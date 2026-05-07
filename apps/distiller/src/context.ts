import { WhiteboardDoc } from '@caroline/shared/schemas/automerge';
import { serializeWhiteboard } from './serializer';
import { OpenAI } from 'openai';

/**
 * Manages the construction of the LLM prompt context.
 * Implements a simple "snapshot" approach where the current whiteboard state
 * is provided as a reference, followed by the latest transcript buffer.
 */
export function constructDistillerContext(
  doc: WhiteboardDoc,
  transcripts: Array<{ userId: string; content: string; timestamp: string }>
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const serializedState = serializeWhiteboard(doc);
  
  const transcriptText = transcripts
    .map(t => `${t.userId}: "${t.content}"`)
    .join('\n');

  return [
    {
      role: 'system',
      content: `You are the "Distiller", an AI agent that monitors a live conversation and updates a shared whiteboard.
Your goal is to extract key insights, action items, and structural relationships from the transcript.

Current Whiteboard State:
${serializedState}

Instructions:
1. Use 'create_shape' to add new insights, notes, or action items (use _type: 'text' or 'note').
2. Use 'create_shape' with _type 'arrow' or 'line' to connect ideas, or _type 'rectangle' for structure.
3. Use 'update_shape' to refine existing shapes if the conversation provides more detail.
4. Use 'delete_shape' to remove obsolete or redundant information.
5. Always provide an 'intent' string explaining why you are taking the action.

Only respond with tool calls if there is something meaningful to add or update. Otherwise, stay silent.`
    },
    {
      role: 'user',
      content: `Recent Conversation:\n${transcriptText}`
    }
  ];
}
