import { Globe, Mail, Phone, Sparkles } from 'lucide-react';
import './contact-section.css';

export function ContactSection({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`owner-contact surface ${compact ? 'owner-contact-compact' : ''}`} aria-labelledby="owner-contact-heading">
      <div className="owner-contact-intro">
        <div className="eyebrow"><Sparkles size={14} aria-hidden="true" /> YOUR FEEDBACK MATTERS</div>
        <h2 id="owner-contact-heading" className="story">Contact Builder</h2>
        <p className="owner-contact-business">Jeremy Bratcher · Here We Go Vacations</p>
        <p className="owner-contact-feedback">This app is in constant development. We're always looking for suggestions or ways to improve. Your feedback is important in this process. Please share with us any comments or suggestions.</p>
      </div>
      <address className="owner-contact-links">
        <a href="tel:+14705318411"><Phone size={19} aria-hidden="true" /><span><small>Call</small>470-531-8411</span></a>
        <a href="mailto:herewegotravel23@gmail.com"><Mail size={19} aria-hidden="true" /><span><small>Email</small>herewegotravel23@gmail.com</span></a>
        <a href="https://herewegovacations.com" target="_blank" rel="noopener noreferrer"><Globe size={19} aria-hidden="true" /><span><small>Website</small>herewegovacations.com</span></a>
      </address>
    </section>
  );
}

