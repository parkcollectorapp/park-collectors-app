import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { carrierTrackingUrl, OrderTracking } from './OrderTracking';

afterEach(cleanup);
describe('order tracking details', () => {
  it('shows the carrier, full number and a safe carrier link', () => {
    render(<OrderTracking order={{ id:'test', state:'shipped', carrier:'USPS', trackingNumber:'9400 1111 2222 3333 4444 55' }} />);
    expect(screen.getByText('USPS')).toBeTruthy();
    expect(screen.getByText('9400 1111 2222 3333 4444 55')).toBeTruthy();
    const link=screen.getByRole('link',{name:'Track package'});
    expect(link.getAttribute('href')).toBe('https://tools.usps.com/go/TrackConfirmAction?tLabels=9400%201111%202222%203333%204444%2055');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/Shipment confirmed/)).toBeTruthy();
  });
  it.each(['UPS Ground','FedEx Ground','DHL Express'])('links %s tracking to the carrier', carrier => {
    const url=carrierTrackingUrl(carrier,'TEST-123');
    expect(url).toContain('https://');
    expect(url).toContain('TEST-123');
  });
  it('does not mistake a purchased label for a shipment', () => {
    render(<OrderTracking order={{id:'test',state:'paid',carrier:'USPS',trackingNumber:'123'}} />);
    expect(screen.getByText(/awaiting shipment confirmation/)).toBeTruthy();
    expect(screen.queryByText(/^Shipment confirmed/)).toBeNull();
  });
  it('retains unknown carriers and numbers without inventing a link', () => {
    render(<OrderTracking order={{id:'test',state:'shipped',carrier:'Other Carrier',trackingNumber:'ABC-123'}} />);
    expect(screen.getByText('ABC-123')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(carrierTrackingUrl('javascript:alert(1)','123')).toBeNull();
  });
  it('shows a clear waiting state when tracking is absent', () => {
    render(<OrderTracking order={{id:'test',state:'paid',carrier:null,trackingNumber:null}} />);
    expect(screen.getByText(/Tracking hasn’t been added yet/)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('null')).toBeNull();
  });
  it('keeps tracking visible after delivery', () => {
    render(<OrderTracking order={{id:'test',state:'released',carrier:'UPS',trackingNumber:'1Z123'}} />);
    expect(screen.getByRole('link',{name:'Track package'})).toBeTruthy();
    expect(screen.getByText('Delivery confirmed.')).toBeTruthy();
  });
});
