import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { referenceItemById } from '@/lib/referenceCatalog';
import { pinBoardPhoto } from '@/lib/pinBoardPhotos';
import { PinBoard } from './PinBoard';

vi.mock('./CatalogChooser', () => ({
  ItemPhoto: ({ item }: { item: { name: string; imageUrl: string } }) => <img alt={item.name} src={item.imageUrl} />,
}));
vi.mock('wouter', () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props}>{children}</a>,
}));
afterEach(cleanup);

it('uses a transparent board photo and links the pin directly to its own page', () => {
  const pin = referenceItemById.get('gamestop-villains-floral-yzma')!;
  render(<PinBoard items={[pin]} />);
  expect(screen.getByRole('img').getAttribute('src')).toBe(`/api/storage/public-objects/reference-photos/pin-board-cutouts/${pin.id}.png`);
  expect(screen.getByRole('link').getAttribute('href')).toBe(`/catalog/pins/${pin.id}`);
  expect(screen.getByRole('link').getAttribute('aria-label')).toContain(pin.name);
  expect(document.querySelector('.pb-tag')).toBeNull();
  expect(document.querySelector('.pb-tack')).toBeNull();
  expect(document.querySelector('.pb-controls')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  expect(pin.imageUrl).toContain('/gamestop-villains-floral/yzma.jpg');
});

it('keeps the original photo and set photo unchanged outside the board', () => {
  const pin = referenceItemById.get('gamestop-aristocats-musical-notes-marie')!;
  const boardPin = pinBoardPhoto(pin);
  expect(boardPin).not.toBe(pin);
  expect(boardPin.imageUrl).toMatch(/\.png$/);
  expect(pin.imageUrl).toMatch(/marie-owner-original\.jpg$/);
  expect(boardPin.setImage).toBe(pin.setImage);
});

it('does not substitute a missing cutout or change unrelated categories', () => {
  const pin = referenceItemById.get('gamestop-villains-floral-yzma')!;
  const unprepared = { ...pin, id: 'not-a-prepared-pin' };
  expect(pinBoardPhoto(unprepared)).toBe(unprepared);
  const sipper = { ...pin, category: 'sippers' as const };
  expect(pinBoardPhoto(sipper)).toBe(sipper);
});

it('uses the owner-selected Epcot cutout only on the board', () => {
  const pin = referenceItemById.get('2026-pins-090')!;
  const original = pin.imageUrl;
  expect(pinBoardPhoto(pin).imageUrl).toBe('/api/storage/public-objects/reference-photos/pin-board-cutouts/2026-pins-090-epcot-owner.png');
  expect(pin.imageUrl).toBe(original);
  expect(original).toContain('IMG_9365');
});
