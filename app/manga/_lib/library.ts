// The page at /manga/ that lists every series, and a plain chapter list for a
// series folder that has no reader page (index.html) of its own.
import { keyFor, listFolder, type Listing } from './storage'

// Solo Leveling was uploaded straight into the top of the manga/ folder. It
// now lives at /manga/solo-leveling/; files not yet moved into that folder in
// the bucket are still found at the top (see route.ts).
export const TOP_LEVEL_SERIES = 'solo-leveling'

const NOT_SERIES = new Set(['reader-assets'])
const TITLES: Record<string, string> = { ragnarok: 'Solo Leveling: Ragnarok' }

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
const pdfs = (l: Listing) => l.files.filter((f) => /\.pdf$/i.test(f))

export function titleFor(folder: string): string {
  return TITLES[folder.toLowerCase()] ?? folder.replace(/[-_]+/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase())
}

function page(title: string, back: boolean, items: { href: string; name: string; note?: string }[]): string {
  const rows = items
    .map((i) => `<li><a href="${esc(i.href)}"><span>${esc(i.name)}</span>${i.note ? `<small>${esc(i.note)}</small>` : ''}</a></li>`)
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --fg: #17181a; --dim: #62666d; --line: #dfe1e5; --hover: #f3f4f6 }
@media (prefers-color-scheme: dark) { :root { --bg: #111214; --fg: #f0f1f3; --dim: #9ba0a8; --line: #2b2d31; --hover: #1b1d20 } }
body { margin: 0; background: var(--bg); color: var(--fg); font: 1.0625rem/1.4 system-ui, sans-serif }
main { max-width: 40rem; margin: 0 auto; padding: 3rem 1.25rem }
h1 { margin: 0 0 1.5rem; font-size: 1.75rem }
ul { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line) }
li { border-bottom: 1px solid var(--line) }
li a { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; padding: 1rem .5rem; color: inherit; text-decoration: none; overflow-wrap: anywhere }
li a:hover { background: var(--hover) }
a:focus-visible { outline: 2px solid currentColor; outline-offset: -2px }
small { flex: none; color: var(--dim); font-size: .875rem }
.back { display: inline-block; margin-bottom: 1rem; color: var(--dim) }
</style>
</head>
<body><main>
${back ? '<a class="back" href="/manga/">All manga</a>\n' : ''}<h1>${esc(title)}</h1>
${rows ? `<ul>\n${rows}\n</ul>` : '<p>Nothing here yet.</p>'}
</main></body>
</html>
`
}

/** Every series folder in the bucket, so a new upload appears by itself. */
export async function libraryPage(): Promise<string> {
  const top = await listFolder(keyFor(''))
  const folders = new Set(top.folders.filter((f) => !NOT_SERIES.has(f)))
  const loose = pdfs(top).length
  if (loose) folders.add(TOP_LEVEL_SERIES)

  const series = await Promise.all(
    [...folders].map(async (folder) => {
      const own = top.folders.includes(folder) ? pdfs(await listFolder(keyFor(`${folder}/`))).length : 0
      const count = folder === TOP_LEVEL_SERIES ? Math.max(own, loose) : own
      return { href: `/manga/${encodeURIComponent(folder)}/`, name: titleFor(folder), note: count ? `${count} chapter${count === 1 ? '' : 's'}` : undefined }
    }),
  )
  return page('Manga', false, series.sort((a, b) => byName(a.name, b.name)))
}

/** Chapter list for a folder with no index.html, or null if it has no PDFs. */
export async function chapterPage(folder: string): Promise<string | null> {
  const files = pdfs(await listFolder(keyFor(`${folder}/`))).sort(byName)
  if (!files.length) return null
  return page(titleFor(folder), true, files.map((f) => ({ href: encodeURIComponent(f), name: f.replace(/\.pdf$/i, '') })))
}
