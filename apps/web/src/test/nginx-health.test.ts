// @low-signal: mocks filesystem — reads nginx.conf to assert /health location exists
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const CONF_PATH = resolve(__dirname, '../../nginx.conf');

describe('nginx.conf /health endpoint', () => {
  it('has a location = /health block that returns 200', () => {
    const conf = readFileSync(CONF_PATH, 'utf-8');
    expect(conf).toMatch(/location\s*=\s*\/health\s*\{/);
    expect(conf).toMatch(/return\s+200/);
  });

  it('uses __BACKEND_UPSTREAM__ placeholder for parameterization', () => {
    const conf = readFileSync(CONF_PATH, 'utf-8');
    expect(conf).toContain('http://__BACKEND_UPSTREAM__');
    expect(conf).not.toMatch(/http:\/\/backend:\d+/);
  });
});
