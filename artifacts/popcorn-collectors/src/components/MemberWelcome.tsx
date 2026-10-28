import { useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { getGetMemberWelcomeQueryKey, useDismissMemberWelcome, useGetMemberWelcome } from '@workspace/api-client-react';
import { WelcomeGuide } from './WelcomeGuide';

export function MemberWelcome({ memberId, children }: { memberId: string; children?: ReactNode }) {
  const client = useQueryClient();
  const [location, setLocation] = useLocation();
  const [error, setError] = useState('');
  const queryKey = [...getGetMemberWelcomeQueryKey(), memberId];
  const welcome = useGetMemberWelcome({ query: { queryKey, staleTime: 0 } });
  const dismiss = useDismissMemberWelcome({
    mutation: {
      onSuccess: data => { client.setQueryData(queryKey, data); setError(''); setLocation('/', {replace: true}); },
      onError: () => setError('Your introduction could not be saved. Please try again.'),
    },
  });
  useEffect(() => {
    if (welcome.data?.message && location !== '/welcome') setLocation('/welcome', {replace: true});
  }, [welcome.data?.message, location, setLocation]);
  if (welcome.isLoading) return <section className="empty-panel" role="status">Opening your app introduction…</section>;
  if (welcome.isError && !welcome.data) return <section className="empty-panel surface" role="alert">
    <h2 className="story">Your introduction could not be opened</h2>
    <p>Your account and collection have not been changed.</p>
    <button className="button-gold" onClick={() => void welcome.refetch()}>Try again</button>
  </section>;
  if (!welcome.data?.message) return <>{children}</>;
  return <WelcomeGuide welcomeMessage={welcome.data.message} onContinue={() => dismiss.mutate()}
    isSaving={dismiss.isPending} error={error} />;
}

export function WelcomeGuidePage() {
  const [, setLocation] = useLocation();
  return <WelcomeGuide revisit onContinue={() => setLocation('/')} />;
}
