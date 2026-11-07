import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeScreenInstall } from './HomeScreenInstall';

beforeEach(() => { localStorage.clear(); vi.stubGlobal('matchMedia', () => ({ matches: false })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Home Screen installation help', () => {
  it('opens both instructions without blocking the catalog and remembers dismissal per member', () => {
    const view = render(<HomeScreenInstall memberId="test-a" />);
    expect(screen.queryByText('iPhone & iPad (Safari)')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Show iPhone & Android instructions'}));
    expect(screen.getByText('iPhone & iPad (Safari)')).toBeTruthy();
    expect(screen.getByText('Android (Chrome)')).toBeTruthy();
    expect(screen.getByText('Open as Web App')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name: 'Dismiss Home Screen tip'}));
    expect(view.container.textContent).toBe('');
    view.unmount();
    const again = render(<HomeScreenInstall memberId="test-a" />);
    expect(again.container.textContent).toBe('');
    again.unmount();
    render(<HomeScreenInstall memberId="test-b" />);
    expect(screen.getByRole('button', {name: 'Dismiss Home Screen tip'})).toBeTruthy();
  });
  it('keeps Account instructions available even after dismissal or installation', () => {
    localStorage.setItem('home-screen-tip:test-a', 'dismissed');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(<HomeScreenInstall memberId="test-a" permanent />);
    expect(screen.getByRole('heading', {name: 'Install on your phone'})).toBeTruthy();
    expect(screen.getByText('iPhone & iPad (Safari)')).toBeTruthy();
    expect(screen.getByText('Android (Chrome)')).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'Dismiss Home Screen tip'})).toBeNull();
  });
  it('does not advertise installation when already running as an installed app', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const view = render(<HomeScreenInstall memberId="test-a" />);
    expect(view.container.textContent).toBe('');
  });
});
