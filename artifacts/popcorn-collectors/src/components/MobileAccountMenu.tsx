import { Link } from 'wouter';
import { BellRing, CircleUserRound, LogOut, MessageCircle } from 'lucide-react';
import './mobile-account-menu.css';

export function MobileNotificationLink() {
  return <Link href="/account?section=notifications" className="mobile-notification-link" aria-label="Notifications" data-testid="link-top-notifications"><BellRing size={20} aria-hidden="true" /><span>Notifications</span></Link>;
}

export function MobileAccountMenu({ unread, close, signOut }: {
  unread:number; close:()=>void; signOut:()=>void;
}) {
  return <div className="mobile-account-menu" aria-label="Account navigation">
    <Link href="/account" className="nav-link" onClick={close}><CircleUserRound size={16} aria-hidden="true" />Profile</Link>
    <Link href="/messages" className="nav-link" onClick={close}><MessageCircle size={16} aria-hidden="true" />Messages
      {unread>0 && <span className="nav-count" aria-label={`${unread} unread messages`}>{unread}</span>}
    </Link>
    <Link href="/account?section=notifications" className="nav-link" onClick={close}><BellRing size={16} aria-hidden="true" />Notifications</Link>
    <button type="button" className="nav-link" onClick={()=>{close();signOut();}}><LogOut size={16} aria-hidden="true" />Sign out</button>
  </div>;
}
