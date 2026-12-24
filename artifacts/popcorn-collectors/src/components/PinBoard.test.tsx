import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';
import { pinBoardPhoto } from '@/lib/pinBoardPhotos';
import { PinBoard } from './PinBoard';

vi.mock('./CatalogChooser', () => ({
  ItemPhoto: ({ item }: { item: { name: string; imageUrl: string } }) => <img alt={item.name} src={item.imageUrl} />,
}));
vi.mock('wouter', () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props}>{children}</a>,
}));
afterEach(cleanup);

function pinFixture(id: string, imageUrl: string): ReferenceCatalogItem {
  return {
    id, category: 'pins' as const, name: `Pin ${id}`, year: 2026, resorts: [], location: '',
    releaseDate: null, reportedOn: '2026-03-05', price: null, notes: '', imageUrl,
    imageCredit: 'Test photo', sourceUrl: 'https://example.test/source', sourceTitle: 'Test source',
  };
}

it('uses a transparent board photo and links the pin directly to its own page', () => {
  const pin = pinFixture('gamestop-villains-floral-yzma', '/api/storage/public-objects/reference-photos/y/z-yzma-original.jpg');
  render(<PinBoard items={[pin]} />);
  expect(screen.getByRole('img').getAttribute('src')).toBe(`/api/storage/public-objects/reference-photos/pin-board-cutouts/${pin.id}.png`);
  expect(screen.getByRole('link').getAttribute('href')).toBe(`/catalog/pins/${pin.id}`);
  expect(screen.getByRole('link').getAttribute('aria-label')).toContain(pin.name);
  expect(document.querySelector('.pb-tag')).toBeNull();
  expect(document.querySelector('.pb-tack')).toBeNull();
  expect(document.querySelector('.pb-controls')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  expect(pin.imageUrl).toContain('yzma-original.jpg');
});

it('renders a photo-only collection tile with an accessible detail link', () => {
  const pin = pinFixture('gamestop-villains-floral-yzma', '/api/storage/public-objects/reference-photos/y/z-yzma-original.jpg');
  render(<PinBoard items={[pin]} photoOnly />);
  const link = screen.getByTestId(`link-collection-pins-${pin.id}`);

  expect(link.getAttribute('href')).toBe(`/catalog/pins/${pin.id}`);
  expect(link.getAttribute('aria-label')).toBe(`View details for ${pin.name}`);
  expect(screen.getByTestId(`img-collection-pins-${pin.id}`).getAttribute('alt')).toBe(pin.name);
  expect(link.textContent).toBe('');
  expect(screen.getByTestId('grid-collection-pins')).toBeTruthy();
  expect(screen.queryByTestId('board-pins')).toBeNull();
});

it('keeps the original photo and set photo unchanged outside the board', () => {
  const pin = pinFixture('gamestop-aristocats-musical-notes-marie', '/api/storage/public-objects/reference-photos/marie-owner-original.jpg');
  pin.setImage = { url: '/api/storage/public-objects/reference-photos/marie-set.jpg', caption: 'Set photo', credit: 'Test photo' };
  const boardPin = pinBoardPhoto(pin);
  expect(boardPin).not.toBe(pin);
  expect(boardPin.imageUrl).toMatch(/\.png$/);
  expect(pin.imageUrl).toMatch(/marie-owner-original\.jpg$/);
  expect(boardPin.setImage).toBe(pin.setImage);
});

it('does not substitute a missing cutout or change unrelated categories', () => {
  const pin = pinFixture('gamestop-villains-floral-yzma', '/api/storage/public-objects/reference-photos/y/z-yzma-original.jpg');
  const unprepared = { ...pin, id: 'not-a-prepared-pin' };
  expect(pinBoardPhoto(unprepared)).toBe(unprepared);
  const sipper = { ...pin, category: 'sippers' as const };
  expect(pinBoardPhoto(sipper)).toBe(sipper);
});

it.each(['2026-pins-066', '2026-pins-090', '2026-pins-105'])('uses a separate catalog close-up and transparent board photo for %s', id => {
  const pin = pinFixture(id, `/api/storage/public-objects/reference-photos/digitize-parks-owner/${id}-catalog.jpg`);
  const catalogPhoto = `/api/storage/public-objects/reference-photos/digitize-parks-owner/${id}-catalog.jpg`;
  expect(pin.imageUrl).toBe(catalogPhoto);
  render(<PinBoard items={[pin]} />);
  expect(screen.getByRole('img').getAttribute('src')).toBe(`/api/storage/public-objects/reference-photos/digitize-parks-owner/${id}-board.png`);
  expect(screen.getByRole('link').getAttribute('href')).toBe(`/catalog/pins/${id}`);
  expect(pin.imageUrl).toBe(catalogPhoto);
  expect(pinBoardPhoto(pin).sourceUrl).toBe(pin.sourceUrl);
});
