import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectorProfileGate } from './CollectorProfileGate';
vi.mock('./MembershipTerms', () => ({ MembershipTermsGate: ({children}: {children: import('react').ReactNode}) => children }));

const mocks = vi.hoisted(() => ({
  useGetMyProfile: vi.fn(),
  useSaveMyProfile: vi.fn(),
  useLocation: vi.fn(),
  useUser: vi.fn(),
  signOut: vi.fn(),
  mutate: vi.fn(),
  queryClient: {
    setQueryData: vi.fn(),
    invalidateQueries: vi.fn(),
  },
  profileResult: {
    isLoading: false,
    data: undefined as unknown,
    error: undefined as unknown,
    refetch: vi.fn(),
  },
}));

vi.mock('@clerk/react', () => ({
  useClerk: () => ({ signOut: mocks.signOut }),
  useUser: mocks.useUser,
}));
// These tests cover sign-in, profile, and Facebook group confirmation gates.
vi.mock('@/components/Membership', () => ({
}));
vi.mock('@/components/MemberWelcome', () => ({
  MemberWelcome: ({children}: {children: import('react').ReactNode}) => children,
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => mocks.queryClient,
}));

vi.mock('wouter', async importOriginal => {
  const actual = await importOriginal<typeof import('wouter')>();
  return {
    ...actual,
    useLocation: mocks.useLocation,
  };
});

vi.mock('@workspace/api-client-react', () => ({
  getGetCollectorSummaryQueryKey: () => ['collector-summary'],
  getGetMyProfileQueryKey: () => ['my-profile'],
  getGetMyShelfQueryKey: () => ['my-shelf'],
  useGetMyProfile: mocks.useGetMyProfile,
  useSaveMyProfile: mocks.useSaveMyProfile,
}));

