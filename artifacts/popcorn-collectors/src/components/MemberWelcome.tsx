import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetMemberWelcomeQueryKey, useDismissMemberWelcome, useGetMemberWelcome } from '@workspace/api-client-react';

export function MemberWelcome({ memberId }: { memberId: string }) {
  const client = useQueryClient();
  const [error, setError] = useState('');
  const queryKey = [...getGetMemberWelcomeQueryKey(), memberId];
  const welcome = useGetMemberWelcome({ query: { queryKey, staleTime: 0 } });
  const dismiss = useDismissMemberWelcome({
    mutation: {
      onSuccess: data => { client.setQueryData(queryKey, data); setError(''); },
      onError: () => setError('Your welcome could not be dismissed. Please try again.'),
    },
  });
  if (!welcome.data?.message) return null;
  return <section className="surface" aria-labelledby="member-welcome-heading"
    style={{ padding: 'clamp(20px, 4vw, 32px)', marginBottom: 24, border: '1px solid #cda953' }}>
    <h2 id="member-welcome-heading" className="story" style={{ color: '#eed58e', marginTop: 0 }}>
      {welcome.data.subject}
    </h2>
    <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>{welcome.data.message}</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    <button className="button-gold" type="button" disabled={dismiss.isPending}
      onClick={() => dismiss.mutate()}>
      {dismiss.isPending ? 'Saving…' : 'Thanks, let’s collect!'}
    </button>
  </section>;
}
