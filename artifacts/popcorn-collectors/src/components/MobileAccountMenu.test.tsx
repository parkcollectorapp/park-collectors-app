import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MobileAccountMenu } from './MobileAccountMenu';
afterEach(cleanup);
it('places messages and notifications between profile and sign out, closes on navigation and shows unread count',()=>{
  const close=vi.fn(),signOut=vi.fn();
  render(<MobileAccountMenu unread={3} close={close} signOut={signOut} />);
  expect(screen.getAllByRole('link').map(link=>link.textContent)).toEqual(['Profile','Messages3','Notifications']);
  expect(screen.getByRole('link',{name:/Messages/}).getAttribute('href')).toBe('/messages');
  expect(screen.getByRole('link',{name:'Notifications'}).getAttribute('href')).toBe('/account?section=notifications');
  fireEvent.click(screen.getByRole('link',{name:'Notifications'}));
  expect(close).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Sign out'}));
  expect(close).toHaveBeenCalledTimes(2);expect(signOut).toHaveBeenCalledOnce();
});
