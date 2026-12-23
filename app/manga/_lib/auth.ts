// Basic auth for /manga/. The credentials live in the MANGA_PASSWD secret as
// "username:pbkdf2-sha256:<iterations>:<salt b64>:<hash b64>", made by
// app/manga/_tools/passwd.mjs. No password is stored anywhere, only the hash.
import { createHash, pbkdf2Sync, timingSafeEqual } from 'node:crypto'

type Entry = { user: string; iterations: number; salt: Buffer; hash: Buffer }

function parse(): Entry | null {
  const raw = process.env.MANGA_PASSWD?.trim()
  if (!raw) return null
  const i = raw.indexOf(':')
  if (i < 1) return null
  // "$" separators (original format) or ":" (current, safe to paste in PowerShell).
  const [scheme, iter, salt, hash] = raw.slice(i + 1).split(/[$:]/)
  const iterations = Number(iter)
  if (scheme !== 'pbkdf2-sha256' || !Number.isInteger(iterations) || iterations < 100_000 || !salt || !hash) {
    console.error('manga: MANGA_PASSWD is set but not in the expected format; /manga/ stays closed (503)')
    return null
  }
  return { user: raw.slice(0, i), iterations, salt: Buffer.from(salt, 'base64'), hash: Buffer.from(hash, 'base64') }
}

// pdf.js makes many range requests per chapter. Hashing every one would be
// slow, so a header that has already passed is remembered (by its SHA-256)
// until the process restarts or the secret changes.
const passed = new Map<string, string>()

// Failed attempts per client, to slow down guessing.
const failures = new Map<string, { count: number; since: number }>()
const WINDOW_MS = 15 * 60_000
const MAX_FAILURES = 10

export type AuthResult = 'ok' | 'denied' | 'locked' | 'unconfigured'

export function checkAuth(header: string | null, client: string): AuthResult {
  const entry = parse()
  if (!entry) return 'unconfigured'

  const f = failures.get(client)
  if (f && Date.now() - f.since < WINDOW_MS && f.count >= MAX_FAILURES) return 'locked'

  if (header?.startsWith('Basic ')) {
    const fingerprint = createHash('sha256').update(header).digest('hex')
    const secret = process.env.MANGA_PASSWD as string
    if (passed.get(fingerprint) === secret) return 'ok'

    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8')
    const sep = decoded.indexOf(':')
    if (sep > 0) {
      const user = decoded.slice(0, sep)
      const password = decoded.slice(sep + 1)
      const got = pbkdf2Sync(password, entry.salt, entry.iterations, entry.hash.length, 'sha256')
      const userOk = user.length === entry.user.length && timingSafeEqual(Buffer.from(user), Buffer.from(entry.user))
      if (timingSafeEqual(got, entry.hash) && userOk) {
        if (passed.size > 100) passed.clear()
        passed.set(fingerprint, secret)
        failures.delete(client)
        return 'ok'
      }
    }
  }

  if (header) {
    const now = Date.now()
    const cur = failures.get(client)
    if (!cur || now - cur.since >= WINDOW_MS) failures.set(client, { count: 1, since: now })
    else cur.count++
    if (failures.size > 10_000) failures.clear()
  }
  return 'denied'
}
