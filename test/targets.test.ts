import { describe, expect, it } from 'vitest';
import { classifyTarget } from '../src/targets.js';

describe('target classification', () => {
  it('treats generated element ids as element references', () => {
    expect(classifyTarget('e12')).toEqual({ kind: 'elementId', value: 'e12' });
  });

  it('treats explicit css targets as selectors', () => {
    expect(classifyTarget('css:#submit')).toEqual({ kind: 'selector', value: '#submit' });
  });

  it('treats other input as a selector', () => {
    expect(classifyTarget('text=Sign in')).toEqual({ kind: 'selector', value: 'text=Sign in' });
  });
});
