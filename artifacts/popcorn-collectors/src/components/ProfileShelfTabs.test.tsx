import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Bucket } from '@workspace/api-client-react';
import { ProfileShelfTabs } from './ProfileShelfTabs';
import { canViewShelf, canViewCollection, canViewWishlist } from './shelfAccess';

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
    expect(canViewShelf({ id: 'a', shareCollection: false, wishlistPrivate: true }, 'b')).toBe(false);
    expect(canViewShelf({ id: 'a', shareCollection: false }, 'a')).toBe(true);
    expect(canViewShelf({ id: 'a', shareCollection: true }, undefined)).toBe(false);
  });
  it('shares wishlists by default independently of collection sharing, never with logged-out visitors', () => {
    const member = { id: 'a', shareCollection: false, wishlistPrivate: false };
    expect(canViewWishlist(member, 'b')).toBe(true);
    expect(canViewCollection(member, 'b')).toBe(false);
    expect(canViewWishlist({ ...member, wishlistPrivate: true }, 'b')).toBe(false);
    expect(canViewWishlist({ ...member, wishlistPrivate: true }, 'a')).toBe(true);
    expect(canViewWishlist(member)).toBe(false);
  });
  it('does not render private wishlist items or counts even when collection sharing is on', () => {
    render(<ProfileShelfTabs profileId="1" owned={[b('own')]} wishlist={[b('secret')]} renderBucket={r} canViewWishlist={false} />);
    expect(screen.getByText('Wish list is private')).toBeTruthy();
    expect(screen.queryByText('Bucket secret')).toBeNull();
    expect(screen.getByRole('tab', { name: /ISO/ }).textContent).not.toContain('1');
    fireEvent.click(screen.getByRole('tab', { name: /Collection/ }));
    expect(screen.getByText('Bucket own')).toBeTruthy();
  });
  it('shows shared wishlist while keeping a non-shared collection private', () => {
    render(<ProfileShelfTabs profileId="1" owned={[b('secret')]} wishlist={[b('wish')]} renderBucket={r} canViewCollection={false} />);
    expect(screen.getByText('Bucket wish')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Collection/ }));
    expect(screen.getByText('Collection details are private')).toBeTruthy();
    expect(screen.queryByText('Bucket secret')).toBeNull();
  });
});
