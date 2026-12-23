# /manga/ — private reader

`savankong.com/manga/` serves a static pdf.js reader (index.html, reader-assets/,
robots.txt and the chapter PDFs) from the private Spaces bucket, behind
server-side Basic auth. Nothing is in git except this handler.

- Files: `savankong-manga` bucket (private), `manga/` folder (env `MANGA_PREFIX` to change).
  Read with the `SPACES_*` settings on the App Platform service (key limited to this bucket).
- Credentials: the `MANGA_PASSWD` secret on the App Platform **web** component,
  one line `username:pbkdf2-sha256:...` (older `$`-separated values still work). Without it every request gets 503.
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

## Ragnarok and other sub-folders
Put PDFs in a sub-folder of the bucket's `manga/` folder, e.g. `manga/Ragnarok/`
(locally `S:\Manga\Ragnarok\`). `/manga/Ragnarok/` then shows a generated
chapter list (sorted by the first number in each file name) and a phone-friendly
reader using the same pdf.js files, behind the same password. Progress is kept
in the browser. A sub-folder with its own index.html uses that instead.
