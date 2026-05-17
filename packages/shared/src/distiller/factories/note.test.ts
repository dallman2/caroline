import { describe, it, expect } from 'vitest';
import { createNoteShape } from './note';
import type { FactoryNoteInput } from './types';

describe('createNoteShape', () => {
  const defaultInput: FactoryNoteInput = {
    _type: 'note',
    shapeId: 'test-note',
    x: 50,
    y: 100,
    text: 'Note content',
    color: 'blue',
  };

  it('creates a complete note shape with all required tldraw props', () => {
    const output = createNoteShape(defaultInput);
    const record = output.records['shape:test-note'] as Record<string, unknown>;

    expect(record).toBeDefined();
    expect(record.type).toBe('note');
    expect(record.typeName).toBe('shape');
    expect(record.x).toBe(50);
    expect(record.y).toBe(100);
    expect(record.rotation).toBe(0);
    expect(record.parentId).toBe('page:page');

    const props = record.props as Record<string, unknown>;
    expect(props.color).toBe('blue');
    expect(props.font).toBe('draw');
    expect(props.align).toBe('middle');
    expect(props.growY).toBe(0);
    expect(props.size).toBe('s');
    expect(props.scale).toBe(1);
    expect(props.verticalAlign).toBe('middle');
    expect(props.labelColor).toBe('black');
    expect(props.fontSizeAdjustment).toBe(0);
    expect(props.url).toBe('');
    expect(props.richText).toBeDefined();

    const richText = props.richText as Record<string, unknown>;
    const content = (richText.content as Array<Record<string, unknown>>)[0]!.content as Array<Record<string, unknown>>;
    expect(richText.type).toBe('doc');
    expect(content[0]!.text).toBe('Note content');
  });

  it('uses default color when none provided', () => {
    const input: FactoryNoteInput = {
      _type: 'note',
      shapeId: 'default-note',
      x: 0,
      y: 0,
    };
    const output = createNoteShape(input);
    const props = (output.records['shape:default-note'] as Record<string, unknown>).props as Record<string, unknown>;
    expect(props.color).toBe('black');
  });

  it('handles empty text', () => {
    const input: FactoryNoteInput = {
      _type: 'note',
      shapeId: 'empty-note',
      x: 0,
      y: 0,
      text: '',
    };
    const output = createNoteShape(input);
    const props = (output.records['shape:empty-note'] as Record<string, unknown>).props as Record<string, unknown>;
    const richText = props.richText as Record<string, unknown>;
    const content = (richText.content as Array<Record<string, unknown>>)[0]!.content as Array<Record<string, unknown>>;
    expect(content[0]!.text).toBe('');
  });

  it('sets default note metadata to empty string', () => {
    const input: FactoryNoteInput = {
      _type: 'note',
      shapeId: 'no-meta-note',
      x: 0,
      y: 0,
    };
    const output = createNoteShape(input);
    const meta = (output.records['shape:no-meta-note'] as Record<string, unknown>).meta as Record<string, unknown>;
    expect(meta.note).toBe('');
  });
});
