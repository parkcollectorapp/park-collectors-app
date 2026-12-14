import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { BucketMarketplaceEntry, bucketSalePath } from './BucketMarketplaceEntry';

vi.mock('@clerk/react', () => ({
  SignInButton: ({ children, forceRedirectUrl }: { children: React.ReactNode; forceRedirectUrl: string }) =>
    <div data-testid="sign-in-prompt" data-return-to={forceRedirectUrl}>{children}</div>,
}));
afterEach(cleanup);
describe('bucket marketplace entry', () => {
  it('opens the existing sale flow with this bucket preselected', () => {
    render(<BucketMarketplaceEntry bucketId="293" signedIn />);
    expect(screen.getByRole('link', { name: 'List in our Marketplace' }).getAttribute('href')).toBe('/listings?bucketId=293');
    expect(screen.getByText('Do you have one of these for sale?')).toBeTruthy();
    expect(screen.queryByText(/Sellers pay|2\.99%|\$0\.30/)).toBeNull();
  });
  it('can render the listing action without a separate panel', () => {
    render(<BucketMarketplaceEntry bucketId="293" signedIn inline />);
    expect(screen.getByRole('link', { name: 'List in our Marketplace' }).getAttribute('href')).toBe('/listings?bucketId=293');
    expect(screen.queryByRole('region', { name: 'Sell this item' })).toBeNull();
  });
  it('prompts signed-out visitors to sign in and preserves the intended bucket', () => {
    render(<BucketMarketplaceEntry bucketId="96" signedIn={false} />);
    expect(screen.getByRole('button', { name: 'List in our Marketplace' })).toBeTruthy();
    expect(screen.getByTestId('sign-in-prompt').getAttribute('data-return-to')).toBe('/listings?bucketId=96');
    expect(bucketSalePath('id & test')).toBe('/listings?bucketId=id%20%26%20test');
  });
});
