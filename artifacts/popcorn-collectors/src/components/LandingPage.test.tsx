import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LandingPage } from './LandingPage';

const status=vi.hoisted(()=>({
  data:undefined as undefined | {freeYearSpotsLeft:number;freeYearLimit:number;monthlyPrice:string;catalogCount?:number},
  isError:false,isFetching:false,refetch:vi.fn(),
}));
vi.mock('@/hooks/use-membership',()=>({useMembershipStatus:()=>status}));
describe('public landing membership offer',()=>{
  beforeEach(()=>{
    status.data={freeYearSpotsLeft:48,freeYearLimit:50,monthlyPrice:'$4.99',catalogCount:360};
    status.isError=false;status.isFetching=false;status.refetch.mockReset();
  });
  afterEach(cleanup);
  it('shows six ordered sections and live free offers linking into existing signup',()=>{
    const {container}=render(<LandingPage />);
    expect(container.querySelectorAll('section')).toHaveLength(6);
    expect(container.querySelector('.lp-sign')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Here We Go Vacations' })).toBeNull();
    expect(container.querySelector('.lp-logo')).toBeTruthy();
    expect(screen.getByRole('heading',{level:1}).textContent).toBe('The Park Collectors App');
    expect(screen.getByRole('heading',{name:'Everything your collection needs'})).toBeTruthy();
    for(const position of ['hero','pricing','final']){
      expect(screen.getByTestId(`text-spots-${position}`).textContent).toBe('48 of 50 free-year spots left');
      const link=screen.getByTestId(`link-join-${position}`);
      expect(link.getAttribute('href')).toBe('/sign-up');
      expect(link.textContent).toContain('Claim your free-year spot');
    }
    expect(screen.getByTestId('link-signin-hero').getAttribute('href')).toBe('/sign-in');
    expect(container.querySelectorAll('details')).toHaveLength(5);
    expect(container.textContent).not.toMatch(/founding|founder|forever/i);
    expect(container.textContent).toContain('First 50 Members get the app FREE for the 1st year');
    expect(container.textContent).toContain('$49.99');
    expect(container.textContent).toContain('$126');
    expect(container.querySelector('a[href="/privacy"]')).toBeTruthy();
    expect(screen.getByText(/All 360 premium buckets/)).toBeTruthy();
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('360 cataloged designs');
  });
  it('uses the live catalog count rather than a fixed catalog size',()=>{
    const view=render(<LandingPage />);
    status.data={...status.data!,catalogCount:361};
    view.rerender(<LandingPage />);
    expect(screen.getByText(/All 361 premium buckets/)).toBeTruthy();
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('361 cataloged designs');
    expect(screen.queryByText(/All 360 premium buckets/)).toBeNull();
  });
  it('switches every offer when the same live count reaches zero',()=>{
    const view=render(<LandingPage />);
    status.data={...status.data!,freeYearSpotsLeft:0};
    view.rerender(<LandingPage />);
    for(const position of ['hero','pricing','final']){
      expect(screen.getByTestId(`link-join-${position}`).textContent).toContain('Join now — choose a membership plan');
      expect(screen.getByTestId(`text-spots-${position}`).textContent).toContain('All 50 free-year spots are claimed');
      expect(screen.getByTestId(`text-spots-${position}`).textContent).toContain('$49.99');
    }
    expect(screen.queryByText('Claim your free-year spot')).toBeNull();
  });
  it('does not invent availability while loading or on error and supports retry',()=>{
    status.data=undefined;
    const view=render(<LandingPage />);
    expect(screen.getByTestId('text-spots-hero').textContent).toContain('Checking');
    expect(screen.getByTestId('link-join-hero').textContent).toContain('Join the collectors');
    status.isError=true;view.rerender(<LandingPage />);
    fireEvent.click(screen.getByTestId('button-retry-hero'));
    expect(status.refetch).toHaveBeenCalledOnce();
    expect(screen.queryByText(/48 of 50/)).toBeNull();
  });
});
