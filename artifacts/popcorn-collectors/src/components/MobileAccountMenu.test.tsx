import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MobileAccountMenu, MobileNotificationLink } from './MobileAccountMenu';
import { readFileSync } from 'node:fs';
const menuStyles = readFileSync('src/components/mobile-account-menu.css', 'utf8');
afterEach(cleanup);
it('keeps the header notification shortcut visible by default, not just on phones', () => {
  const desktopStyles = menuStyles.split('@media')[0];
  expect(desktopStyles).toMatch(/\.mobile-notification-link\s*\{[^}]*display:\s*flex/);
  expect(menuStyles).not.toMatch(/\.mobile-notification-link\s*\{[^}]*display:\s*none/);
});
it('offers a top-bar notification shortcut independently of the collapsed menu', () => {
  render(<MobileNotificationLink />);
  const link = screen.getByRole('link', { name: 'Notifications' });
  expect(link.getAttribute('href')).toBe('/notifications');
  expect(link.textContent).toBe('Notifications');
  expect(link.closest('.mobile-account-menu')).toBeNull();
});
it('shows notification counts on both links independently of message counts and caps large badges',()=>{
  render(<><MobileNotificationLink unreadNotifications={120}/><MobileAccountMenu unread={3} unreadNotifications={120} close={vi.fn()} signOut={vi.fn()}/></>);
  expect(screen.getAllByLabelText('120 unread notifications')).toHaveLength(2);
  expect(screen.getAllByText('99+')).toHaveLength(2);
  expect(screen.getByLabelText('3 unread messages')).toBeTruthy();
  expect(screen.getByRole('link',{name:'Notifications, 120 unread'})).toBeTruthy();
});
it('does not show a notification badge for zero or an unavailable count',()=>{
  const view=render(<MobileNotificationLink unreadNotifications={0}/>);
  expect(screen.queryByTestId('badge-unread-notifications')).toBeNull();
  view.rerender(<MobileNotificationLink/>);
  expect(screen.queryByTestId('badge-unread-notifications')).toBeNull();
});
it('places messages and notifications between profile and sign out, closes on navigation and shows unread count',()=>{
  const close=vi.fn(),signOut=vi.fn();
  render(<MobileAccountMenu unread={3} close={close} signOut={signOut} />);
  expect(screen.getAllByRole('link').map(link=>link.textContent)).toEqual(['Profile','Messages3','Notifications']);
  expect(screen.getByRole('link',{name:/Messages/}).getAttribute('href')).toBe('/messages');
  expect(screen.getByRole('link',{name:'Notifications'}).getAttribute('href')).toBe('/notifications');
  fireEvent.click(screen.getByRole('link',{name:'Notifications'}));
  expect(close).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Sign out'}));
  expect(close).toHaveBeenCalledTimes(2);expect(signOut).toHaveBeenCalledOnce();
});
