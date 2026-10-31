// Read-only public-source collection. Produces review candidates in /tmp, not catalog records.
// Images remain source-hosted URLs; this script never downloads or copies image files.
import { mkdir, writeFile } from 'node:fs/promises';

const output = '/tmp/park-reference-research';
const clean = s => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&rsquo;|&#8217;/g, '’')
  .replace(/&lsquo;|&#8216;/g, '‘').replace(/&quot;/g, '"')
  .replace(/&ndash;|&#8211;/g, '–').replace(/&mdash;|&#8212;/g, '—')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const get = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
};
async function concurrent(items, task, count = 4) {
  let at = 0;
  const result = [];
  await Promise.all(Array.from({ length: count }, async () => {
    while (at < items.length) result.push(await task(items[at++]));
  }));
  return result;
}
const image = html => {
  for (const m of html.matchAll(/<img\b([^>]+)>/g)) {
    const attrs = m[1];
    const url = attrs.match(/\bdata-src="([^"]+)"/)?.[1] || attrs.match(/\bsrc="([^"]+)"/)?.[1];
    if (url && /^https?:|^\/\//.test(url) && /\.(jpg|jpeg|png|webp)(?:\?|$)/i.test(url)) {
      return { url: url.startsWith('//') ? `https:${url}` : url, alt: clean(attrs.match(/\balt="([^"]*)"/)?.[1] || '') };
    }
  }
  return null;
};

async function pins() {
  const maps = await concurrent(Array.from({ length: 13 }, (_, i) => `https://disneypinsblog.com/sitemap_articles_${i + 1}.xml`), u => get(u).catch(() => ''));
  const urls = [...new Set(maps.flatMap(s => [...s.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]))
    .filter(u => /new-disney-pins-(january|february|march|april|may|june|july|august|september|october)-2026-week-\d/.test(u)))];
  const pages = await concurrent(urls, async sourceUrl => {
    try {
      const html = await get(sourceUrl);
      const reportedOn = (html.match(/<time[^>]*datetime="([^"]+)/)?.[1] || html.match(/"datePublished":\s*"([^"]+)/)?.[1] || '').slice(0, 10);
      const sourceTitle = clean(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/ [–-] Disney Pins Blog$/, '');
      let body = html.slice(html.indexOf('New Pins at Disney Parks |', html.indexOf('article-template__content')));
      body = body.split(/In case you missed it|In Case You Missed It/)[0];
      let resorts = [], current = null;
      const items = [];
      for (const m of body.matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>|<li\b[^>]*>([\s\S]*?)<\/li>|<img\b([^>]+)>/g)) {
        if (m[1]) {
          const heading = clean(m[1]);
          resorts = /Shared|DLR & WDW|WDW & DLR/i.test(heading) ? ['Walt Disney World', 'Disneyland Resort']
            : /Walt Disney World/i.test(heading) ? ['Walt Disney World']
              : /Disneyland/i.test(heading) ? ['Disneyland Resort'] : [];
          current = null;
        } else if (m[2]) {
          const strong = m[2].match(/<strong[^>]*>([\s\S]*?)<\/strong>/);
          if (!strong || !resorts.length) { current = null; continue; }
          const name = clean(strong[1]).replace(/:\s*$/, '');
          const evidence = clean(m[2]);
          if (!/pin/i.test(name)) { current = null; continue; }
          const dateText = evidence.match(/(?:Available starting on|Released on|Available on|Releases on)[\s\S]*?([A-Z][a-z]+ \d{1,2}, 2026)/)?.[1];
          const releaseDate = dateText ? new Date(`${dateText} 12:00:00 UTC`).toISOString().slice(0, 10) : null;
          const price = evidence.match(/\$\d+(?:\.\d{2})?/)?.[0] || null;
          const edition = evidence.match(/Limited edition of [\d,]+|Limited release|Open edition/i)?.[0] || '';
          const exclusive = evidence.match(/Annual Passholder exclusive|Disney Visa Cardmember exclusive|Disney Vacation Club [^.]*exclusive/i)?.[0] || '';
          current = { category: 'pins', name, year: 2026, resorts: [...resorts], location: '', releaseDate, reportedOn, price,
            notes: [edition, exclusive].filter(Boolean).map(s => `${s}.`).join(' '),
            imageUrl: '', imageCredit: 'Disney Pins Blog', sourceUrl, sourceTitle, evidence };
          items.push(current);
        } else if (m[3] && current && !current.imageUrl) {
          const found = image(`<img ${m[3]}>`);
          if (found) { current.imageUrl = found.url; current.imageAlt = found.alt; }
        }
      }
      return { sourceUrl, items: items.filter(i => i.imageUrl && i.reportedOn.startsWith('2026') && i.reportedOn <= '2026-10-31' && (!i.releaseDate || i.releaseDate <= '2026-10-31')) };
    } catch (error) { return { sourceUrl, error: String(error), items: [] }; }
  });
  await writeFile(`${output}/pins.json`, JSON.stringify(pages.flatMap(p => p.items), null, 2));
  console.log('Pins:', urls.length, 'weekly source pages;', pages.flatMap(p => p.items).length, 'review candidates;', pages.filter(p => p.error).length, 'fetch errors');
}

