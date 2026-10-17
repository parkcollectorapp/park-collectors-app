import { Globe, Mail, Phone, Sparkles } from 'lucide-react';
import './contact-section.css';

export function ContactSection({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`owner-contact surface ${compact ? 'owner-contact-compact' : ''}`} aria-labelledby="owner-contact-heading">
      <div className="owner-contact-intro">
        <div className="eyebrow"><Sparkles size={14} aria-hidden="true" /> CONTACT JEREMY</div>
        <h2 id="owner-contact-heading" className="story">Jeremy Bratcher</h2>
        <p className="owner-contact-business">Here We Go Vacations</p>
      </div>
      <address className="owner-contact-links">
        <a href="tel:+14705318411"><Phone size={19} aria-hidden="true" /><span><small>Call</small>470-531-8411</span></a>
        <a href="mailto:herewegotravel23@gmail.com"><Mail size={19} aria-hidden="true" /><span><small>Email</small>herewegotravel23@gmail.com</span></a>
        <a href="https://herewegovacations.com" target="_blank" rel="noopener noreferrer"><Globe size={19} aria-hidden="true" /><span><small>Website</small>herewegovacations.com</span></a>
      </address>
    </section>
  );
}

export function ContactPage() {
  return (
    <>
      <div className="title-block reveal">
        <div>
          <div className="eyebrow">HERE TO HELP</div>
          <h1 className="story">Get in touch</h1>
          <p className="intro-copy">Have a question about the collector community or planning your next vacation? Contact Jeremy directly.</p>
        </div>
      </div>
      <ContactSection />
    </>
  );
}
