import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bucketShareUrl, ShareBucketButton } from './ShareBucketButton';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const renderButton = () => render(<ShareBucketButton id="367" name="Mickey Train Light-Up" />);

describe('bucket sharing', () => {
  it('creates the public bucket detail URL and encodes its ID', () => {
    expect(bucketShareUrl('a/b')).toBe('https://buckets.herewegovacations.com/bucket/a%2Fb');
  });

  it('opens native sharing with the bucket detail link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Share bucket' }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({
      title: 'Mickey Train Light-Up',
      text: 'Mickey Train Light-Up — The Park Collectors App',
      url: bucketShareUrl('367'),
    }));
  });

  it('copies the bucket link when native sharing is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Share bucket' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Bucket link copied'));
    expect(writeText).toHaveBeenCalledWith(bucketShareUrl('367'));
  });
});
