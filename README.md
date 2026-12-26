# SinhalaSubs – Sinhala subtitle website

Next.js 15 (App Router) + Firebase Firestore + Tailwind CSS. Free to host (Vercel + Firebase Spark plan).

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Without Firebase keys the site runs in **demo mode** with sample data.

## Pages

| URL | What it is |
|---|---|
| `/` | Landing page: latest, most popular, movies, TV series, categories |
| `/subtitle/<slug>` | Film/series page: poster, Sinhala description, subtitle file list (TV grouped by season, one file per episode) |
| `/category/<slug>` | movies, tv-series, english, hindi, tamil, telugu, malayalam, korean, japanese, chinese, anime, adult (18+) |
| `/search?q=` | Search |
| `/get/<slug>/<id>` | Download page: two ad steps (5 s each), then the file. One step for 30 min after a full unlock |
| `/advertise` | Sponsor spots and contact details (sponsors are set in `src/lib/sponsors.ts`) |
| `/download/<id>` | Downloads a file (adds a UTF-8 BOM so Sinhala shows correctly in players) and counts the download |
| `/admin` | Admin panel: add/edit titles, upload subtitle files |

Categories are defined in `src/lib/categories.ts`. Add a new one there and it shows up everywhere.

## Connect Firebase (free Spark plan)

1. Create a project at https://console.firebase.google.com.
2. **Build → Firestore Database → Create database** (production mode).
3. **Build → Authentication → Sign-in method → enable Email/Password**, then **Users → Add user** (your admin login).
4. **Project settings → Your apps → Add web app** and copy the config values into `.env.local` (copy `.env.example` first).
5. Deploy the security rules and indexes:
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore --project <your-project-id>
   ```
6. Open `/admin` and sign in. The page shows your user UID. In Firestore, create the collection `admins` with a document whose **ID is that UID** (any field, e.g. `role: "admin"`). Reload, and you're an admin.

### Why subtitles are stored in Firestore, not Firebase Storage
Firebase Storage now needs the paid Blaze plan for new projects. Subtitle files are small text files (usually under 150 KB), so each one is stored as a Firestore document (limit 900 KB per file). This keeps everything on the free plan. Posters are image URLs (TMDB poster links work well, e.g. `https://image.tmdb.org/t/p/w500/...`).

### Data model
- `titles/{slug}`: title, type (`movie`/`tv`), language, categories[], Sinhala description, poster, downloads, …
- `subtitles/{id}`: titleSlug, season, episode, release, fileName, translator, size, downloads
- `subtitleContents/{id}`: the file text (kept separate so lists stay fast)
- `meta/searchIndex`: one small document listing all titles (used for search + sitemap = 1 read)
- `admins/{uid}`: who may write

## Admin API (add films with curl)

Server-only env vars (in `.env.local` and in Vercel → Settings → Environment Variables):

- `ADMIN_API_KEY`: a long random secret. Every request must send `Authorization: Bearer <ADMIN_API_KEY>`.
- `FIREBASE_SERVICE_ACCOUNT_KEY`: Firebase console → Project settings → **Service accounts** → **Generate new private key**. Base64-encode the downloaded JSON file:
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\service-account.json"))
  ```
  Paste the output as the value. Keep the JSON file private and never commit it.

### Add or update a film: `POST /api/admin/titles`
```bash
curl -X POST https://your-site/api/admin/titles \
  -H "Authorization: Bearer $ADMIN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title":"Inception","year":2010,"type":"movie","language":"english",
       "genres":["Action","Sci-Fi"],"imdbRating":8.8,"runtime":"2h 28m",
       "poster":"https://image.tmdb.org/t/p/w500/....jpg",
       "description":"සිංහල විස්තරය..."}'
```
- **Required:** `title`.
- **Optional:** `type` (`movie` | `tv`), `year`, `language` (english, hindi, tamil, telugu, malayalam, korean, japanese, chinese), `genres` (array or comma-separated string), `description` (Sinhala), `titleSi`, `poster`, `backdrop`, `imdbId`, `imdbRating`, `runtime`, `anime`, `adult`, `slug`.
- **Responses:** `201` when the film is created, or `200` when that slug already exists (the fields you send are merged in). The response contains the `slug` and the page `url`.

### Upload a subtitle file: `POST /api/admin/titles/{slug}/subtitles`
```bash
curl -X POST https://your-site/api/admin/titles/inception-2010/subtitles \
  -H "Authorization: Bearer $ADMIN_API_KEY" \
  -F file=@Inception.2010.1080p.BluRay.Sinhala.srt \
  -F release=1080p.BluRay -F translator="Your Name"
```
- **TV series:** each episode is a separate upload. Season and episode are read from file names like `Show.S01E02.srt`, or you can pass `-F season=1 -F episode=2`.
- **File size limit:** 900 KB per file.
- **One file per request.** A file name can exist only once per film, or per episode for a TV series. Sending the same name again returns `409 Conflict`.

### Upload a whole folder (one request per file)
```powershell
npm run upload-subs -- leo-2023 "C:\Users\PC\Documents\subtitle\new\leo\subs"
npm run upload-subs -- breaking-bad-2008 "D:\subs\bb\s01" --site https://www.sinhalasubtitle.com --translator "Name"
```
- **Optional flags:** `--site` (default `http://localhost:3000`), `--release`, `--translator`, `--season`.
- **Safe to re-run:** files that are already uploaded are skipped.

Changes made through the API appear on the site immediately; they don't wait for the 10-minute cache.

## Deploy (Vercel, free)

1. Push this folder to GitHub, then import it at https://vercel.com/new.
2. Add the env vars from `.env.local` and set `NEXT_PUBLIC_SITE_URL` to your real domain (this site: `https://www.sinhalasubtitle.com`). This is used for canonical URLs and the sitemap.
3. In Firebase → Authentication → Settings → **Authorized domains**, add your domain.
4. Submit `https://your-domain/sitemap.xml` in Google Search Console.

## SEO features
- Server-rendered pages cached for 10 minutes (fast, and low Firestore usage)
- Per-page titles/descriptions ("<Film> (Year) Sinhala Subtitles | සිංහල උපසිරැසි"), canonical URLs, Open Graph
- JSON-LD structured data (Movie / TVSeries, Breadcrumbs, WebSite search box)
- `sitemap.xml` and `robots.txt` generated automatically; 18+ pages are excluded from indexing
- `lang="si"` with the Noto Sans Sinhala font

Note: new uploads appear on public pages within ~10 minutes because of the cache (`revalidate` in each page).
