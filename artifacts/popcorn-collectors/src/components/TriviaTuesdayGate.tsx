import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import './trivia-tuesday.css';

const TRIVIA_DATE = '2026-11-17';
const CASEY_BUCKET_PATH = '/bucket/92';

const choices = [
  { value: 'A', label: 'It lights up when you open the lid.' },
  { value: 'B', label: 'It pops out—and it actually works, you can blow it!' },
  { value: 'C', label: 'It plays the “Casey Jr.” theme song.' },
] as const;

function easternDateKey(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function TriviaTuesdayGate() {
  const [open, setOpen] = useState(() => easternDateKey(new Date()) === TRIVIA_DATE);
  const [selected, setSelected] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  if (!open) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setSubmitted(true);
  }

  return <div className="tt-backdrop" data-testid="trivia-backdrop">
    <section className="tt-dialog" role="dialog" aria-modal="true" aria-labelledby="tt-title" data-testid="dialog-trivia-tuesday">
      <img
        className="tt-art"
        src={`${import.meta.env.BASE_URL}images/trivia-tuesday-2026-11-17.jpg`}
        alt="Tuesday Trivia: Popcorn Bucket Edition"
      />
      <div className="tt-content">
        <p className="tt-eyebrow">🧠🍿 TRIVIA TUESDAY, COLLECTORS! 🍿🧠</p>
        {submitted ? <>
          <h1 className="story" id="tt-title">Thanks for playing!</h1>
          <p className="tt-copy">Your guess is in. The answer drops tomorrow in the group, so we’re keeping it a surprise today.</p>
          <p className="tt-bonus">Bonus bragging rights if you own Casey Jr.—does yours still whistle?</p>
          <Link className="tt-catalog-link" href={CASEY_BUCKET_PATH} data-testid="link-casey-catalog">View Casey Jr. in the catalog</Link>
          <button className="button-gold tt-continue" type="button" onClick={() => setOpen(false)} data-testid="button-trivia-continue">
            Continue to the app
          </button>
        </> : <>
          <h1 className="story" id="tt-title">Put those bucket brains to work</h1>
          <p className="tt-copy">No Googling—honor system!</p>
          <form onSubmit={submit}>
            <fieldset className="tt-answers">
              <legend>Casey Jr. Circus Train rolled into Magic Kingdom in April 2019. What’s special about the whistle on Casey Jr.’s smokestack?</legend>
              {choices.map(choice => <label className={`tt-choice${selected === choice.value ? ' tt-choice-selected' : ''}`} key={choice.value}>
                <input
                  type="radio"
                  name="trivia-answer"
                  value={choice.value}
                  checked={selected === choice.value}
                  onChange={event => setSelected(event.target.value)}
                />
                <span className="tt-letter">{choice.value}</span>
                <span>{choice.label}</span>
              </label>)}
            </fieldset>
            <Link className="tt-catalog-link" href={CASEY_BUCKET_PATH} data-testid="link-casey-catalog">Find Casey Jr. in the catalog</Link>
            <p className="tt-bonus">Bonus bragging rights if you own this one—does yours still whistle?</p>
            <p className="tt-reveal">✅ The answer drops tomorrow right here in the group.</p>
            <button className="button-gold tt-continue" type="submit" disabled={!selected} data-testid="button-trivia-submit">Submit my guess</button>
          </form>
        </>}
      </div>
    </section>
  </div>;
}
