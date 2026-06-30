import { createTextShape } from './text';
import { createNoteShape } from './note';
import { createGeoShape } from './geo';
import { createArrowShape } from './arrow';
import { createLineShape } from './line';
import { createFrameShape } from './frame';
import { GEO_SHAPE_TYPES } from './constants';
import type { FactoryShapeInput, FactoryGeoInput, FactoryOutput } from './types';
import type { ShapeRecord } from '../../schemas/automerge';

export function createShape(input: FactoryShapeInput, records?: Record<string, ShapeRecord>, index?: string): FactoryOutput {
  switch (input._type) {
    case 'text':
      return createTextShape(input, index);
    case 'note':
      return createNoteShape(input, index);
    case 'frame':
      return createFrameShape(input, index);
    case 'arrow':
      return createArrowShape(input, records, index);
    case 'line':
      return createLineShape(input, index);
    default:
      if (GEO_SHAPE_TYPES.has(input._type)) {
        return createGeoShape(input as FactoryGeoInput, index);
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
