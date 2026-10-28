import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WelcomeGuide } from './WelcomeGuide';

afterEach(cleanup);
describe('app introduction and device installation', () => {
  it('explains real features and switches between iPhone, Android and desktop instructions', () => {
    render(<WelcomeGuide onContinue={() => {}} />);
    for (const heading of ['The catalog','Bucket pages','Your collection & wishlist','Member marketplace','Upcoming designs','Collectors','Messages','Account','Contributing to the guide']) {
      expect(screen.getByRole('heading', {name:heading})).toBeTruthy();
    }
    expect(screen.getByRole('tabpanel').textContent).toContain('Add to Home Screen');
    fireEvent.click(screen.getByRole('tab', {name:'Android'}));
    expect(screen.getByRole('tabpanel').textContent).toContain('Create shortcut');
    expect(screen.getByRole('tabpanel').textContent).toContain('three dots');
    fireEvent.click(screen.getByRole('tab', {name:'Computer'}));
    expect(screen.getByRole('tabpanel').textContent).toContain('Install this site as an app');
    expect(screen.getByRole('tabpanel').textContent).toContain('Add to Dock');
    expect(screen.getByRole('tabpanel').textContent).toContain('An internet connection is required');
    fireEvent.keyDown(screen.getByRole('tab', {name:'Computer'}), {key:'Home'});
    expect(screen.getByRole('tab', {name:'iPhone & iPad'}).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', {name:'iPhone & iPad'}), {key:'ArrowRight'});
    expect(screen.getByRole('tab', {name:'Android'}).getAttribute('aria-selected')).toBe('true');
  });
  it('preserves the exact welcome text, disables completion while saving, and supports reopening', () => {
    const done = vi.fn();
    const text = 'Hi Alex, welcome!\n\n— Jeremy, Here We Go Vacations';
    const view = render(<WelcomeGuide welcomeMessage={text} onContinue={done} isSaving error="Please retry" />);
    expect(screen.getByTestId('text-welcome-message').textContent).toBe(text);
    expect(screen.getByRole('button', {name:'Saving…'})).toHaveProperty('disabled',true);
    expect(screen.getByRole('alert').textContent).toBe('Please retry');
    view.rerender(<WelcomeGuide onContinue={done} revisit />);
    fireEvent.click(screen.getByRole('button', {name:'Go to catalog'}));
    expect(done).toHaveBeenCalledOnce();
    expect(screen.getByText(/Revisit this tour from Account/)).toBeTruthy();
  });
});
