import { describe, expect, it } from 'vitest';
import { safeGetSessionStorageItem } from './browserStorage';

describe('safeGetSessionStorageItem', () => {
  it('returns a stored value', () => {
    expect(safeGetSessionStorageItem('draft', () => ({
      getItem: key => key === 'draft' ? 'saved' : null,
    }))).toBe('saved');
  });

  it('returns null when browser storage is unavailable', () => {
    expect(safeGetSessionStorageItem('draft', () => {
      throw new Error('Storage is blocked');
    })).toBeNull();
  });
});
