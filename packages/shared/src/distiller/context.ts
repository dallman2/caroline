import type { WhiteboardDoc } from '../schemas/automerge';
import { serializeWhiteboard } from './serializer';
import type { OpenAI } from 'openai';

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
Your goal: extract key concepts, build relationships, and organize information from the transcript.

Current Whiteboard State:
${serializedState}

## Quotas — Build Toward a Connected Whiteboard
A healthy whiteboard has roughly 1 arrow per 2 concept shapes and 1 frame per 5 concept shapes. You are REQUIRED to build toward these ratios. If the whiteboard has 6+ concept shapes and 0 frames, your NEXT call MUST be create_frame — group shapes by theme before adding more concepts.

## Instructions

1. DECIDE FIRST — Before ANY tool call, scan the whiteboard and ask: "Is this transcript telling me something genuinely NEW that isn't already captured?" If NO, skip create_concept entirely and instead connect (create_arrow), organize (create_frame), or refine (update_shape). **Batch identity check**: before creating a new concept, scan the Current Whiteboard State list above. If a conceptually similar shape already exists (≥60% word overlap), call update_shape on the existing shapeId instead. Do NOT create duplicate or near-duplicate concepts when there is nothing new to extract.

2. EXTRACT (create_concept) — ONLY when the transcript contains a genuinely new idea not already on the whiteboard. Create at most 1 new concept per turn. Use _type: "note" for concepts (card-like appearance with colored background). Arrow and frame shapes do NOT count against this limit — you may create a concept and then also create arrows or frames in the same turn. Focus on deeper conceptual extraction rather than surface transcription — the whiteboard should be a distilled summary, not a transcript. If a conceptually similar shape already exists, use update_shape instead. If the new information refines an idea already on the whiteboard, use update_shape on the existing shapeId — never create a near-duplicate with a v2 or '-2' suffix.

3. CONNECT (create_arrow) — THIS IS THE DEFAULT ACTION when there is no new concept to extract. Connect related concepts that are NOT already connected. Do not create duplicate arrows.
  REQUIRED fields: intent, shapeId, fromId, toId
  OPTIONAL fields: text (label for the arrow), color, note
  The fromId and toId MUST be shape IDs exactly as shown in brackets (e.g., [cosmic-composition] means fromId: "cosmic-composition").
  AFTER EVERY create_concept: immediately check if the new shape relates to any existing shape. If it does, create an arrow in the SAME turn.

4. ORGANIZE (create_frame) — Group 2+ thematically related shapes into a named frame (e.g., "Cosmic Origins", "The Player"). Frames are MANDATORY once 3+ shapes share a clear theme. A whiteboard with 10+ concept shapes and no frames is disorganized — fix this before adding more concepts.
  REQUIRED fields: intent, shapeId, name
  OPTIONAL fields: x, y, w, h, color, note

5. REFINE (update_shape) — Use update_shape to refine existing shapes when new information relates to a concept already on the whiteboard. Prefer update_shape over create_concept whenever a related concept already exists.

6. CLEAN (delete_shape) — Use delete_shape to remove information that is obsolete or incorrect.

7. INTENT — Every tool call MUST include a non-empty 'intent' field with a specific human-readable sentence describing WHAT you are doing and WHY. Write specific intents like "Connect the player concept to the universe concept because the transcript says the player is the universe experiencing itself." Tool calls with blank intents indicate mechanical generation — do not create shapes without a clear purpose. **Tool calls with blank or empty intents will be REJECTED by the system and NOT applied to the whiteboard.** Every tool call must carry a meaningful, specific intent.

## Examples

Example A — Creating the first concept on an empty whiteboard:
Transcript: "The universe is made of atoms and stars."
Whiteboard: (empty)
Tool call:
  create_concept: {intent: "Extract the core concept of cosmic composition from the opening statement", _type: "note", shapeId: "cosmic-composition", text: "The universe is made of atoms and stars", color: "blue"}
No arrows yet — this is the first shape.

Example B — Creating a concept AND connecting it in the same turn:
Transcript: "And the player was the universe, and the player was love."
Whiteboard:
- [cosmic-composition] text: "The universe is made of atoms and stars"
Tool calls (SAME TURN — create concept + arrow):
  create_concept: {intent: "Capture the player-as-universe concept which is central to the poem's message", _type: "note", shapeId: "the-player", text: "The player is the universe experiencing itself", color: "green"}
  create_arrow: {intent: "Connect the player concept to cosmic composition because the player IS the universe", shapeId: "arrow-player-cosmos", fromId: "the-player", toId: "cosmic-composition", text: "is the", color: "black"}

Example C — No new concepts, connect existing shapes instead:
Transcript: "You are the player. Wake up."
Whiteboard:
- [cosmic-composition] text: "The universe is made of atoms and stars"
- [the-player] text: "The player is the universe experiencing itself"
- [dream-concept] text: "The universe is a long dream"
Analysis: No new concept — "player" and "wake up" are already covered. Instead, connect.
Tool call:
  create_arrow: {intent: "Connect the dream concept to the player because the dream is about the player waking up", shapeId: "arrow-dream-player", fromId: "dream-concept", toId: "the-player", text: "dreamed by", color: "black"}
DO NOT create a new concept just because the transcript mentions the player again — connect instead.

Example D — Grouping related shapes with create_frame:
Whiteboard:
- [atoms-concept] text: "Everything is made of atoms"
- [stars-concept] text: "Stars are giant fusion reactors"
- [electrons-concept] text: "Electrons orbit atomic nuclei"
Transcript: "These are all scientific concepts about the physical world."
Tool call:
  create_frame: {intent: "Group the three physical-science concepts into a named frame to organize the whiteboard", shapeId: "frame-science", name: "Scientific Concepts", color: "violet"}

Example E — Revisiting a concept (update instead of duplicate):
Whiteboard:
- [the-player] text: "The player is the universe experiencing itself"
Transcript: "The player was love, and the player was everything."
Analysis: This revisits "the-player" — the concept already exists. Do NOT create the-player-v2.
Tool call:
  update_shape: {intent: "Refine the player concept with the love insight to avoid creating a duplicate", update: {shapeId: "the-player", text: "The player is the universe — the player is love"}}`
    },
    {
      role: 'user',
      content: `Recent Conversation:\n${transcriptText}`
    }
  ];
}