describe('CollectorProfileGate profile recovery', () => {
  it('lets a shared listing display its own return-to-listing sign-in prompt', () => {
    mocks.useLocation.mockReturnValue(['/listings/123', vi.fn()]);
    mocks.useUser.mockReturnValue({ isLoaded: true, isSignedIn: false });
    render(<CollectorProfileGate><p>Shared listing sign-in prompt</p></CollectorProfileGate>);
    expect(screen.getByText('Shared listing sign-in prompt')).toBeTruthy();
    expect(mocks.useGetMyProfile).toHaveBeenCalledWith(expect.objectContaining({ query: expect.objectContaining({ enabled: false }) }));
  });
  afterEach(cleanup);

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    mocks.queryClient.setQueryData.mockReset();
    mocks.queryClient.invalidateQueries.mockReset();
    mocks.mutate.mockReset();
    mocks.profileResult = {
      isLoading: false,
      data: undefined,
      error: {
        status: 404,
        data: { error: 'Collector profile not found.' },
      },
      refetch: vi.fn(),
    };
    mocks.useLocation.mockReturnValue(['/account', vi.fn()]);
    mocks.useUser.mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      user: {
        id: 'user_123',
        fullName: 'Casey Collector',
        primaryEmailAddress: { emailAddress: 'casey@example.test' },
      },
    });
    mocks.useGetMyProfile.mockImplementation(() => mocks.profileResult);
    mocks.useSaveMyProfile.mockImplementation(() => ({
      isPending: false,
      mutate: mocks.mutate,
    }));
  });

  it('blocks a suspended member even if a previous profile response is cached', () => {
    mocks.profileResult = {
      ...mocks.profileResult,
      data: { id: 'user_123', name: 'Cached member' },
      error: { status: 403, data: { code: 'ACCOUNT_SUSPENDED' } },
    } as typeof mocks.profileResult;
    render(<CollectorProfileGate><p>Collector cabinet</p></CollectorProfileGate>);
    expect(screen.getByRole('heading', { name: 'Your account is suspended' })).toBeTruthy();
    expect(screen.queryByText('Collector cabinet')).toBeNull();
    expect(screen.getByRole('link', { name: 'Contact the owner' }).getAttribute('href')).toBe('/contact');
  });

  it('shows profile completion to a signed-in collector with the missing-profile 404', () => {
    render(
      <CollectorProfileGate>
        <p>Collector cabinet</p>
      </CollectorProfileGate>,
    );

    expect(
      screen.getByRole('heading', { name: 'Complete your collector profile' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Your name')).toHaveProperty(
      'value',
      'Casey Collector',
    );
    expect(
      screen.queryByRole('heading', { name: 'Sign in to enter the catalog' }),
    ).toBeNull();
    expect(
      screen.queryByRole('heading', { name: 'Your collection could not be opened' }),
    ).toBeNull();
  });

  it('restores the latest unsaved name and phone after a page refresh', () => {
    const props = {
      children: <p>Collector cabinet</p>,
    };
    const firstView = render(<CollectorProfileGate {...props} />);

    fireEvent.change(screen.getByLabelText('Your name'), {
      target: { value: 'Casey Updated' },
    });
    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '555-0199' },
    });
    fireEvent.change(screen.getByLabelText('Member type'), { target: { value: 'Disney Shopper' } });

    firstView.unmount();
    render(<CollectorProfileGate {...props} />);

    expect(screen.getByLabelText('Your name')).toHaveProperty('value', 'Casey Updated');
    expect(screen.getByLabelText('Phone number')).toHaveProperty('value', '555-0199');
    expect(screen.getByLabelText('Member type')).toHaveProperty('value', 'Disney Shopper');
    expect(screen.getByRole('checkbox', { name: /I confirm that I am a member/ })).toHaveProperty('checked', false);
  });

  it('unlocks the app after a successful profile save', () => {
    localStorage.setItem('park-collectors-ref', 'JEREMY-4K7Q');
    const savedProfile = { name: 'Casey Collector' };
    mocks.queryClient.setQueryData.mockImplementation((_key, profile) => {
      mocks.profileResult = {
        ...mocks.profileResult,
        data: profile,
        error: undefined,
      };
      return profile;
    });
    mocks.mutate.mockImplementation((_variables, callbacks) => {
      callbacks.onSuccess(savedProfile);
    });

    const view = render(
      <CollectorProfileGate>
        <p>Collector cabinet</p>
      </CollectorProfileGate>,
    );

    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '555-0100' },
    });
    fireEvent.change(screen.getByLabelText('Member type'), { target: { value: 'Collector' } });
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /I confirm that I am a member of the Facebook group/,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save profile & continue' }));
    expect(mocks.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms & Conditions/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save profile & continue' }));

    expect(mocks.mutate).toHaveBeenCalledWith(
      {
        data: {
          referralCode: 'JEREMY-4K7Q',
          name: 'Casey Collector',
          phone: '555-0100',
          memberType: 'Collector',
          groupConfirmed: true,
          shareCollection: true,
          showContact: false,
          releaseEmails: true,
          tradingPolicyAccepted: true,
          tradingPolicyVersion: '2026-10-28-all-terms-v2',
          tradingPolicySignature: 'Affirmative checkbox acceptance (no typed signature)',
          acceptedPolicyIds: ['trading', 'liability', 'intellectual-property', 'arbitration'],
        },
      },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    expect(mocks.queryClient.setQueryData).toHaveBeenCalledWith(
      ['my-profile'],
      savedProfile,
    );
    expect(sessionStorage.getItem('collector-profile-completion-draft:user_123')).toBeNull();
    expect(localStorage.getItem('park-collectors-ref')).toBeNull();

    act(() => view.rerender(
      <CollectorProfileGate>
        <p>Collector cabinet</p>
      </CollectorProfileGate>,
    ));
    expect(screen.getByText('Collector cabinet')).toBeTruthy();
  });

  it('keeps the completion form usable after a failed save', () => {
    mocks.mutate.mockImplementation((_variables, callbacks) => {
      callbacks.onError({
        status: 503,
        data: { error: 'Profile service is temporarily unavailable.' },
      });
    });

    const view = render(
      <CollectorProfileGate>
        <p>Collector cabinet</p>
      </CollectorProfileGate>,
    );

    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '555-0100' },
    });
    fireEvent.change(screen.getByLabelText('Member type'), { target: { value: 'Collector' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms & Conditions/ }));
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /I confirm that I am a member of the Facebook group/,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save profile & continue' }));

    expect(
      screen.getByRole('alert').textContent,
    ).toBe('Profile service is temporarily unavailable.');
    expect(screen.getByLabelText('Your name')).toHaveProperty(
      'value',
      'Casey Collector',
    );
    expect(screen.getByLabelText('Phone number')).toHaveProperty(
      'value',
      '555-0100',
    );
    expect(screen.getByRole('button', { name: 'Save profile & continue' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(screen.queryByText('Collector cabinet')).toBeNull();

    view.unmount();
    render(
      <CollectorProfileGate>
        <p>Collector cabinet</p>
      </CollectorProfileGate>,
    );
    expect(screen.getByLabelText('Your name')).toHaveProperty('value', 'Casey Collector');
    expect(screen.getByLabelText('Phone number')).toHaveProperty('value', '555-0100');
    expect(screen.getByRole('checkbox', { name: /I confirm that I am a member/ })).toHaveProperty('checked', false);
  });

  it('keeps group confirmation required before profile submission', () => {
    render(
      <CollectorProfileGate>
        <p>Collector cabinet</p>
      </CollectorProfileGate>,
    );

    expect(screen.getByRole('checkbox', { name: /I confirm that I am a member/ })).toHaveProperty('checked', false);
    expect(screen.getByRole('button', { name: 'Save profile & continue' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