function compactContent(html) {
  return html.split(/For the latest Disney Parks news|Related posts:|Related Posts/)[0]
    .replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g, '')
    .replace(/<img\b[^>]+>/g, tag => {
      const found = image(tag);
      return found ? `\n[PHOTO ${found.alt}](${found.url})\n` : '';
    })
    .replace(/<\/(?:p|h[1-6]|li)>/g, '\n').replace(/<[^>]*>/g, ' ')
    .split('\n').map(clean).filter(Boolean).join('\n');
}
async function wordpress() {
  const all = new Map();
  for (const [term, pages] of [['loungefly', 3], ['headband', 5], ['medallions', 1]]) {
    for (let page = 1; page <= pages; page++) {
      const url = `https://wdwnt.com/wp-json/wp/v2/posts?search=${term}&after=2026-01-01T00:00:00&before=2026-11-01T00:00:00&per_page=100&page=${page}&_fields=id,date,link,title,content`;
      const rows = JSON.parse(await get(url));
      for (const row of rows) {
        const title = clean(row.title.rendered);
        if (/Universal|Cruise|Disney Adventure\b(?! World)|Price Increase|Raises Price|Discount|Restock|Coming Soon|Preview|First Look|Revealed|Announces|Announced|Will Debut|Mystery.*Plush|Create.?Your.?Own/i.test(title)) continue;
        if (!/Loungefly|Ear Headband|Ears|Medallion|Full List.*Merchandise|Collection.*(?:Arrives|Available)|(?:Arrive|Available).*Collection/i.test(title)) continue;
        if (!/Disneyland|Walt Disney World|EPCOT|Magic Kingdom|Hollywood Studios|Animal Kingdom|Tokyo|DisneySea|Disney Springs|Disney.?s .*Resort|Paris|Hong Kong|Shanghai/.test(title)) continue;
        const html = row.content.rendered;
        const sections = html.split(/(?=<h[234]\b)/i).filter(part => {
          const heading = clean(part.match(/^<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/i)?.[1] || '');
          return /loungefly|ear headband|ears|medallion/i.test(heading) || (/medallion/i.test(title) && !/solar|trash|recycl|penny machine/i.test(title));
        }).map(compactContent).filter(Boolean);
        if (sections.length) all.set(row.id, { date: row.date.slice(0, 10), title, url: row.link, sections });
      }
    }
  }
  const docs = [...all.values()];
  await writeFile(`${output}/park-articles.json`, JSON.stringify(docs, null, 2));
  console.log('Park merchandise:', docs.length, 'articles;', docs.reduce((n, p) => n + p.sections.length, 0), 'candidate sections');
}

await mkdir(output, { recursive: true });
if (process.argv.includes('--pins')) await pins();
if (process.argv.includes('--merch')) await wordpress();
