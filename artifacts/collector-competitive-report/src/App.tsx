import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowUpRight, Download, Search } from 'lucide-react';

type Alternative = { name: string; type: string; pricing: string; strength: string; gap: string; sources: number[] };
type MatrixRow = { feature: string; weight: number; park: string; magic: string; pop: string; pics: string; hobby: string; ebay: string };
type Source = { id: number; label: string; url: string; supports: string };
type Report = {
  title: string; subtitle: string; date: string; summary: string; positioning: string;
  recommendations: { rank: string; title: string; text: string; why: string }[];
  currentCapabilities: string[]; alternatives: Alternative[]; matrix: MatrixRow[]; matrixNote: string;
  map: { xAxis: string; yAxis: string; points: { name: string; x: number; y: number }[]; note: string; takeaways: string[] };
  whitespace: { title: string; text: string }[];
  actionPlan: { when: string; title: string; steps: string; measure: string }[];
  pageCopy: {
    scope: string;
    executiveRecommendations: { rank: string; title: string; text: string }[];
    alternativesIntro: string;
    alternativesCaveat: string;
    matrixHowToRead: string;
    matrixSourcesByColumn: string;
    mapIntro: string;
    practicalRule: string;
    actionIntro: string;
    successLine: string;
    sourcesIntro: string;
  };
  sources: Source[]; methodNote: string;
};

const PAGE_WIDTH = 816;

function Sheet({ children, page, eyebrow, title, id }: { children: ReactNode; page: string; eyebrow: string; title: string; id?: string }) {
  return (
    <section className="page-fit" id={id} aria-label={`Page ${page}: ${eyebrow}`}>
      <article className="sheet">
        <header className="sheet-header">
          <span className="sheet-brand">The Park Collectors App</span>
          <span>Competitive review / Dec 2026</span>
        </header>
        <div className="sheet-content">
          <div className="page-eyebrow">{eyebrow}</div>
          <h2>{title}</h2>
          {children}
        </div>
        <footer className="sheet-footer">
          <span>First-party app review + cited public product sources</span>
          <span className="page-number">{page.padStart(2, '0')}</span>
        </footer>
      </article>
    </section>
  );
}

