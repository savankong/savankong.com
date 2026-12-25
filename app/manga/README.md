# /manga/ — private reader

`savankong.com/manga/` shows one cover per title, read from the private Spaces
bucket. All of it is behind server-side Basic auth. Nothing is in git except
this handler.

- Solo Leveling is one title with two series inside it, set in `UNIVERSES` in
  `_lib/library.ts`: `/manga/solo-leveling/original/` and
  `/manga/solo-leveling/ragnarok/`.
- Any other folder with PDFs in it gets its own cover at `/manga/<folder>/`.
- A series opens its own reader page if it has an `index.html`, otherwise a
  plain list of its PDFs.
- Cover: `cover.jpg`, `.png` or `.webp` next to the PDFs. Without one, the
  browser draws the top of the first chapter's first page.
- In the bucket, Solo Leveling belongs in `manga/solo-leveling/` and Ragnarok
  in `manga/solo-leveling/Ragnarok/`. Until they move there, they are also found
  where they were first uploaded, `manga/` and `manga/Ragnarok/`.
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
