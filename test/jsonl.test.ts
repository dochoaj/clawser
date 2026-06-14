import { describe, expect, it } from 'vitest';
import { parseJsonLine, serializeResponse } from '../src/jsonl.js';

describe('jsonl protocol helpers', () => {
  it('parses a valid command line', () => {
    expect(parseJsonLine('{"id":"1","cmd":"open","url":"https://example.com"}')).toEqual({
      id: '1',
      cmd: 'open',
      url: 'https://example.com'
    });
  });

  it('returns a structured parse error for invalid JSON', () => {
    expect(parseJsonLine('{bad json')).toEqual({
      id: null,
      cmd: null,
      parseError: 'Invalid JSON input'
    });
  });

  it('serializes responses as single-line JSON', () => {
    expect(serializeResponse({ id: '1', ok: true })).toBe('{"id":"1","ok":true}\n');
  });
});
