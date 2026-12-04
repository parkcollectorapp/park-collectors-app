import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Listing } from '@workspace/api-client-react';
import { ListingPhotos } from './ListingPhotos';

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

it('opens an enlarged seller-photo dialog and lets shoppers navigate photos', () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
  const listing = {
    id: 'listing-1',
    bucketName: 'Figment Festival Bucket',
    photoUrls: ['/photo-one.jpg', '/photo-two.jpg'],
  } as unknown as Listing;
  render(<ListingPhotos listing={listing} compact />);

  fireEvent.click(screen.getByTestId('button-enlarge-listing-photo-listing-1'));
  const dialog = screen.getByTestId('dialog-listing-photo-listing-1') as HTMLDialogElement;
  expect(dialog.open).toBe(true);
  expect(screen.getByRole('img', { name: 'Figment Festival Bucket, photo 1' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in on photo' }));
  expect(screen.getByRole('button', { name: 'Fit photo to screen' }).getAttribute('aria-pressed')).toBe('true');

  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(screen.getByRole('img', { name: 'Figment Festival Bucket, photo 2' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Zoom in on photo' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close enlarged photo' }));
  expect(dialog.open).toBe(false);
});

it('opens the full listing when a shopper selects its marketplace photo', () => {
  const listing = {
    id: 'listing-2',
    bucketName: 'Figment Festival Bucket',
    photoUrls: ['/photo-one.jpg'],
  } as unknown as Listing;
  render(<ListingPhotos listing={listing} compact detailHref="/listings/listing-2" detailLabel="Figment Festival Bucket · Blue" />);

  const link = screen.getByRole('link', { name: 'Open full listing: Figment Festival Bucket · Blue' });
  expect(link.getAttribute('href')).toBe('/listings/listing-2');
  expect(screen.queryByTestId('button-enlarge-listing-photo-listing-2')).toBeNull();
});

it('loads a compact marketplace card thumbnail and defers other photos to the detail page', () => {
  const listing = {
    id: 'listing-card',
    bucketName: 'Collector item',
    photoUrls: [
      '/api/marketplace/listing-photos/11111111-1111-4111-8111-111111111111',
      '/api/marketplace/listing-photos/22222222-2222-4222-8222-222222222222',
    ],
  } as unknown as Listing;
  render(<ListingPhotos listing={listing} compact detailHref="/listings/listing-card" />);

  expect(screen.getByRole('img', { name: 'Collector item' }).getAttribute('src'))
    .toContain('variant=thumbnail');
  expect(document.querySelector('.listing-photo-thumbnails')).toBeNull();
});

it('keeps the full-size main photo on detail and uses thumbnails for the gallery strip', () => {
  const listing = {
    id: 'listing-detail',
    bucketName: 'Collector item',
    photoUrls: [
      '/api/collectors/listing-photos/11111111-1111-4111-8111-111111111111',
      '/api/collectors/listing-photos/22222222-2222-4222-8222-222222222222',
    ],
  } as unknown as Listing;
  render(<ListingPhotos listing={listing} />);

  const main = screen.getByRole('button', { name: 'Enlarge photo 1 of 2 for Collector item' }).querySelector('img');
  expect(main?.getAttribute('src')).not.toContain('variant=thumbnail');
  expect(screen.getByRole('img', { name: 'Photo 2' }).getAttribute('src')).toContain('variant=thumbnail');
});
