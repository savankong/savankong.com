# /manga/ — private reader

`savankong.com/manga/` lists every series folder in the private Spaces bucket.
Each one opens at `/manga/<folder>/`: its own reader page if the folder has an
`index.html`, otherwise a plain list of its PDFs. All of it is behind
server-side Basic auth. Nothing is in git except this handler.

- A new folder with PDFs in it appears in the list by itself.
- Solo Leveling is at `/manga/solo-leveling/`. Files are looked up in the
  bucket's `manga/solo-leveling/` folder first, then at the top of `manga/`,
  where they were first uploaded.
- Files: `kong-home` bucket, `manga/` folder (env `MANGA_PREFIX` to change).
  Uses the site's existing `SPACES_*` settings.
- Credentials: the `MANGA_PASSWD` secret on the App Platform **web** component,
  one line `username:pbkdf2-sha256$...`. Without it every request gets 503.
- Every response is `Cache-Control: private, no-store` (so Cloudflare never
  caches a file) and `X-Robots-Tag: noindex`.
- 10 wrong passwords from one IP in 15 minutes locks that IP out for 15 minutes.

## Change the password
Run `node app/manga/_tools/passwd.mjs <username>` (or `--random`), paste the
printed line over `MANGA_PASSWD` in DigitalOcean (App → Settings → web →
Environment Variables), save. The app redeploys and the old password stops working.

## Add or update chapters
`_tools/compress.ps1` makes smaller copies; `_tools/upload.ps1` copies them to
the bucket (resumable, never deletes).

## Take it offline
Fastest: delete `MANGA_PASSWD` in DigitalOcean (every request then gets 503).
For good: remove `app/manga/` and the `skipTrailingSlashRedirect` line in
`next.config.ts`, then delete the `manga/` folder in the bucket from the
DigitalOcean Spaces console.
