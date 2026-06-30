import { describe, it, expect } from 'vitest';
import { hasNearDuplicate, isArrowDuplicate } from './dedup';
import type { ShapeRecord } from '../schemas/automerge';

function makeRecords(shapes: Array<{
  id: string;
  type: string;
  text?: string;
  fromId?: string;
  toId?: string;
}>): Record<string, ShapeRecord> {
  const records: Record<string, ShapeRecord> = {};
  for (const s of shapes) {
    const key = `shape:${s.id}`;
    records[key] = {
      id: key,
      typeName: s.type === 'frame' ? 'frame' : 'shape',
      type: s.type,
      props: {
        text: s.text || '',
        ...(s.fromId !== undefined ? { fromId: s.fromId } : {}),
        ...(s.toId !== undefined ? { toId: s.toId } : {}),
      },
    };
  }
  return records;
}

describe('hasNearDuplicate', () => {
  it('(a) identical text → isDuplicate=true, similarity=1.0', () => {
    const records = makeRecords([
      { id: 'a', type: 'text', text: 'The player is the universe experiencing itself' },
    ]);
    const result = hasNearDuplicate(records, 'The player is the universe experiencing itself');
    expect(result.isDuplicate).toBe(true);
    expect(result.similarity).toBe(1.0);
    expect(result.existingShapeId).toBe('shape:a');
  });

  it('(b) high overlap but below threshold → isDuplicate=false', () => {
    const records = makeRecords([
      { id: 'a', type: 'text', text: 'The player is the universe experiencing itself' },
    ]);
    const result = hasNearDuplicate(records, 'The player was love');
    // "the player" are shared (2 tokens), "is the universe experiencing itself" vs "was love" differ
    // Jaccard: intersect=2 / union=(6+4-2)=8 = 0.25 — below 0.6 threshold
    expect(result.isDuplicate).toBe(false);
    expect(result.similarity).toBeLessThan(0.6);
  });

  it('(c) low overlap → isDuplicate=false', () => {
    const records = makeRecords([
      { id: 'a', type: 'text', text: 'Hello world' },
    ]);
    const result = hasNearDuplicate(records, 'Goodbye galaxy');
    expect(result.isDuplicate).toBe(false);
    expect(result.similarity).toBeLessThan(0.6);
  });

  it('(d) stress test duplicate pair — near-identical text → isDuplicate=true', () => {
    const records = makeRecords([
      { id: 'a', type: 'text', text: 'a story that contains the truth — truth safely in a cage of' },
    ]);
    const result = hasNearDuplicate(records, 'a story that contains the truth safely in a cage of');
    // Only the em-dash differs — very high Jaccard overlap
    expect(result.isDuplicate).toBe(true);
    expect(result.similarity).toBeGreaterThanOrEqual(0.6);
  });

  it('(e) empty text → isDuplicate=false', () => {
    const records = makeRecords([
      { id: 'a', type: 'text', text: 'Something' },
    ]);
    const result = hasNearDuplicate(records, '');
    expect(result.isDuplicate).toBe(false);
    expect(result.similarity).toBe(0);
  });

  it('(f) whitespace-only variations of same tokens → isDuplicate=true', () => {
    const records = makeRecords([
      { id: 'a', type: 'text', text: 'The player is the universe' },
    ]);
    const result = hasNearDuplicate(records, '  the   player  is  the   universe  ');
    expect(result.isDuplicate).toBe(true);
    expect(result.similarity).toBe(1.0);
  });

  it('(g) many existing shapes (100) → performance stays under 5ms', () => {
    const manyShapes = Array.from({ length: 100 }, (_, i) => ({
      id: `s${i}`,
      type: i === 50 ? 'text' : 'text',
      text: i === 50 ? 'The target text to match against' : `Unrelated text number ${i}`,
    }));
    const records = makeRecords(manyShapes);
    const start = performance.now();
    const result = hasNearDuplicate(records, 'The target text to match against');
    const elapsed = performance.now() - start;
    expect(result.isDuplicate).toBe(true);
    expect(elapsed).toBeLessThan(5);
  });

  it('skips frame shapes when scanning for text similarity', () => {
    const records = makeRecords([
      { id: 'frame-1', type: 'frame' },  // frame with no props.text
    ]);
    // Even with a frame having no matching text, empty text should not match
    const result = hasNearDuplicate(records, 'Some text');
    expect(result.isDuplicate).toBe(false);
  });

  it('skips records without typeName=shape', () => {
    const records: Record<string, ShapeRecord> = {
      'shape:a': { id: 'shape:a', typeName: 'binding', type: 'arrow', props: { text: 'test' } },
    };
    const result = hasNearDuplicate(records, 'test');
    // typeName is 'binding', not 'shape' — so it's skipped
    expect(result.isDuplicate).toBe(false);
  });
});

describe('isArrowDuplicate', () => {
  it('(h) arrow exact duplicate (same text, fromId, toId) → isDuplicate=true', () => {
    const records = makeRecords([
      { id: 'arr-1', type: 'arrow', text: 'connects', fromId: 'a', toId: 'b' },
    ]);
    const result = isArrowDuplicate(records, 'connects', 'a', 'b');
    expect(result.isDuplicate).toBe(true);
    expect(result.existingShapeId).toBe('shape:arr-1');
    expect(result.similarity).toBe(1.0);
  });

  it('(i) arrow different fromId → isDuplicate=false', () => {
    const records = makeRecords([
      { id: 'arr-1', type: 'arrow', text: 'connects', fromId: 'a', toId: 'b' },
    ]);
    const result = isArrowDuplicate(records, 'connects', 'x', 'b');
    expect(result.isDuplicate).toBe(false);
  });

  it('arrow different text → isDuplicate=false', () => {
    const records = makeRecords([
      { id: 'arr-1', type: 'arrow', text: 'connects', fromId: 'a', toId: 'b' },
    ]);
    const result = isArrowDuplicate(records, 'different', 'a', 'b');
    expect(result.isDuplicate).toBe(false);
  });

  it('arrow different toId → isDuplicate=false', () => {
    const records = makeRecords([
      { id: 'arr-1', type: 'arrow', text: 'connects', fromId: 'a', toId: 'b' },
    ]);
    const result = isArrowDuplicate(records, 'connects', 'a', 'y');
    expect(result.isDuplicate).toBe(false);
  });

  it('empty records → isDuplicate=false', () => {
    const records: Record<string, ShapeRecord> = {};
    const result = isArrowDuplicate(records, 'connects', 'a', 'b');
    expect(result.isDuplicate).toBe(false);
  });
});
