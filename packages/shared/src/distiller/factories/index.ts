import { createTextShape } from './text';
import { createNoteShape } from './note';
import { createGeoShape } from './geo';
import { createArrowShape } from './arrow';
import { createLineShape } from './line';
import { createFrameShape } from './frame';
import { GEO_SHAPE_TYPES } from './constants';
import type { FactoryShapeInput, FactoryGeoInput, FactoryOutput } from './types';
import type { ShapeRecord } from '../../schemas/automerge';

export function createShape(input: FactoryShapeInput, records?: Record<string, ShapeRecord>): FactoryOutput {
  switch (input._type) {
    case 'text':
      return createTextShape(input);
    case 'note':
      return createNoteShape(input);
    case 'frame':
      return createFrameShape(input);
    case 'arrow':
      return createArrowShape(input, records);
    case 'line':
      return createLineShape(input);
    default:
      if (GEO_SHAPE_TYPES.has(input._type)) {
        return createGeoShape(input as FactoryGeoInput);
      }
      throw new Error(`Unknown shape type: ${input._type}`);
  }
}

export { createTextShape } from './text';
export { createNoteShape } from './note';
export { createGeoShape } from './geo';
export { createArrowShape } from './arrow';
export { createLineShape } from './line';
export { createFrameShape } from './frame';

export {
  FactoryShapeSchema,
  FactoryCreateActionSchema,
  WHITEBOARD_FACTORY_TOOLS,
} from './schemas';

export type { FactoryCreateActionType } from './schemas';

export type {
  FactoryShapeInput,
  FactoryOutput,
  FactoryTextInput,
  FactoryNoteInput,
  FactoryGeoInput,
  FactoryArrowInput,
  FactoryLineInput,
  FactoryFrameInput,
} from './types';
