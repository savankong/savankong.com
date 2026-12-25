// Reads the reader's files from the private Spaces bucket the site already
// uses (SPACES_* env), under the MANGA_PREFIX folder (default "manga/").
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, S3Client, S3ServiceException } from '@aws-sdk/client-s3'

let _client: S3Client | null = null

function client(): S3Client {
  if (!_client) {
    const region = process.env.SPACES_REGION || 'nyc3'
    _client = new S3Client({
      region: 'us-east-1', // Spaces ignores this; the endpoint picks the region
      endpoint: process.env.SPACES_ENDPOINT || `https://${region}.digitaloceanspaces.com`,
      forcePathStyle: process.env.SPACES_PATH_STYLE === '1',
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: process.env.SPACES_KEY || '',
        secretAccessKey: process.env.SPACES_SECRET || '',
      },
    })
  }
  return _client
}

export function storageReady(): boolean {
  return Boolean(process.env.SPACES_KEY && process.env.SPACES_SECRET && process.env.SPACES_BUCKET)
}

export function keyFor(path: string): string {
  const prefix = process.env.MANGA_PREFIX ?? 'manga/'
  return prefix + path
}

export type Fetched = {
  status: 200 | 206
  body: ReadableStream | null
  length?: number
  range?: string
  etag?: string
  lastModified?: Date
}

/** null when the object doesn't exist. Throws on other storage errors. */
export async function fetchObject(key: string, range: string | null, headOnly: boolean): Promise<Fetched | null> {
  const Bucket = process.env.SPACES_BUCKET as string
  try {
    if (headOnly) {
      const h = await client().send(new HeadObjectCommand({ Bucket, Key: key }))
      return { status: 200, body: null, length: h.ContentLength, etag: h.ETag, lastModified: h.LastModified }
    }
    const r = await client().send(new GetObjectCommand({ Bucket, Key: key, Range: range ?? undefined }))
    return {
      status: r.ContentRange ? 206 : 200,
      body: r.Body ? (r.Body.transformToWebStream() as ReadableStream) : null,
      length: r.ContentLength,
      range: r.ContentRange,
      etag: r.ETag,
      lastModified: r.LastModified,
    }
  } catch (err) {
    if (err instanceof S3ServiceException) {
      const code = err.$metadata?.httpStatusCode
      if (code === 404 || err.name === 'NoSuchKey' || err.name === 'NotFound') return null
      if (code === 416) throw Object.assign(new Error('range'), { status: 416 })
    }
    throw err
  }
}

export type Listing = { folders: string[]; files: string[] }

/** Names directly inside one folder of the bucket (prefix ends in "/"). */
export async function listFolder(prefix: string): Promise<Listing> {
  const out: Listing = { folders: [], files: [] }
  let token: string | undefined
  do {
    const r = await client().send(
      new ListObjectsV2Command({ Bucket: process.env.SPACES_BUCKET, Prefix: prefix, Delimiter: '/', ContinuationToken: token }),
    )
    for (const p of r.CommonPrefixes ?? []) if (p.Prefix) out.folders.push(p.Prefix.slice(prefix.length, -1))
    for (const o of r.Contents ?? []) if (o.Key && o.Key !== prefix) out.files.push(o.Key.slice(prefix.length))
    token = r.IsTruncated ? r.NextContinuationToken : undefined
  } while (token)
  return out
}
