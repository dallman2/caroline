import { definePlaybook, td } from './playbook-runner';

interface ShapeRecord {
  id: string;
  typeName: string;
  props: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

const shapes: ShapeRecord[] = [];
let snipActive = false;

const mockStore = {
  getAllRecords: () => shapes,
  getRecord: (id: string) => shapes.find((s) => s.id === id) || null,
  removeRecord: (id: string) => {
    const idx = shapes.findIndex((s) => s.id === id);
    if (idx >= 0) shapes.splice(idx, 1);
  },
};

const mockEditor = {
  createShape: (opts: Record<string, unknown>) => {
    shapes.push({
      id: opts.id as string,
      typeName: 'shape',
      props: (opts.props as Record<string, unknown>) || {},
      meta: (opts.meta as Record<string, unknown>) || {},
    });
  },
};

definePlaybook({
  name: 'Canvas Operations',
  description: 'Query canvas shapes, promote regions, delete shapes, and toggle snip mode',
  tools: [
    {
      name: 'get_canvas_shapes',
      description: td('get_canvas_shapes').description,
      inputSchema: td('get_canvas_shapes').inputSchema,
      execute: () => ({
        shapes: mockStore.getAllRecords().map((s) => ({
          id: s.id,
          type: s.typeName,
          props: s.props,
        })),
      }),
    },
    {
      name: 'get_shape_detail',
      description: td('get_shape_detail').description,
      inputSchema: td('get_shape_detail').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const record = mockStore.getRecord(input.shapeId as string);
        if (record) {
          return { id: record.id, type: record.typeName, props: record.props, meta: record.meta || {} };
        }
        return { id: input.shapeId as string, type: 'unknown', props: {}, meta: {} };
      },
    },
    {
      name: 'promote_region',
      description: td('promote_region').description,
      inputSchema: td('promote_region').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const x = input.x as number;
        const y = input.y as number;
        const w = input.width as number;
        const h = input.height as number;
        const name = (input.name as string) || 'Promoted Region';
        const shapeId = `shape:promoted-${Date.now()}`;
        mockEditor.createShape({
          id: shapeId,
          type: 'geo',
          x,
          y,
          props: { geo: 'rectangle', w, h, text: name },
          meta: { promoted: true, promotedBy: 'agent' },
        });
        return { id: shapeId, type: 'geo', props: { x, y, w, h }, meta: { promoted: true } };
      },
    },
    {
      name: 'delete_shape',
      description: td('delete_shape').description,
      inputSchema: td('delete_shape').inputSchema,
      execute: (input: Record<string, unknown>) => {
        const id = input.shapeId as string;
        if (!shapes.find((s) => s.id === id)) {
          return { success: false, message: `Shape ${id} not found` };
        }
        mockStore.removeRecord(id);
        return { success: true, message: `Shape ${id} deleted` };
      },
    },
    {
      name: 'toggle_snip_mode',
      description: td('toggle_snip_mode').description,
      inputSchema: td('toggle_snip_mode').inputSchema,
      execute: () => {
        snipActive = !snipActive;
        return { active: snipActive };
      },
    },
  ],
  steps: [
    { tool: 'get_canvas_shapes', description: 'Canvas starts empty', expect: { shapes: [] } },
    { tool: 'toggle_snip_mode', description: 'Activate snipping overlay', expect: { active: true } },
    {
      tool: 'promote_region', description: 'Promote a canvas region',
      params: { x: 100, y: 200, width: 300, height: 150, name: 'ROI Alpha' },
      expectContains: { type: 'geo' },
    },
    {
      tool: 'promote_region', description: 'Promote another region',
      params: { x: 500, y: 100, width: 200, height: 200 },
      expectContains: { type: 'geo', props: { x: 500, y: 100, w: 200, h: 200 } },
    },
    { tool: 'get_canvas_shapes', description: 'Two shapes now on canvas' },
    {
      tool: 'get_shape_detail', description: 'Query first shape detail',
      params: () => ({ shapeId: shapes[0]?.id || 'none' }),
      expectContains: { type: 'shape', meta: { promoted: true } },
    },
    {
      tool: 'delete_shape', description: 'Delete the first shape',
      params: () => ({ shapeId: shapes[0]?.id || 'none' }),
      expectContains: { success: true },
    },
    {
      tool: 'delete_shape', description: 'Deleting nonexistent shape returns failure',
      params: { shapeId: 'nonexistent' },
      expectContains: { success: false },
    },
    { tool: 'toggle_snip_mode', description: 'Deactivate snipping overlay', expect: { active: false } },
  ],
});
