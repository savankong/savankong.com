// The cover pages: /manga/ (one cover per title), a universe page such as
// /manga/solo-leveling/ (one cover per series in it), and a plain chapter list
// for a series folder that has no reader page (index.html) of its own.
import { keyFor, listFolder, type Listing } from './storage'

export type Series = {
  slug: string
  title: string
  /** Bucket folders under manga/ to look in, first match wins. */
  roots: string[]
  /** Where its cover links, when that isn't the series' own folder. */
  href?: string
}
type Universe = { title: string; series: Series[] }

// Solo Leveling and Ragnarok were uploaded to manga/ and manga/Ragnarok/. The
// later roots keep them working there until they move into manga/solo-leveling/.
export const UNIVERSES: Record<string, Universe> = {
  'solo-leveling': {
    title: 'Solo Leveling',
    series: [
      { slug: 'original', title: 'Solo Leveling', roots: ['solo-leveling/original/', 'solo-leveling/', ''] },
      {
        slug: 'ragnarok',
        title: 'Solo Leveling: Ragnarok',
        roots: ['solo-leveling/ragnarok/', 'solo-leveling/Ragnarok/', 'ragnarok/', 'Ragnarok/'],
        // The Solo Leveling reader page has a Ragnarok tab.
        href: '/manga/solo-leveling/original/#/ragnarok',
      },
    ],
  },
}

// Folders that belong to a universe, so they don't also get their own cover.
const NOT_TITLES = new Set(['reader-assets', 'ragnarok', ...Object.keys(UNIVERSES)])

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
const pdfs = (l: Listing) => l.files.filter((f) => /\.pdf$/i.test(f)).sort(byName)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const titleFor = (folder: string) => folder.replace(/[-_]+/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase())
const single = (folder: string): Series => ({ slug: folder, title: titleFor(folder), roots: [`${folder}/`] })

type Card = { href: string; title: string; note: string; image?: string; pdf?: string }

const STYLE = `
:root { color-scheme: light dark; --bg: #fff; --fg: #17181a; --dim: #62666d; --line: #dfe1e5; --hover: #f3f4f6 }
@media (prefers-color-scheme: dark) { :root { --bg: #111214; --fg: #f0f1f3; --dim: #9ba0a8; --line: #2b2d31; --hover: #1b1d20 } }
* { box-sizing: border-box }
body { margin: 0; background: var(--bg); color: var(--fg); font: 1.0625rem/1.4 system-ui, sans-serif }
main { max-width: 64rem; margin: 0 auto; padding: 2.5rem 1.25rem }
main.narrow { max-width: 40rem }
h1 { margin: 0 0 1.5rem; font-size: 1.75rem }
ul { margin: 0; padding: 0; list-style: none }
a { color: inherit; text-decoration: none }
a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px }
.back { display: inline-block; margin-bottom: 1rem; color: var(--dim) }
.back:hover, .covers a:hover strong { text-decoration: underline }
.covers { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 100%), 1fr)); gap: 1.75rem 1.25rem }
.covers a, .covers strong, .covers small { display: block }
.cover { position: relative; display: grid; place-items: center; aspect-ratio: 2 / 3; margin-bottom: .625rem; padding: 1rem; overflow: hidden; border: 1px solid var(--line); border-radius: 6px; background: var(--hover); color: var(--dim); text-align: center }
.cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: top }
.covers strong { font-weight: 600; line-height: 1.3 }
.covers small { color: var(--dim); font-size: .875rem }
.chapters { border-top: 1px solid var(--line) }
.chapters li { border-bottom: 1px solid var(--line) }
.chapters a { display: block; padding: 1rem .5rem; overflow-wrap: anywhere }
.chapters a:hover { background: var(--hover) }`

// Draws the top of a PDF's first page as the cover, and keeps the small
// picture in this browser so the PDF isn't opened again on the next visit.
const COVER_SCRIPT = `
const W = 480, H = 720
const jobs = [...document.querySelectorAll('[data-pdf]')]
const show = (el, src) => { const img = new Image(); img.alt = ''; img.src = src; el.append(img) }
const key = (el) => 'manga-cover:' + el.dataset.pdf
const todo = jobs.filter((el) => {
  let saved
  try { saved = localStorage.getItem(key(el)) } catch {}
  if (saved) show(el, saved)
  return !saved
})
if (todo.length) {
  const pdfjs = await import('/manga/cover-assets/pdf.min.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = '/manga/cover-assets/pdf.worker.min.mjs'
  for (const el of todo) {
    let task
    try {
      task = pdfjs.getDocument({ url: el.dataset.pdf, disableAutoFetch: true, disableStream: true })
      const page = await (await task.promise).getPage(1)
      const size = page.getViewport({ scale: 1 })
      const scale = Math.max(W / size.width, H / size.height)
      const canvas = document.createElement('canvas')
      canvas.width = W
      canvas.height = H
      const viewport = page.getViewport({ scale, offsetX: (W - size.width * scale) / 2 })
      await page.render({ canvas, viewport }).promise
      const src = canvas.toDataURL('image/jpeg', 0.82)
      show(el, src)
      try { localStorage.setItem(key(el), src) } catch {}
    } catch (err) {
      console.warn('No cover for', el.dataset.pdf, err)
    } finally {
      task?.destroy()
    }
  }
}`

