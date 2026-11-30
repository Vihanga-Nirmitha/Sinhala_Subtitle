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

## Deploy (Vercel, free)

1. Push this folder to GitHub, then import it at https://vercel.com/new.
2. Add the env vars from `.env.local` and set `NEXT_PUBLIC_SITE_URL` to your real domain (e.g. `https://sinhalasubs.lk`). This is used for canonical URLs and the sitemap.
3. In Firebase → Authentication → Settings → **Authorized domains**, add your domain.
4. Submit `https://your-domain/sitemap.xml` in Google Search Console.

## SEO features
- Server-rendered pages cached for 10 minutes (fast, and low Firestore usage)
- Per-page titles/descriptions ("<Film> (Year) Sinhala Subtitles | සිංහල උපසිරැසි"), canonical URLs, Open Graph
- JSON-LD structured data (Movie / TVSeries, Breadcrumbs, WebSite search box)
- `sitemap.xml` and `robots.txt` generated automatically; 18+ pages are excluded from indexing
- `lang="si"` with the Noto Sans Sinhala font

Note: new uploads appear on public pages within ~10 minutes because of the cache (`revalidate` in each page).
