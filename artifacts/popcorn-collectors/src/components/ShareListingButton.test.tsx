import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { marketplaceBundleShareUrl, marketplaceShareUrl, ShareListingButton } from './ShareListingButton';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const renderButton = () => render(<ShareListingButton id="123" name="Holiday Train" />);
describe('listing sharing', () => {
  it('uses the public app URL and encodes the listing ID', () => {
    expect(marketplaceShareUrl('a/b')).toBe('https://buckets.herewegovacations.com/listings/a%2Fb');
  });
  it('builds a public link that opens the selected bundle', () => {
    expect(marketplaceBundleShareUrl('payload.signature')).toBe('https://buckets.herewegovacations.com/listings?bundle=payload.signature');
  });
  it('opens native sharing with the individual listing link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Share listing' }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: 'Holiday Train', text: 'Holiday Train — The Park Collectors App', url: marketplaceShareUrl('123') }));
  });
  it('copies the link when native sharing is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderButton();
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Listing link copied'));
    expect(writeText).toHaveBeenCalledWith(marketplaceShareUrl('123'));
  });
  it('provides a selectable link if clipboard access fails', async () => {
    vi.stubGlobal('navigator', {});
    renderButton();
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('textbox').getAttribute('value')).toBe(marketplaceShareUrl('123')));
  });
  it('does not copy or show an error when native sharing is canceled', async () => {
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new DOMException('Canceled', 'AbortError')), clipboard: { writeText } });
    renderButton();
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(navigator.share).toHaveBeenCalled());
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
