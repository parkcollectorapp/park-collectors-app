import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Bucket } from '@workspace/api-client-react';
import { ProfileShelfTabs } from './ProfileShelfTabs';
import { canViewShelf } from './shelfAccess';

const b = (id: string) => ({ id, name: `Bucket ${id}` }) as Bucket;
const r = (x: Bucket) => <p>{x.name}</p>;
afterEach(cleanup);
describe('profile shelf tabs', () => {
  it('defaults to ISO / Wish List and switches to Collection', () => {
    render(<ProfileShelfTabs profileId="1" owned={[b('own')]} wishlist={[b('wish')]} renderBucket={r} />);
    expect(screen.getByRole('tab', { name: /ISO \/ Wish List/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Bucket wish')).toBeTruthy();
    expect(screen.queryByText('Bucket own')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Collection/ }));
    expect(screen.getByText('Bucket own')).toBeTruthy();
  });
  it('resets to wish list when profile changes', () => {
    const { rerender } = render(<ProfileShelfTabs profileId="1" owned={[b('own')]} wishlist={[]} renderBucket={r} />);
    fireEvent.click(screen.getByRole('tab', { name: /Collection/ }));
    rerender(<ProfileShelfTabs profileId="2" owned={[b('own')]} wishlist={[]} renderBucket={r} />);
    expect(screen.getByRole('tab', { name: /ISO/ }).getAttribute('aria-selected')).toBe('true');
  });
  it('hides tabs for private visitors but allows owner', () => {
    expect(canViewShelf({ id: 'a', shareCollection: false }, 'b')).toBe(false);
    expect(canViewShelf({ id: 'a', shareCollection: false }, 'a')).toBe(true);
    expect(canViewShelf({ id: 'a', shareCollection: true }, undefined)).toBe(true);
  });
});