function shell(title: string, main: string, opts: { back?: { href: string; name: string }; narrow?: boolean; script?: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<style>${STYLE}
</style>
</head>
<body><main${opts.narrow ? ' class="narrow"' : ''}>
${opts.back ? `<a class="back" href="${esc(opts.back.href)}">← ${esc(opts.back.name)}</a>\n` : ''}<h1>${esc(title)}</h1>
${main}
</main>${opts.script ? `\n<script type="module">${opts.script}\n</script>` : ''}</body>
</html>
`
}

function coverPage(title: string, cards: Card[], back?: { href: string; name: string }): string {
  const items = cards.map((c) => {
    const pdf = !c.image && c.pdf ? ` data-pdf="${esc(c.pdf)}"` : ''
    const image = c.image ? `<img src="${esc(c.image)}" alt="">` : ''
    return `<li><a href="${esc(c.href)}"><span class="cover"${pdf}><span aria-hidden="true">${esc(c.title)}</span>${image}</span><strong>${esc(c.title)}</strong><small>${esc(c.note)}</small></a></li>`
  })
  const main = items.length ? `<ul class="covers">\n${items.join('\n')}\n</ul>` : '<p>Nothing here yet.</p>'
  return shell(title, main, { back, script: cards.some((c) => !c.image && c.pdf) ? COVER_SCRIPT : undefined })
}

/** The folder a series' chapters are in, or null if there are none. */
async function find(series: Series): Promise<{ root: string; listing: Listing } | null> {
  const listings = await Promise.all(series.roots.map((root) => listFolder(keyFor(root))))
  const i = listings.findIndex((l) => pdfs(l).length > 0)
  return i < 0 ? null : { root: series.roots[i], listing: listings[i] }
}

const url = (path: string) => `/manga/${path.split('/').map(encodeURIComponent).join('/')}`

async function card(series: Series, href: string): Promise<Card | null> {
  const found = await find(series)
  if (!found) return null
  const chapters = pdfs(found.listing)
  const image = found.listing.files.find((f) => /^cover\.(jpe?g|png|webp)$/i.test(f))
  return {
    href,
    title: series.title,
    note: plural(chapters.length, 'chapter', 'chapters'),
    image: image && url(found.root + image),
    pdf: url(found.root + chapters[0]),
  }
}

async function universeCards(slug: string): Promise<Card[]> {
  const cards = await Promise.all(UNIVERSES[slug].series.map((s) => card(s, s.href ?? `/manga/${slug}/${s.slug}/`)))
  return cards.filter((c) => c !== null)
}

// The Solo Leveling reader used to be at /manga/ itself, so send saved links
// such as /manga/#/c/50 on to where it is now.
const OLD_LINKS = `<script>if (location.hash.startsWith('#/')) location.replace('/manga/solo-leveling/original/' + location.hash)</script>`

/** /manga/: one cover per title. A newly uploaded folder appears by itself. */
export async function libraryPage(): Promise<string> {
  const top = await listFolder(keyFor(''))
  const titles = await Promise.all([
    ...Object.entries(UNIVERSES).map(async ([slug, u]): Promise<Card | null> => {
      const cards = await universeCards(slug)
      return cards.length ? { ...cards[0], href: `/manga/${slug}/`, title: u.title, note: `${cards.length} series` } : null
    }),
    ...top.folders.filter((f) => !NOT_TITLES.has(f.toLowerCase())).map((f) => card(single(f), url(`${f}/`))),
  ])
  const page = coverPage('Manga', titles.filter((c) => c !== null).sort((a, b) => byName(a.title, b.title)))
  return page.replace('<title>', () => `${OLD_LINKS}\n<title>`)
}

/** /manga/<universe>/: one cover per series in it. */
export async function universePage(slug: string): Promise<string> {
  return coverPage(UNIVERSES[slug].title, await universeCards(slug), { href: '/manga/', name: 'All manga' })
}

/** Chapter list for a series with no index.html, or null if it has no PDFs. */
export async function chapterPage(series: Series, universe?: string): Promise<string | null> {
  const found = await find(series)
  if (!found) return null
  const rows = pdfs(found.listing).map((f) => `<li><a href="${esc(encodeURIComponent(f))}">${esc(f.replace(/\.pdf$/i, ''))}</a></li>`)
  const back = universe ? { href: `/manga/${universe}/`, name: UNIVERSES[universe].title } : { href: '/manga/', name: 'All manga' }
  return shell(series.title, `<ul class="chapters">\n${rows.join('\n')}\n</ul>`, { back, narrow: true })
}

export type Target = { series: Series; universe?: string; rest: string }

/** Which series a path belongs to, and the file inside it. */
export function resolve(parts: string[]): Target {
  const [first, second] = parts
  const universe = Object.hasOwn(UNIVERSES, first) ? UNIVERSES[first] : undefined
  if (!universe) return { series: single(first), rest: parts.slice(1).join('/') }
  const series = universe.series.find((s) => s.slug === second)
  if (series) return { series, universe: first, rest: parts.slice(2).join('/') }
  // e.g. ../reader-assets/ from a series' reader page
  return { series: universe.series[0], universe: first, rest: parts.slice(1).join('/') }
}
