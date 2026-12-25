// Private manga library at /manga/, with one folder per series. Every file (page, assets, PDFs) comes from
// the private Spaces bucket, and only after Basic auth passes on the server.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NextResponse, type NextRequest } from 'next/server'
import { checkAuth } from '../_lib/auth'
import { chapterPage, libraryPage, resolve, UNIVERSES, universePage } from '../_lib/library'
import { fetchObject, keyFor, storageReady } from '../_lib/storage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// pdf.js, used by the cover pages to draw a cover from a PDF's first page.
const COVER_ASSETS = new Set(['pdf.min.mjs', 'pdf.worker.min.mjs'])

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  css: 'text/css; charset=utf-8',
  map: 'application/json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  bcmap: 'application/octet-stream',
  wasm: 'application/wasm',
}

// Local-only helpers from the source folder: never served even if uploaded.
const BLOCKED = /(^|\/)(start reader\.bat|serve\.ps1|readme(\.[a-z]+)?)$/i

function baseHeaders(): Headers {
  return new Headers({
    // Cloudflare sits in front of the app: never let it (or anyone) cache these.
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  })
}

function plain(status: number, text: string, extra?: Record<string, string>): NextResponse {
  const h = baseHeaders()
  h.set('Content-Type', 'text/plain; charset=utf-8')
  for (const [k, v] of Object.entries(extra ?? {})) h.set(k, v)
  return new NextResponse(text, { status, headers: h })
}

function html(body: string, headOnly: boolean): NextResponse {
  const h = baseHeaders()
  h.set('Content-Type', TYPES.html)
  return new NextResponse(headOnly ? null : body, { status: 200, headers: h })
}

async function handle(req: NextRequest, segments: string[] | undefined, headOnly: boolean) {
  const client = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  const auth = checkAuth(req.headers.get('authorization'), client)
  if (auth === 'unconfigured') return plain(503, 'Not available.')
  if (auth === 'locked') return plain(429, 'Too many attempts. Try again later.', { 'Retry-After': '900' })
  if (auth !== 'ok') return plain(401, 'Authentication required.', { 'WWW-Authenticate': 'Basic realm="manga", charset="UTF-8"' })

  // Folders must end in a slash so the page's relative links resolve under them.
  const pathname = req.nextUrl.pathname
  if (!pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(pathname)) {
    const h = baseHeaders()
    h.set('Location', `${pathname}/`)
    return new NextResponse(null, { status: 308, headers: h })
  }

  const parts = (segments ?? []).map((s) => decodeURIComponent(s))
  if (parts.some((p) => p === '' || p === '.' || p === '..' || p.includes('/') || p.includes('\\'))) {
    return plain(400, 'Bad path.')
  }
  const path = parts.join('/')
  if (BLOCKED.test(path)) return plain(404, 'Not found.')
  if (!storageReady()) return plain(503, 'Storage not configured.')

  try {
    if (parts[0] === 'cover-assets') {
      if (parts.length !== 2 || !COVER_ASSETS.has(parts[1])) return plain(404, 'Not found.')
      const file = await readFile(join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build', parts[1]))
      const h = baseHeaders()
      h.set('Content-Type', TYPES.mjs)
      h.set('Cache-Control', 'private, max-age=86400')
      return new NextResponse(headOnly ? null : new Uint8Array(file), { status: 200, headers: h })
    }
    if (parts.length === 0) return html(await libraryPage(), headOnly)
    if (parts.length === 1 && Object.hasOwn(UNIVERSES, parts[0])) return html(await universePage(parts[0]), headOnly)

    const { series, universe, rest } = resolve(parts)
    const isFolder = pathname.endsWith('/')
    const file = isFolder ? (rest ? `${rest}/index.html` : 'index.html') : rest
    // A file at the very top of the bucket folder has no series.
    const keys = parts.length === 1 && !isFolder ? [path] : series.roots.map((root) => root + file)
    const range = req.headers.get('range')
    let obj = null
    for (const key of keys) {
      obj = await fetchObject(keyFor(key), range, headOnly)
      if (obj) break
    }
    if (!obj && isFolder && !rest) {
      const list = await chapterPage(series, universe)
      if (list) return html(list, headOnly)
    }
    if (!obj) return plain(404, 'Not found.')
    const h = baseHeaders()
    const ext = (file || path).split('.').pop()?.toLowerCase() ?? ''
    h.set('Content-Type', TYPES[ext] ?? 'application/octet-stream')
    h.set('Accept-Ranges', 'bytes')
    if (obj.length !== undefined) h.set('Content-Length', String(obj.length))
    if (obj.range) h.set('Content-Range', obj.range)
    if (obj.etag) h.set('ETag', obj.etag)
    if (obj.lastModified) h.set('Last-Modified', obj.lastModified.toUTCString())
    if (ext === 'pdf') h.set('Content-Disposition', 'inline')
    return new NextResponse(headOnly ? null : obj.body, { status: obj.status, headers: h })
  } catch (err) {
    if ((err as { status?: number }).status === 416) return plain(416, 'Range not satisfiable.')
    console.error('manga: storage error', err)
    return plain(502, 'Storage error.')
  }
}

type Ctx = { params: Promise<{ path?: string[] }> }

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, (await params).path, false)
}

export async function HEAD(req: NextRequest, { params }: Ctx) {
  return handle(req, (await params).path, true)
}