function App() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [scale, setScale] = useState(1);
  const reportUrl = `${import.meta.env.BASE_URL}report-data.json`;
  const pdfUrl = `${import.meta.env.BASE_URL}competitive-analysis.pdf`;

  async function loadReport() {
    setError(false);
    try {
      const response = await fetch(reportUrl);
      if (!response.ok) throw new Error('Report data could not be loaded.');
      setReport(await response.json() as Report);
    } catch {
      setError(true);
    }
  }

  useEffect(() => { void loadReport(); }, []);

  useEffect(() => {
    const measure = () => setScale(Math.min(1, Math.max(0.2, (window.innerWidth - 24) / PAGE_WIDTH)));
    measure();
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, []);

  const alternatives = useMemo(() => {
    if (!report) return [];
    const term = query.trim().toLocaleLowerCase();
    if (!term) return report.alternatives;
    return report.alternatives.filter((item) =>
      [item.name, item.type, item.strength, item.gap, item.pricing].some((text) => text.toLocaleLowerCase().includes(term)),
    );
  }, [report, query]);

  const pageScale = { '--page-scale': scale } as CSSProperties;
  if (error) return <main className="load-error" role="alert">The report could not be loaded.<button type="button" onClick={() => void loadReport()}>Try again</button></main>;
  if (!report) return <main className="loading" aria-label="Loading report"><div className="skeleton" /></main>;

  return (
    <div className="report" style={pageScale}>
      <a className="skip-link" href="#page-1">Skip to report pages</a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#page-1" aria-label={`${report.title} competitive review`}>
            <span className="brand-mark" aria-hidden="true">PC</span><span>Collector intelligence</span>
          </a>
          <nav className="nav-links" aria-label="Jump to report page">
            <a href="#page-1">Summary</a><a href="#page-2">Landscape</a><a href="#page-3">Comparison</a><a href="#page-4">Map</a><a href="#page-5">Opportunities</a><a href="#page-6">Action plan</a><a href="#page-7">Sources</a>
          </nav>
          <div className="pdf-actions">
            <a className="pdf-link" href={pdfUrl} target="_blank" rel="noreferrer" aria-label="Open canonical seven-page report PDF in a new tab">Open PDF <ArrowUpRight size={13} aria-hidden="true" /></a>
            <a className="download-link" href={pdfUrl} download="competitive-analysis.pdf" aria-label="Download canonical seven-page report PDF"><Download size={14} aria-hidden="true" /><span>Download</span></a>
          </div>
        </div>
      </header>

      <main className="report-pages" aria-label="Competitive review, seven pages">
        <Sheet page="1" eyebrow="Executive summary" title={report.title} id="page-1">
          <div className="cover-subtitle">{report.subtitle}<span>{report.date} | {report.pageCopy.scope}</span></div>
          <div className="position-callout">
            <div className="mini-label">Positioning</div>
            <p>{report.positioning}</p>
          </div>
          <div className="short-answer">
            <h3>The short answer</h3>
            <p>{report.summary}</p>
          </div>
          <div className="priority-heading">Three moves that would make it stand out</div>
          <div className="priority-list">
            {report.pageCopy.executiveRecommendations.map((item) => (
              <article className="priority-item" key={item.rank}>
                <span className="priority-number">{item.rank}</span>
                <div><h4>{item.title}</h4><p>{item.text}</p></div>
              </article>
            ))}
          </div>
        </Sheet>

        <Sheet page="2" eyebrow="Competitive landscape" title="Different jobs. Different strengths." id="page-2">
          <p className="page-intro">{report.pageCopy.alternativesIntro}</p>
          <label className="search-label" htmlFor="alternative-search"><Search size={14} aria-hidden="true" /><span className="sr-only">Filter alternatives by name or capability</span><input id="alternative-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search alternatives" data-testid="input-alternative-search" /></label>
          {alternatives.length ? <div className="alternative-list" aria-live="polite">
            {alternatives.map((item) => (
              <article className="alternative-row" key={item.name} data-testid={`card-alternative-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
                <div className="alternative-title"><h3>{item.name}</h3><span>{item.type}</span></div>
                <div className="alternative-detail">
                  <p><b>Pricing:</b> {item.pricing}</p>
                  <p><b>Strength:</b> {item.strength}</p>
                  <p><b>Gap / lesson:</b> {item.gap}</p>
                </div>
                <div className="card-sources">Sources {item.sources.map((id, index) => <span key={id}>{index > 0 ? ' ' : ' '}<a href={`#source-${id}`} aria-label={`Jump to source ${id}`}>[{id}]</a></span>)}</div>
              </article>
            ))}
          </div> : <p className="no-results" role="status">No alternatives match “{query}”. Clear the search to see the full review.</p>}
          <p className="page-caveat">{report.pageCopy.alternativesCaveat}</p>
        </Sheet>

        <Sheet page="3" eyebrow="Feature comparison" title="Capabilities collectors actually notice" id="page-3">
          <p className="matrix-intro">{report.matrixNote}</p>
          <div className="matrix-frame" role="region" aria-label="Feature comparison table" tabIndex={0}>
            <table className="matrix">
              <thead><tr>
                <th scope="col">Capability</th><th scope="col">Wt.</th><th scope="col">Park app</th><th scope="col">MagicPin</th><th scope="col">PIN &amp; POP</th><th scope="col">PinPics</th><th scope="col">hobbyDB</th><th scope="col">eBay</th>
              </tr></thead>
              <tbody>{report.matrix.map((row) => <tr key={row.feature}>
                <th scope="row">{row.feature}</th><td>{row.weight}</td><td>{row.park}</td><td>{row.magic}</td><td>{row.pop}</td><td>{row.pics}</td><td>{row.hobby}</td><td>{row.ebay}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="how-to-read">
            <h3>How to read this</h3>
            <p>{report.pageCopy.matrixHowToRead}</p>
            <p>{report.pageCopy.matrixSourcesByColumn}</p>
          </div>
        </Sheet>

        <Sheet page="4" eyebrow="Positioning map" title="The open space is the park-merchandise journey" id="page-4">
          <p className="page-intro map-lede">{report.pageCopy.mapIntro}</p>
          <div className="map-area">
            <div className="map-chart" role="img" aria-label={`Directional positioning map. Horizontal: ${report.map.xAxis}. Vertical: ${report.map.yAxis}.`}>
              <div className="chart-y-labels"><span>{report.map.yAxis.split('→')[1]?.trim()}</span><span>{report.map.yAxis.split('→')[0]?.trim()}</span></div>
              <div className="chart-plot">
                <div className="plot-grid" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
                {report.map.points.map((point) => <span key={point.name} className={`plot-point ${point.name === report.title ? 'featured' : ''}`} style={{ left: `${point.x * 10}%`, bottom: `${point.y * 10}%` }}>{point.name}</span>)}
              </div>
              <div className="chart-x-labels"><span>{report.map.xAxis.split('→')[0]?.trim()}</span><span>{report.map.xAxis.split('→')[1]?.trim()}</span></div>
            </div>
          </div>
          <div className="map-note-block">
            <span className="mini-label">What the map says</span>
            <ul>{report.map.takeaways.map((takeaway) => <li key={takeaway}>{takeaway}</li>)}</ul>
            <p className="chart-caveat">{report.map.note}</p>
          </div>
        </Sheet>

        <Sheet page="5" eyebrow="White space and opportunities" title="Win by being the trusted park collector cabinet" id="page-5">
          <div className="opportunity-list">
            {report.whitespace.map((item, index) => (
              <article className="opportunity" key={item.title}>
                <span className="opportunity-index">0{index + 1}</span>
                <div><h3>{item.title}</h3><p>{item.text}</p></div>
              </article>
            ))}
          </div>
          <div className="trust-rule">
            <div className="mini-label">A practical product rule</div>
            <p>{report.pageCopy.practicalRule}</p>
          </div>
        </Sheet>

        <Sheet page="6" eyebrow="Action plan" title="A focused 90-day path to differentiation" id="page-6">
          <p className="page-intro">{report.pageCopy.actionIntro}</p>
          <div className="plan-list">
            {report.actionPlan.map((item) => (
              <article className="plan-row" key={item.when}>
                <div className="plan-time">{item.when}</div>
                <div className="plan-content">
                  <h3>{item.title}</h3>
                  <p>{item.steps}</p>
                  <p className="measure"><b>Measure:</b> {item.measure}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="success-line"><span>Success is not feature count.</span><p>{report.pageCopy.successLine}</p></div>
        </Sheet>

        <Sheet page="7" eyebrow="Sources and limitations" title="Source notes" id="page-7">
          <p className="source-intro">{report.pageCopy.sourcesIntro}</p>
          <div className="source-grid">
            {[report.sources.slice(0, 6), report.sources.slice(6)].map((column, columnIndex) => (
              <div className="source-column" key={columnIndex}>
                {column.map((source) => (
                  <article className="source-item" key={source.id} id={`source-${source.id}`}>
                    <span className="source-id">[{source.id}]</span>
                    <div>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.label} <ArrowUpRight size={10} aria-hidden="true" /></a> : <strong>{source.label}</strong>}
                      {source.url && <span className="source-url">{source.url}</span>}
                      <p>{source.supports}</p>
                    </div>
                  </article>
                ))}
              </div>
            ))}
          </div>
          <div className="limitations">
            <h3>Limitations</h3>
            <p>{report.methodNote}</p>
          </div>
          <div className="final-pdf"><a href={pdfUrl} target="_blank" rel="noreferrer">Open the canonical seven-page PDF <ArrowUpRight size={12} aria-hidden="true" /></a><a href={pdfUrl} download="competitive-analysis.pdf"><Download size={12} aria-hidden="true" /> Download PDF</a></div>
        </Sheet>
      </main>
      <footer className="site-footer">
        <span>{report.title} / {report.subtitle}</span><a href="#page-1"><ArrowDown size={12} aria-hidden="true" /> Back to page one</a><span>{report.date}</span>
      </footer>
    </div>
  );
}

export default App;
