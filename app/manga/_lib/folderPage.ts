// Reader page for a folder under /manga/ that has PDFs but no index.html of
// its own (for example /manga/Ragnarok/). Lists the chapters in number order
// and shows one at a time with pdf.js from /manga/reader-assets/, sized for
// phones and computers. Reading progress is kept in the browser.

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/** Sort key: the first number in the name ("Ch 012 ..." -> 12), then the name. */
function chapterNumber(name: string): number {
  const m = name.match(/\d+(\.\d+)?/)
  return m ? parseFloat(m[0]) : Number.MAX_SAFE_INTEGER
}

export function folderPage(folder: string, files: { name: string; size: number }[]): string {
  const title = folder.replace(/\/$/, '').split('/').pop() || 'Manga'
  const chapters = [...files]
    .sort((a, b) => chapterNumber(a.name) - chapterNumber(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((f) => ({ file: f.name, label: f.name.replace(/\.pdf$/i, ''), mb: Math.round(f.size / 1e5) / 10 }))
  const data = JSON.stringify({ folder, title, chapters }).replace(/</g, '\\u003c')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<style>
  :root { color-scheme: dark; --bg:#0d0e10; --card:#16181d; --line:#2a2d33; --text:#edebe6; --muted:#a3a19b; --accent:#8ea6e8; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  a { color:inherit; }
  header { position:sticky; top:0; z-index:5; display:flex; align-items:center; gap:8px; padding:10px 12px;
           padding-top:max(10px, env(safe-area-inset-top)); background:rgba(13,14,16,.94); border-bottom:1px solid var(--line); backdrop-filter:blur(6px); }
  header h1 { flex:1; margin:0; font-size:17px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .btn { display:inline-flex; align-items:center; justify-content:center; min-height:40px; min-width:40px; padding:0 12px; border:1px solid var(--line);
         border-radius:8px; background:var(--card); color:var(--text); font:inherit; font-size:14px; text-decoration:none; cursor:pointer; }
  .btn:disabled { opacity:.35; cursor:default; }
  .btn.primary { border-color:var(--accent); color:#0d0e10; background:var(--accent); font-weight:600; }
  main { max-width:900px; margin:0 auto; padding:16px 12px 40px; }
  .bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:14px; }
  .progress { flex:1 1 100%; height:6px; border-radius:3px; background:var(--line); overflow:hidden; }
  .progress i { display:block; height:100%; background:var(--accent); }
  .muted { color:var(--muted); font-size:14px; }
  ol { list-style:none; margin:0; padding:0; display:grid; gap:6px; }
  li a { display:flex; justify-content:space-between; gap:10px; padding:12px 14px; border:1px solid var(--line); border-radius:8px; background:var(--card); text-decoration:none; }
  li a.read { color:var(--muted); }
  li a.current { border-color:var(--accent); }
  .pages { display:flex; flex-direction:column; align-items:center; gap:0; }
  .pages canvas { display:block; width:100%; max-width:900px; height:auto; background:#1b1d22; }
  .status { padding:40px 0; text-align:center; color:var(--muted); }
  .end { display:flex; gap:8px; justify-content:center; padding:24px 0; flex-wrap:wrap; }
  .viewer main { padding:0 0 40px; max-width:none; }
  select.btn { max-width:46vw; }
</style>
</head>
<body>
<header>
  <a class="btn" id="back" href="/manga/">&larr; Manga</a>
  <h1 id="title"></h1>
  <button class="btn" id="prev" aria-label="Previous chapter">&lsaquo;</button>
  <select class="btn" id="jump" aria-label="Jump to chapter"></select>
  <button class="btn" id="next" aria-label="Next chapter">&rsaquo;</button>
</header>
<main id="main"></main>
<script type="application/json" id="data">${data}</script>
<script type="module">
const D = JSON.parse(document.getElementById('data').textContent)
const KEY = 'manga-reader:' + D.folder
const state = JSON.parse(localStorage.getItem(KEY) || '{"read":[],"last":null}')
const save = () => localStorage.setItem(KEY, JSON.stringify(state))
const main = document.getElementById('main')
const jump = document.getElementById('jump')
const $prev = document.getElementById('prev'), $next = document.getElementById('next')
const fileUrl = (f) => encodeURIComponent(f)
let pdfjs = null

D.chapters.forEach((c, i) => jump.add(new Option(c.label, String(i))))
jump.add(new Option('All chapters', 'list'), 0)

function go(i) { location.hash = i === null ? '' : 'ch=' + (i + 1) }
function current() { const m = location.hash.match(/ch=(\\d+)/); const i = m ? +m[1] - 1 : null; return i !== null && D.chapters[i] ? i : null }

function renderList() {
  document.body.classList.remove('viewer')
  document.getElementById('title').textContent = D.title
  document.title = D.title
  jump.value = 'list'; $prev.disabled = true; $next.disabled = true
  const total = D.chapters.length, done = D.chapters.filter((c) => state.read.includes(c.file)).length
  const nextIdx = Math.max(0, D.chapters.findIndex((c) => !state.read.includes(c.file)))
  const lastIdx = D.chapters.findIndex((c) => c.file === state.last)
  const resume = lastIdx >= 0 && !state.read.includes(state.last) ? lastIdx : nextIdx
  main.innerHTML = ''
  if (!total) { main.innerHTML = '<p class="status">No chapters in this folder yet.</p>'; return }
  const bar = document.createElement('div'); bar.className = 'bar'
  bar.innerHTML = '<div class="progress"><i style="width:' + (100 * done / total) + '%"></i></div>' +
    '<span class="muted">' + done + ' of ' + total + ' read</span>'
  const cont = document.createElement('button'); cont.className = 'btn primary'
  cont.textContent = (done ? 'Continue: ' : 'Start: ') + D.chapters[resume].label
  cont.onclick = () => go(resume)
  bar.prepend(cont); main.append(bar)
  const ol = document.createElement('ol')
  D.chapters.forEach((c, i) => {
    const li = document.createElement('li'), a = document.createElement('a')
    a.href = '#ch=' + (i + 1)
    if (state.read.includes(c.file)) a.classList.add('read')
    if (i === resume) a.classList.add('current')
    const name = document.createElement('span'); name.textContent = c.label
    const meta = document.createElement('span'); meta.className = 'muted'
    meta.textContent = state.read.includes(c.file) ? 'read' : c.mb + ' MB'
    a.append(name, meta); li.append(a); ol.append(li)
  })
  main.append(ol)
}

let token = 0
async function renderChapter(i) {
  const my = ++token
  const c = D.chapters[i]
  document.body.classList.add('viewer')
  document.getElementById('title').textContent = c.label
  document.title = c.label + ' · ' + D.title
  jump.value = String(i); $prev.disabled = i === 0; $next.disabled = i === D.chapters.length - 1
  state.last = c.file; save()
  window.scrollTo(0, 0)
  main.innerHTML = '<div class="status">Loading…</div>'
  try {
    if (!pdfjs) {
      pdfjs = await import('/manga/reader-assets/pdf.min.mjs')
      pdfjs.GlobalWorkerOptions.workerSrc = '/manga/reader-assets/pdf.worker.min.mjs'
    }
    const doc = await pdfjs.getDocument({ url: fileUrl(c.file), withCredentials: true }).promise
    if (my !== token) return
    const pages = document.createElement('div'); pages.className = 'pages'
    main.innerHTML = ''; main.append(pages)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.min(pages.clientWidth || window.innerWidth, 900)
    const canvases = []
    for (let n = 1; n <= doc.numPages; n++) {
      const cv = document.createElement('canvas'); cv.dataset.page = n
      cv.style.aspectRatio = '0.7'; pages.append(cv); canvases.push(cv)
    }
    const draw = async (cv) => {
      if (cv.dataset.done) return; cv.dataset.done = '1'
      const page = await doc.getPage(+cv.dataset.page)
      const base = page.getViewport({ scale: 1 })
      const vp = page.getViewport({ scale: (width / base.width) * dpr })
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height)
      cv.style.aspectRatio = vp.width + ' / ' + vp.height
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise
    }
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && draw(e.target)), { rootMargin: '1500px 0px' })
    canvases.forEach((cv) => io.observe(cv))
    const end = document.createElement('div'); end.className = 'end'
    const list = document.createElement('a'); list.className = 'btn'; list.href = '#'; list.textContent = 'All chapters'
    end.append(list)
    if (i < D.chapters.length - 1) {
      const nx = document.createElement('button'); nx.className = 'btn primary'
      nx.textContent = 'Next: ' + D.chapters[i + 1].label; nx.onclick = () => go(i + 1); end.append(nx)
    }
    main.append(end)
    new IntersectionObserver((es, o) => {
      if (es.some((e) => e.isIntersecting)) { if (!state.read.includes(c.file)) { state.read.push(c.file); save() } o.disconnect() }
    }).observe(end)
  } catch (err) {
    if (my !== token) return
    main.innerHTML = '<p class="status">Could not open this chapter. <a href="' + fileUrl(c.file) + '">Open the PDF directly</a>.</p>'
    console.error(err)
  }
}

function route() { const i = current(); i === null ? renderList() : renderChapter(i) }
$prev.onclick = () => { const i = current(); if (i > 0) go(i - 1) }
$next.onclick = () => { const i = current(); if (i !== null && i < D.chapters.length - 1) go(i + 1) }
jump.onchange = () => go(jump.value === 'list' ? null : +jump.value)
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return
  if (e.key === 'ArrowLeft') $prev.click()
  if (e.key === 'ArrowRight') $next.click()
})
window.addEventListener('hashchange', route)
route()
</script>
</body>
</html>`
}
