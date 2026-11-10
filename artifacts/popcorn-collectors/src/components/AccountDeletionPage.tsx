import { useUser } from '@clerk/react';
import { Link } from 'wouter';
import { LockKeyhole } from 'lucide-react';
import { AccountDeletionForm } from './AccountDeletionForm';
import { DeletionPolicyDetails } from './DeletionPolicyDetails';
import { useDocumentMeta } from '@/hooks/use-document-meta';
import './account-deletion.css';

export function AccountDeletionPage() {
  useDocumentMeta('Request account deletion · The Park Collectors App', 'Request deletion of your Park Collectors account and associated data. Sign-in is optional, and you can request after uninstalling the app.');
  const { isSignedIn, user } = useUser();
  return <div className="deletion-page">
    <div className="title-block reveal"><div><div className="eyebrow">ACCOUNT &amp; DATA</div><h1 className="story">Request account deletion</h1>
      <p className="intro-copy">Ask the owner to delete your Park Collectors account and its associated data. Signing in is optional, you can send this even after uninstalling the app, and you do not need a finished collector profile or accepted terms.</p></div></div>
    <div className="deletion-layout">
      <div>
        <div className="deletion-notice surface"><LockKeyhole size={17} aria-hidden="true" /><p>Submitting a request does not delete anything right away. The owner will email the address you give to verify you own the account before any data is removed.</p></div>
        <AccountDeletionForm key={user?.id ?? 'public'} defaultEmail={user?.primaryEmailAddress?.emailAddress ?? ''} />
        <p className="deletion-help deletion-after">{isSignedIn ? <>You can follow the status of requests made while signed in from <Link href="/account">your account</Link>.</> : 'Requests sent without signing in are treated as unverified until the owner confirms ownership by email.'}</p>
      </div>
      <DeletionPolicyDetails />
    </div>
  </div>;
}
