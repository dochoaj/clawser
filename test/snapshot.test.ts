import { describe, expect, it } from 'vitest';
import { normalizeSnapshotItems, snapshotValue } from '../src/snapshot.js';

describe('snapshot normalization', () => {
  it('assigns stable element ids and removes hidden elements', () => {
    const result = normalizeSnapshotItems([
      { role: 'button', name: 'Sign in', text: 'Sign in', selector: 'button.signin', visible: true, tag: 'button' },
      { role: 'link', name: 'Hidden', text: 'Hidden', selector: 'a.hidden', visible: false, tag: 'a' },
      { role: 'textbox', name: 'Email', text: '', selector: '#email', visible: true, tag: 'input' }
    ]);

    expect(result).toEqual([
      { id: 'e1', role: 'button', name: 'Sign in', text: 'Sign in', selector: 'button.signin', visible: true, tag: 'button' },
      { id: 'e2', role: 'textbox', name: 'Email', text: '', selector: '#email', visible: true, tag: 'input' }
    ]);
  });

  it('preserves browser-assigned element ids and metadata', () => {
    const result = normalizeSnapshotItems([
      {
        id: 'e42',
        role: 'link',
        name: 'Article',
        text: 'Article',
        selector: '[data-clawser-id="e42"]',
        visible: true,
        tag: 'a',
        href: 'https://example.com/article',
        rect: { x: 10, y: 20, width: 120, height: 24 }
      }
    ]);

    expect(result).toEqual([
      {
        id: 'e42',
        role: 'link',
        name: 'Article',
        text: 'Article',
        selector: '[data-clawser-id="e42"]',
        visible: true,
        tag: 'a',
        href: 'https://example.com/article',
        rect: { x: 10, y: 20, width: 120, height: 24 }
      }
    ]);
  });

  it('redacts sensitive input values', () => {
    expect(snapshotValue('password', 'password', 'super-secret')).toBe('[redacted]');
    expect(snapshotValue('code', 'text', '123456')).toBe('[redacted]');
    expect(snapshotValue('email', 'email', 'person@example.com')).toBe('person@example.com');
  });
});
