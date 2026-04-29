import { describe, it, expect } from 'vitest';
import { createRedisMock } from './index';

describe('Testing Utils', () => {
  it('should create a redis mock', () => {
    const mock = createRedisMock();
    expect(mock).toBeDefined();
  });
});
