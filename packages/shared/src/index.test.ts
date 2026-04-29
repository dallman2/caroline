import { describe, it, expect } from 'vitest';
import { logger } from './observability/logger';

describe('Shared Package', () => {
  it('should have a logger defined', () => {
    expect(logger).toBeDefined();
  });
});
