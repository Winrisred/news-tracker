# AI & BigTech News Tracker

**Current version: v3.37** (2026-12)

Versioning rule: every pushed change set bumps the minor version. The badge next to "News Tracker" in the page header always shows the deployed version — if the badge matches this number, you're seeing the latest. (Data-only refreshes — e.g. the Books export — don't bump the version; it tracks the site's code and design.)

Automated news aggregator that collects AI and BigTech headlines from RSS feeds and the AISI blog, stores them in Google Sheets, and displays them on a privacy-friendly web dashboard installable as a PWA.

Four pages, one identity:

- **Headlines** (`index.html`) — the wire desk: hourly headlines from major outlets, filtered by publication, company and topic.
- **Voices** (`voices.html`) — the reading room: essays & commentary from a curated roster of 29 AI voices (newsletters, blogs, and press coverage) in four desks: Researchers & Builders, Industry & Chips, Policy & China, Culture & Society. The landing view is a grid of author squares (portrait or styled placeholder, desk-colored); clicking a square opens that voice's posts. No keyword filtering — the roster is curated by author.
- **Books** (`books.html`) — the bookshelf: the books labelled `AIBestBook` in my private arxiu (PocketBase on the home NUC), exported to a static shelf with self-hosted covers. Update it on demand with one command **in the arxiu project**: `scripts/update-books-newstracker.sh` (it runs the export, then commits & pushes this repo). Covers are rendered from each book's own PDF — the right edition by construction — falling back to an online lookup only for records without one, and to a typographic spine placeholder when nothing is found. Named "Books" here to avoid colliding with the Arxiu app's own Library.
- **Incidents** (`incidents.html`) — the accountability ledger: ~2,250 documented AI incidents from the [AIAAIC Repository](https://www.aiaaic.org/aiaaic-repository) (CC BY-SA 4.0, fetched from its public sheet) plus a live stream of new reports from the [AI Incident Database](https://incidentdatabase.ai) RSS. A third stream, ~570 AI lawsuits from GW's [Database of AI Litigation](https://blogs.gwu.edu/law-eti/ai-litigation-database/) (DAIL), is read once a week with GW's permission, each case with DAIL's one-line description credited and linked to its case page (see DAIL notes below); the page shows the stream, and credits DAIL, once the sheet holds DAIL cases. The sources stay as parallel streams with distinct visuals (petrol-blue registry rows with taxonomy chips, sienna report rows with snippets, plum lawsuit rows with court, status and themes) — never merged or deduplicated across each other. Filters by source, year, sector, and full-text search. Where AIID incidents show, a line points to the [harm taxonomy of MIT's AI Incident Tracker](https://airisk.mit.edu/ai-incident-tracker/harm-taxonomy), which rates every AIID incident on 13 kinds of harm (CC BY 4.0, but only totals are public, so the ratings can't be shown per card yet). The DAIL view swaps Sector for nine themes (DAIL's 237 issue labels grouped by what a case is about), Active/Inactive, and an order by newest additions, latest court activity, or filing date.

## Setup

### 1. Google Sheet + Apps Script

1. Create a new Google Sheet
2. **Extensions > Apps Script**, paste the contents of `google-apps-script/ai-bigtech-news.gs`, save (Ctrl+S)
3. Run **setupSheets** (function dropdown > Run), grant permissions
4. Run **fetchNews** to test — check the "All News" sheet
5. Run **createHourlyTrigger** to automate (fetches every hour)

### 2. Publish the Sheet as CSV

1. **File > Share > Publish to web** — sheet: **All News**, format: **CSV**, click **Publish**, copy URL
2. In `index.html`, replace the `SHEET_CSV_URL` value with your URL

### 3. Host on GitHub Pages

Push to a GitHub repo, then **Settings > Pages > Source: main branch**. Live at `https://yourusername.github.io/news-tracker/`.

### 4. Voices page (separate Sheet + script)

1. Create a **second, separate** Google Sheet (keeps essays fully apart from news)
2. **Extensions > Apps Script**, paste `google-apps-script/voices.gs`, save
3. Run **setupSheets**, then **fetchVoices** to test — check the "All Posts" sheet
4. Run **createSixHourTrigger** to automate (essays are weekly-ish; 6 h is plenty)
5. **File > Share > Publish to web** — sheet: **All Posts**, format: **CSV** — and paste the URL into `VOICES_CSV_URL` in `voices.html`

Until the CSV URL is set, `voices.html` shows demo content (marked as such).

Tabs are auto-ordered after each fetch, matching the news sheet: **Summary** → **All Posts** → monthly tabs newest-first (e.g. `2026-08`), all sorted newest-on-top and auto-reformatted. The `Voices Tracker` menu also has **Rebuild monthly tabs** (one-time backfill of monthly tabs from existing rows — run it once after upgrading an older sheet) and **Reformat all sheets**.

The roster lives in the `VOICES` array at the top of `voices.gs` — add a voice by adding one line (any RSS/Atom feed works: Substack, Ghost, WordPress, plain blogs). For voices without a feed, use a Bing News search RSS URL (`https://www.bing.com/news/search?q=...&format=rss`) with `type: "gnews"` — it collects press coverage by and about them, and the script unwraps Bing's redirect links into direct article URLs. (Google News query URLs also work but their links bounce via a redirect + EU consent wall.)

Every voice wears its **desk's color**; within a desk, voices are told apart by a small geometric **mark** (filled/outlined circle, diamond, triangle, square, hexagon) assigned in `VOICE_SHAPES` in `voices.html` — unknown voices get one by hash.

**Author photos**: each grid square looks for `images/voices/<slug>.jpg` — the slug is the lowercase name with non-alphanumerics as hyphens (`zvi-mowshowitz.jpg`, `swyx-alessio.jpg`, `timothy-b-lee.jpg`; full list in `images/voices/README.md`). Drop a photo in and it appears with an automatic duotone treatment (grayscale over the desk-color wash) so portraits from different sources look like one consistent set; square-ish crops work best. Without a photo, the tile shows the voice's shape mark and initials on the navy gradient. Wikimedia Commons carries freely licensed portraits for most of these people — check each file's license and attribution requirements before adding it.

**Retiring a voice**: delete its line from `VOICES` in voices.gs, add the name to `RETIRED_VOICES` (both in voices.gs and voices.html), and run **Voices Tracker → Remove retired voices** once to purge its stored rows.

### 5. Arxiu (save articles & essays as PDFs to Drive)

Both pages can archive what you read as PDFs named `LastName - Year - Title.pdf` in the Drive folder **"Arxiu — AI Voices"** — ready to import into a reference archive. Everything runs through the voices Apps Script deployed as a web app:

1. In the voices sheet's Apps Script editor: **Deploy → New deployment → Web app**, Execute as: **Me**, Who has access: **Anyone**, then copy the `/exec` URL
2. Paste the URL once, on either page (it's shared): voices.html footer → **⚙️ Arxiu settings**, or index.html footer → **⚙️ Settings** → "Arxiu — web app URL"

Three ways to archive:

- **Voices page** — "Save to Arxiu" on each essay
- **News page** — "🗂 PDF" on each card
- **Bookmarklet** (for paywalled subscriptions — FT, NYT, Economist…): in the voices ⚙️ panel, drag the **→ Arxiu** button to your bookmarks bar. Click it while reading any article and it sends the full text *as your logged-in browser sees it* to the same pipeline. This is the only way to capture subscriber-only text — the server-side fetch is anonymous, so tracker-page saves of hard-paywalled articles contain just the public teaser plus metadata and link. Substack essays and most news articles capture fully either way.

**Page numbers**: Apps Script can't insert page-number fields, so the script copies a template Doc when `ARXIU_TEMPLATE_ID` is set in voices.gs. Create a Google Doc, **Insert → Page numbers** (e.g. bottom right), copy its ID from the URL (`docs.google.com/document/d/<ID>/edit`), paste it into the constant, save, and redeploy (New version). Every PDF then inherits the numbered footer — and the template's margins/page setup, if you customize them. If you add someone, optionally give them an accent color in `VOICE_ACCENTS` in `voices.html` (unknown voices get an auto-generated color).

### 6. Incidents page (third Sheet + script)

1. Create a **third** Google Sheet
2. **Extensions > Apps Script**, paste `google-apps-script/incidents.gs`, save
3. Run **setupSheets**, then **fetchIncidents** — the first run backfills ~2,250 AIAAIC records (takes a minute)
4. Run **createTwelveHourTrigger** (registries update daily-ish)
5. **File > Share > Publish to web** — sheet: **All Incidents**, format: **CSV** — paste the URL into `INCIDENTS_CSV_URL` in `incidents.html`

**DAIL notes.** DAIL has no export or feed, and GW would rather not produce one. On 29 Nov 2026 Prof. Robert Brauneis, who supervises DAIL, agreed that the tracker may read the database occasionally to stay current, as long as the site stays non-commercial and educational and credits DAIL, and that each case's one-line "Brief Description" may be shown, credited to DAIL and linked to its case page. So `incidents.gs` reads DAIL **once a week** (`DAIL_EVERY_DAYS = 7`; the time of the last full read is kept in the script's properties as `DAIL_LAST_READ`), not on every 12-hour run, and `DAIL_INCLUDE_DESCRIPTIONS = true`. Each description on the page carries a "Description: Database of AI Litigation →" line linking to the case page. How the read works: `incidents.gs` reads the Caspio search page embedded on GW's site (form → empty search → 12 result pages of 50, ~3 MB, ~15 s). Every read takes the whole list, updates stored cases in place (status, latest activity, issues, description) and removes cases DAIL no longer lists. If GW rebuilds the page the fetch logs why and skips DAIL; stored cases stay, and the next 12-hour run tries again. **The site also sits behind AWS bot protection**, which in Nov 2026 challenged scripted requests (`HTTP 202`, `x-amzn-waf-action: challenge`), and from Apps Script the search step answers HTTP 200 with no session (Nov 2026, and again on the first v3.35 run). The reply turned out to be Caspio's own "System error" page, not the bot protection; v3.37 encodes the form itself and retries once. Since v3.36 that log line describes the reply, and a challenge ends with "GW's bot protection answered …". GW's permission doesn't make it OK to get past the challenge: ask GW to let the tracker through instead. DAIL states no reuse licence, so the sheet holds facts (case name, court, dates, status, labels) plus the descriptions GW allowed. The themes live in `DAIL_THEMES` in `incidents.html`, so retuning them needs no script change.

## Structure

```
news-tracker/
├── google-apps-script/
│   ├── ai-bigtech-news.gs    <- Headlines Apps Script (paste into Google Sheets)
│   ├── voices.gs             <- Voices Apps Script (paste into a SECOND Sheet)
│   └── incidents.gs          <- Incidents Apps Script (paste into a THIRD Sheet)
├── images/
│   ├── aisi/                 <- 120 local nature/forest/sea/plants fallbacks (AISI)
│   ├── general/              <- 180 local abstract/sky/landscape fallbacks (RSS)
│   ├── nature/               <- 380 local mountain & nature photos (The Economist) + CREDITS.md
│   ├── landscapes/           <- 400 local sea/desert/sky/field/forest photos (FT) + CREDITS.md
│   ├── green/                <- 587 local leaf/fern/moss/jungle photos (TechCrunch) + CREDITS.md
│   ├── elements/             <- 249 local night-sky/space/storm/ice photos (MIT Tech Review) + CREDITS.md
│   └── favicon-*.png         <- Favicons and PWA icons
├── data/
│   └── books.json            <- Books data (written by the arxiu export script)
├── index.html                <- Headlines dashboard
├── voices.html               <- Voices reading room
├── incidents.html            <- Incidents ledger
├── books.html                <- Books bookshelf
├── manifest.json             <- PWA manifest
├── sw.js                     <- Service worker (offline support)
└── README.md
```

## Sheet structure

Columns: Date, Headline, Link, Source, Author, Image URL, Companies, Topics, Tags, APA Citation.

Tabs (auto-ordered after each fetch): **Summary** → **All News** → monthly tabs newest-first (e.g. `2026-04`, `2026-03`...).

## Sources

- **RSS**: NYT, FT, The Economist, TechCrunch, The Verge, Ars Technica, VentureBeat, The Guardian, Wired, MIT Tech Review
- **What gets in**: an article is kept when it names a tracked company or topic, *or* when its headline or standfirst is about AI in general ("Can the AI arms race be stopped?") — most AI coverage names neither.
- **The Economist** has no AI feed, so it comes from its *latest* feed plus six section feeds (leaders, briefing, business, finance & economics, science & technology, international). It starts on 2026-04-01 (`TRACKER_START`), when the tracker itself began, so the publication counts stay comparable; remove the `since` fields for a full backfill of what the feeds hold (about a year).
- **Pageable feeds** (FT ×2, TechCrunch, Ars Technica, MIT Tech Review) carry a `pages` URL, so **Recover missed stories** can read them back to `TRACKER_START`. NYT, The Guardian, Wired and The Verge can't be paged — their feeds only ever show the last few days.
- Links are compared without their query string (`linkKey_`): the FT's older feed pages add `?syn-25a6b1a6=1` to links the sheet holds without it.
- **HTML scraping**: AISI (UK AI Safety Institute blog — no RSS feed available)

## Features

- **Keyword scoring** — headline match = 3 pts, description match = 1 pt, threshold = 3 (reduces false positives). Keywords match whole words (plurals allowed, and a space also matches a hyphen), so "intel" doesn't fire on "intelligence" nor "aws" on "laws", while "open source AI" still finds "open-source AI"
- **70+ companies, 25+ topics** tracked across AI labs, Big Tech, chips, cloud, defense, policy, government AI bodies, Chinese tech, etc.
- **APA 7th-edition citations** auto-generated for every article
- **Web dashboard** — filter by time period (default: all), by publication × company × topic (three one-line pill rows that combine, with counts that follow every other filter), and by free-text search; saved-tag filters (Key, Research) sync via Google Apps Script
- **Smart thumbnails** — real images when available; otherwise curated **local** fallback images (no external CDN, no IP leak):
  - **120 nature/forest/sea/plants/landscape photos** for AISI posts
  - **180 abstract/sky/rocks/cliffs/river/lake/beach/stars/sunset/galaxy photos** for RSS posts without images
  - **380 mountain/lake/forest/river/waterfall/meadow/coast photos** for The Economist (`images/nature/`, CC0 from StockSnap via Openverse, credited in `images/nature/CREDITS.md`) — its feed carries no images and its article pages sit behind a bot check
  - **400 sea/coast/desert/sky/autumn/field/river/forest photos** for the FT (`images/landscapes/`, same source and licence, credited in `images/landscapes/CREDITS.md`) — same reasons; kept apart from the Economist's pool so the two papers never share a photo
  - **587 leaf/fern/moss/jungle/wildlife photos** for TechCrunch (`images/green/`, CC0 from StockSnap, credited in `images/green/CREDITS.md`)
  - **249 night-sky/space/aurora/storm/ice photos** for MIT Tech Review (`images/elements/`, CC0 from StockSnap plus NASA public-domain space images via rawpixel, credited in `images/elements/CREDITS.md`)
  - Hash-based deterministic selection with same-render dedup so images hardly ever repeat
- **PWA** — installable on mobile/desktop, works offline via service worker (network-first for same-origin, browser-handled for cross-origin)
- **Privacy & security**:
  - Self-hosted DM Sans font (no Google Fonts → no IP leak)
  - All thumbnail fallbacks served from same origin
  - Content Security Policy locking down where scripts/connects/images can come from
  - GoatCounter analytics (privacy-friendly, no cookies, no GDPR banner needed)

## Apps Script menu (`News Tracker`)

- Fetch news now / Setup sheets
- Create or remove hourly trigger
- Update summary / Reformat all sheets / Reorder sheet tabs / Backfill authors
- Remove duplicate rows (one-time repair: keeps the first row per link on every tab)
- Recover missed stories (backfill from the pageable feeds back to `TRACKER_START`; resumable — if it says "not finished", run it again)
- Sync monthly tabs (repair: adds any All News row missing from its month tab; changes nothing when they already match)
- Fix Privacy tags (one-time repair for the v3.28 Privacy keywords; see the version history)

The repairs above report in the editor's **execution log** and a toast in the sheet, never a popup: a popup waits for a click in the sheet tab, and a run left waiting there ends with "Exceeded maximum execution time" although its work is done. The older menu items still use popups — click OK in the sheet tab.
- Test AISI scrape (debug)

## Deployment

### Web dashboard
Edits to `index.html`, `sw.js`, `manifest.json`, or `images/` deploy to GitHub Pages automatically when pushed to `main` (~30–60 s). When changing `sw.js`, bump `CACHE_NAME` to force the service worker to refresh on visitors' browsers.

### Apps Script
Changes to `google-apps-script/ai-bigtech-news.gs` are **not** deployed via GitHub — paste the updated file into the Apps Script editor and Ctrl+S.

## Backup

The `.gs` files in this repo are the local source of truth. If a Google Sheet is deleted, its script disappears with it — restore it from these files.

## Version history

- **v3.37** (2026-12) — **DAIL's search, sent the way a browser sends it.** The v3.36 log showed what DAIL answers Apps Script at the search step: not its bot protection but Caspio's own "System error. Please contact your Caspio Bridge system administrator" page, while the same search from a Mac got its results. So `incidents.gs` now encodes the search form itself, exactly as a browser or curl does, instead of leaving that to Apps Script, and tries the search a second time after a short pause if the first one fails. If both fail, the log adds the form's address, the cookies DAIL set, and the names of the fields sent (never their values). That did it: the next run brought in all 572 DAIL cases, 571 of them with descriptions. Those descriptions run to about 300 characters, so the two-line limit cut 84% of them short; lawsuits now show their description whole (3 lines on a desktop typically, 9 at most), while AIID's summaries keep two lines. (Re-paste `incidents.gs` and run `fetchIncidents` once more.)
- **v3.36** (2026-12) — **Finding out why DAIL turns Apps Script away.** The first v3.35 run in Apps Script stopped at DAIL's search step ("DAIL search returned no session (HTTP 200)"), just as in November: from a Mac that step answers with a redirect carrying the session id, from Google's servers with an ordinary page. There was no sign of the AWS challenge header. `incidents.gs` now also looks for the session id inside that page, and when it can't find one, the log line describes what came back (size, type, header and cookie names, telltale words such as captcha or AWS WAF, and the start of its text), so the next run shows whether DAIL is refusing the script or answering differently. (Re-paste `incidents.gs` and run `fetchIncidents` once more; a failed DAIL read doesn't count as the weekly one, so it retries.)
- **v3.35** (2026-11) — **The lawsuits are back, with GW's blessing.** GW's Prof. Robert Brauneis, who supervises the Database of AI Litigation, wrote on 29 November that the tracker may read DAIL occasionally to stay current (it stays non-commercial and educational, and credits DAIL), and that each case's one-line description may be shown, credited to DAIL and linked to its case page. The DAIL read is on again, once a week rather than every 12 hours, and each lawsuit now shows its description with a "Description: Database of AI Litigation →" line under it, linking to the case page. If DAIL's bot protection still turns the script away, the Apps Script log says so in plain words and the page stays as it is. (Re-paste `incidents.gs` and run `fetchIncidents` once; the first run reads DAIL straight away.)
- **v3.34** (2026-11) — **A pointer to MIT's harm ratings.** MIT's AI Incident Tracker rates each AI Incident Database incident on 13 kinds of harm (physical, psychological, financial, privacy, human and civil rights, epistemic…), from negligible to catastrophic, using an AI model. In the All and AIID views, a line under the data credits now links to its harm taxonomy. Their data is CC BY 4.0, but only chart totals are public, with no incident numbers, so a rating per AIID card would need MIT to share per-incident data (airisk@mit.edu).
- **v3.33** (2026-11) — **The lawsuits wait for GW.** DAIL's site turned out to be behind AWS bot protection: from Apps Script the search came back without results ("DAIL search returned no session"), and scripted tests from a Mac started getting challenged too. Rather than work around a site that is saying no to scripts, the DAIL fetch is switched off (`DAIL_ENABLED = false`) until GW offers an export or feed. The page now mentions DAIL in its subtitle, credits and footer only once the sheet holds DAIL cases, so it reads exactly as before v3.32 in the meantime. (Re-paste `incidents.gs`; no function needs running.)
- **v3.32** (2026-11) — **Lawsuits join the Incidents page.** A third stream, in plum, carries the ~570 cases of GW's Database of AI Litigation (DAIL): each with its court, filing date, Active/Inactive status, the AI system involved, DAIL's issues and areas, and the date of its latest court activity, linking to DAIL's own case page. DAIL labels cases with 237 different issues, 95 of them used once, so the DAIL view groups them into nine themes (Copyright & IP, Privacy & surveillance, Harm & safety, Discrimination & civil rights, Government & due process, Work & employment, Consumer protection & fraud, Competition & contracts, Speech & misinformation), which cover 559 of 568 cases; their counts follow the search, so searching a company shows where its cases fall. Tapping a theme on a lawsuit opens that theme. The view can also be filtered by status and ordered by newest additions, latest court activity, or filing date. Searching "Character.AI" in the All view now brings up the incidents and the lawsuits together. DAIL has no export, so `incidents.gs` reads its search page every 12 hours and updates cases in place. DAIL states no licence for reuse, so case descriptions stay out until GW agrees (`DAIL_INCLUDE_DESCRIPTIONS`). (Re-paste `incidents.gs` and run `fetchIncidents` once; the sheet gains Status and Activity columns on its own.)
- **v3.31** (2026-10) — **AIAAIC's newest additions come first, and link to their own pages.** AIAAIC files each record under the year the incident *occurred*, while the "Latest entries (2026)" list on aiaaic.org counts records *added* in 2026. Of their 98 additions this year, 46 happened in earlier years, so filtering 2026 showed 52 and the rest were scattered back to 2012. Nothing was missing. Their IDs run in the order records are added, so the AIAAIC view now sorts by ID, newest first, and the Year filter is labelled "Year occurred". Separately, AIAAIC added a "Harm status" column in October, which pushed their incident-page links one column to the right; new rows had been linking to the repository home page instead. `incidents.gs` now finds columns by their header name, and each fetch repairs rows still pointing at the home page once AIAAIC has a page for them. (Re-paste `incidents.gs`; the next fetch fixes the links on its own.) On a phone, a long technology list now wraps inside its card instead of running off the edge.
- **v3.30** (2026-10) — **The iPad opens on today, not on 28 September.** Each page keeps its last download so it can draw at once and update quietly. That copy lived in localStorage, which Safari caps at 5 MB per site and fills at two bytes per character; Headlines alone now needs about 4.7 MB, and Incidents and Voices share the same allowance. From late September every save failed without a word, so the iPad kept opening on the last copy that fit, then waited for the download. (Desktop Chrome allows twice as much.) The copy now lives in IndexedDB, which has room for years of archive, and the old localStorage copies are cleared on the first visit. If a copy ever can't be replaced it is deleted rather than kept, so a stale day can't stick again.
- **v3.29** (2026-10) — **Stories open at once on the iPad.** A tap on a story could take 20 seconds to open it there. Headlines drew every story it had ever collected (5,052 cards, a page almost a million pixels tall) in one go, freezing the iPad for well over ten seconds, and a tap waited for that to finish. On top of that, each return to the page re-synced the Key/Res tags by searching the whole page once per card, another freeze of several seconds. Cards now arrive in batches of 60 as you scroll, while filters, counts and search still cover the whole archive; the tag re-sync is a single pass. If Safari unloads the tab while a story is open and reloads it on your return, it draws as many cards as were showing so your place is kept.
- **v3.28** (2026-09) — **Privacy means privacy.** The Privacy topic's bare "tracking" keyword tagged motion-tracking toothbrushes, head-tracking headphones, missile-tracking satellites, a ship-tracking app and an Economist piece on *tracking the cost of tariffs* — 11 of its 39 stories. It is replaced by "location / phone / online / ad tracking", and the topic gains plain "privacy" (it only knew "data privacy"), which catches stories it had missed: TikTok's child-privacy settlement, Microsoft's AI privacy rules for schools, OpenAI's customer privacy protections. Keywords now also match across a hyphen, so "phone tracking" finds "phone-tracking" — which also fixes "open-source AI", "vibe-coding", "data-centre" and "cyber-attack", missed until now (checked on every stored headline: 16 correct new tags, no false ones). **Fix Privacy tags** in the menu applies this to stored rows: removes the 11 noise tags, adds Privacy to 13 headlines that name privacy, and deletes the 9 rows that were only in the tracker because of the false tag (no company, no other topic, no AI in the headline).
- **v3.27** (2026-09) — **Recover missed stories no longer ends in a timeout.** Its first real run ended with "Exceeded maximum execution time" though all 1,413 stories had reached All News (checked against the expected set: every one present, no duplicates): the result popup opens in the *sheet* tab and the script waits for a click there, so with the editor in front it sat until Google's 6-minute limit. The recovery (and the duplicate cleanup) now report in the execution log plus a non-blocking toast; fetching stops at 2.5 minutes instead of 3.5, leaving ample time to save; and progress is recorded only after the stories it covers are saved. New **Sync monthly tabs** repairs the one thing a cut-off run could leave behind — a month tab missing rows that All News has — and says so when nothing is missing.
- **v3.26** (2026-09) — **TechCrunch and MIT Tech Review get their own photos too**, completing the set: every publication whose feed carries no images now has a pool of its own, and no photo appears in two pools. TechCrunch (heading for ~1,300 stories after the recovery) gets 587 photos in its brand green — leaves, ferns, moss, jungle, blossom and wildlife; MIT Tech Review (~270) gets 249 of the night sky, space, aurora, storms, ice and sea life, the space ones NASA public-domain images (Hubble, James Webb, the ISS) via rawpixel's CC0 collection — downloaded from its unwatermarked editor copies, not the watermarked previews. Same hand-picking as before: no people, roads, buildings or props.
- **v3.25** (2026-09) — **The FT gets its own photos.** Like the Economist, the FT's feed carries no images and its article pages sit behind a bot check ("Security Verification"), so every FT card fell back on the keyword pools of 6–8 images — and with the missed-story recovery the FT is heading for ~1,400 stories. It now has a pool of 400 CC0 photos (StockSnap via Openverse, hand-picked the same way: no people, roads or buildings) weighted towards sea and coast, deserts and canyons, skies, autumn, fields and forests, so FT and Economist cards read differently at a glance. Separate from every other pool — no photo appears in two — so the page's no-repeat rule gives 400 FT cards in a row before any image comes back.

  Also fixes why photos came back so soon in *every* pool: a card without its own image drew a fallback photo, discarded it, and drew another — two slots of the no-repeat pool per card, so repeats started halfway through (card 191 of the Economist's 380, card 201 of the FT's 400). Each card now draws once. That doubles the effective size of every pool, the AISI and keyword ones included.
- **v3.24** (2026-09) — **The Economist joins Headlines.** It has no AI feed (its AI topic page answers 403), so the tracker reads its *latest* feed plus six section feeds and keeps what is about AI. A plain company/topic filter would have missed most of it: of 157 Economist AI stories since April, 106 — "Can the AI arms race be stopped?", "Prepare for an AI jobs apocalypse" — name no tracked company or topic, so the tracker now also keeps any story whose headline or standfirst is about AI. It starts on 1 April 2026 with the rest of the tracker. Red badge, and its own pool of **380 mountain and nature photos**: the feed carries no images and the article pages sit behind Cloudflare's bot check, and the keyword pools it fell back on hold 6–8 images each, so every card looked the same. The new ones are CC0 photos from StockSnap (found through Openverse), hand-picked for landscapes without people, roads or buildings, cropped to 600×400 and served from the site like the AISI pool.

  **The same rule for every publication, and the missed stories recovered.** The general-AI rule applies to all feeds, not just the Economist's: the other papers had been dropping stories like "AI isn't taking jobs, yet" (FT) or "When can we say AI made a scientific discovery?" (MIT Tech Review) all along — at the time of the change, 11 of the 25 items in the FT's own AI feed. **Recover missed stories** in the menu reads the feeds that can be paged back to 1 April and adds what the sheet lacks: 1,413 stories (FT 722, TechCrunch 512, MIT Tech Review 164, Ars Technica 15), about 170 of them tagged with a company that joined the keyword maps in August. It fetches pages eight at a time, stops well inside Apps Script's 6-minute limit and resumes where it left off. The NYT, Guardian, Wired and Verge feeds only show their last few days, so their past misses are gone. The FT's older pages add `?syn-…` to every link, so links are now compared without their query string — otherwise 265 FT stories would have come in twice; the duplicate cleanup uses the same comparison and also clears 12 FT pairs that had slipped in that way.

  Keywords now match **whole words**. They used to match inside other words, which the Economist's broad section feeds would have made much worse ("laws of war" tagged AWS, "fragile" AGI, "Mamdani" AMD) — and it was already skewing the live data: of 107 rows tagged AWS only 7 have AWS in the headline (the rest have "laws", "lawsuit", "claws"), and likewise 30 of 89 for Intel (the rest mostly "intelligence") and 16 of 72 for AGI ("magic", "imagine", "agile"). A plural ending still counts, and "hyperscaler" joins Data Centers so "hyperscalers" isn't lost. Applies to new articles; stored rows keep their old tags.

  **One fetch at a time.** The Economist's first run brought a 157-article backlog, and the script wrote it one row at a time — minutes of work, long enough for a second run (a second click, or the hourly trigger) to start, read the sheet before the first had finished, and write everything again: 124 stories landed twice. `fetchNews` now takes a script lock and skips if another run holds it, and a batch is written in one insert and one write, so even a backlog takes seconds. **Remove duplicate rows** in the menu cleans up the copies.
- **v3.23** (2026-09) — **Reading length at a glance.** Every essay's reading time moves up into the byline as a pill on a five-step ink ramp, so a long read is findable while scanning rather than buried in the meta row: a 6-minute note is a pale wash, an 84-minute essay is solid navy. Deliberately monochrome — colour already carries the desk — and the bands come from the corpus itself (median 9 min, p75 18, p90 37), so the darkest band is the genuine long tail, not an arbitrary cutoff. Press items, which carry no length, show no pill.

  Also a **Backfill a Substack voice** menu item. Substack's `/feed` carries only the latest ~20 items, so a voice added late joins with a truncated history — and for a prolific voice those 20 slots can be taken up by a daily series, leaving the essays out: Abi Awomosu arrived with 15 challenge posts and just 5 essays. The backfill reads the publication's own public archive API, pages it (a short page is normal and does *not* mean the end), skips anything the sheet already holds, and fetches each post's body so reading times match the live path. It returns newsletter posts only, so a section series stays out. For Abi it recovers 37 essays going back to 23 August 2025.
- **v3.22** (2026-09) — Abi Awomosu joins Culture & Society: *How Not To Use AI* (abiawomosu.substack.com), a contrarian read on AI as a listening medium rather than an output machine, from a cultural researcher and data leader with two decades in Big Tech. Publishing two to three times a week. Roster: 29. Sketch portrait in the usual house style.
- **v3.21** (2026-09) — Headlines filters by publication. The pill cloud became three one-line rows — Publications, Companies, Topics — sorted by count, with "+N more" to open the rest (from about 1240px wide all 11 publications fit on one line; on a phone each row is a strip you swipe sideways). Picks in different rows combine, and each row's counts follow the other picks: choose Anthropic and the Publications row shows who covers it (TechCrunch 149, FT 97, The Verge 59); choose FT and the Companies row shows what it covers. The stats line spells the result out with removable chips — "86 articles from FT about OpenAI". The company/topic dropdown is gone: it duplicated the pills and 16 of its 96 options matched nothing. Fixes: tags match exactly (the Google pill said 441 but clicking it returned 454, because the filter also caught "Google DeepMind" and "Google Cloud"); counts now follow search and the Key/Res filter, not only the date range; AISI's self-tag on its own posts no longer shows up as a company.
- **v3.20** (2026-09) — Ted Chiang retired. In the tracker's whole history the press-coverage query returned him exactly one post — a May 2026 piece picked up from MSN, a syndicator rather than a primary outlet. He writes roughly one essay a year and gives few interviews, so there is nothing for a six-hourly fetch to find. Yuval Noah Harari stays and justifies the press-coverage mechanism on his own: 11 posts from The Economist, the Christian Science Monitor and others, current to within two days. Roster: 28.
- **v3.19** (2026-09) — SemiAnalysis moved to Substack in September 2025 and the old WordPress feed kept answering HTTP 200 with a frozen payload, so Dylan Patel stopped collecting for a year without ever looking broken; the roster now points at `newsletter.semianalysis.com/feed` (20 posts recovered). Shoshana Zuboff retired: she never published a single post on the Substack the roster pointed at, her own site's feed stops in 2014, and her last piece anywhere was March 2025 — there is nothing to collect. Roster: 29. The press-coverage voices stay on Bing News RSS after testing the alternatives: Google News wraps every link in an opaque protobuf blob that can't be unwrapped server-side (readers would hit a consent wall), GDELT rate-limits hard and emits XML that `XmlService.parse` rejects, and Yahoo's news RSS now returns HTML. Bing still returns current results — the thin yield for Ted Chiang is genuine lack of press coverage, not a broken source.
- **v3.18** (2026-08) — Icon nav. The four section tabs carry line icons (newspaper, quote bubble, alert triangle, open book) beside their labels, and below 640px they collapse to icon-only 44px round buttons — on a phone the four labels no longer overflow the header, leaving *Books* clipped off-screen. The Books stats line ("39 books · from my arxiu · updated…") is smaller too, so it holds one line on a phone.
- **v3.17** (2026-08) — New favicon and PWA icon: the *headline block* — a red eyebrow rule above three cream lines, on the site's navy — replacing the stock blue cube. Drawn from the site's own palette, generated at every size from `scripts`-style PIL source (kept in the commit message), square and opaque for iOS. Dropped 3 MB of unreferenced old icon art.
- **v3.16** (2026-08) — Cover images are versioned by the export timestamp, so a regenerated cover (same filename, new content) isn't masked by the browser's ten-minute cache.
- **v3.15** (2026-08) — Books page fetches its data with a cache-buster: GitHub Pages serves `books.json` with `max-age=600`, so a freshly pushed shelf could stay invisible in the PWA for ten minutes.
- **v3.14** (2026-08) — The Library page is now **Books** (`books.html`, tab and title) — "Library" collided with the Arxiu app's own Library, and the data already lived in `data/books.json` + `images/books/`. Its updater is `update-books-newstracker.sh` in the arxiu repo, for the same reason. **The old `library.html` URL no longer exists.**
- **v3.13** (2026-08) — New **Library** page: a bookshelf of the books labelled `AIBestBook` in the private arxiu, exported on demand via `scripts/export_ai_books.py` (in the arxiu project) — static data + self-hosted covers (fetched once from Open Library/Google Books), typographic spine placeholders for the rest. Fourth nav tab everywhere.
- **v3.12** (2026-08) — The Data Tank joins Policy & China (via their Medium feed — datatank.org has none) with their logo. EU AI Industrial Policy Monitor's logo removed (it's an AI Now Institute project, so its Substack logo duplicated the AI Now mark; the tile uses the standard placeholder). Roster: 30.
- **v3.11** (2026-08) — Three publication-voices added with fetched logos: EU AI Industrial Policy Monitor and AI Now Institute (Policy & China), and State of AI Report (Industry & Chips, via Air Street Press — stateof.ai itself has no feed). Roster: 29.
- **v3.10** (2026-08) — Kaltheuner feed URL fixed: a Substack @handle is not the publication subdomain (`frederikekaltheuner1.substack.com/feed` serves an HTML page, which broke XML parsing); her real feed is `frederike.substack.com/feed`.
- **v3.9** (2026-08) — Arvind Narayanan (AI as Normal Technology, formerly AI Snake Oil) joins Researchers & Builders; Frederike Kaltheuner joins Policy & China — both with sketch portraits. Roster: 26.
- **v3.8** (2026-08) — Audrey Tang joins Policy & China (audreyt.substack.com), with sketch portrait. Roster: 24.
- **v3.7** (2026-08) — Search boxes on Headlines (headline/tags/source/author, combines with existing filters) and Voices (full-text over essays; results river replaces the grid while a query is active). All three pages now searchable.
- **v3.6** (2026-08) — Four voices added: Melanie Mitchell (AI: A Guide for Thinking Humans) and Fei-Fei Li to Researchers & Builders; Jasmine Sun (jasmi.news) and Shoshana Zuboff to Culture & Society — with sketch portraits and two new marks (star/star-o). Roster: 23.
- **v3.5** (2026-08) — AIID stream rebuilt as one row per **incident**: the RSS (one item per report, dated by ingestion) now only discovers incident numbers; each incident's real date, canonical title, and description come from the site's page-data JSON. Fixes duplicate rows and wrong dates (`rebuildAiidRows()` migrates existing rows).
- **v3.4** (2026-08) — Voice portraits live: 18 sketch illustrations in images/voices/ (originals + web-optimized 480px JPEGs, ~50KB each; the page tries `.jpg` then `.png` then the placeholder). Files renamed to the canonical slugs.
- **v3.3** (2026-08) — AIID headlines link to the incident record on incidentdatabase.ai (always reachable) instead of the cited article, which is often geo-blocked for EEA visitors (HTTP 451) or rots; the original report stays as a secondary link.
- **v3.2** (2026-08) — Incidents page live (CSV wired). Undated AIAAIC records handled honestly: blank date in the sheet, "Undated" on the page, sorted last (`repairUndatedAiaaic()` fixes rows from the first backfill).
- **v3.1** (2026-08) — New **Incidents** page (`incidents.html` + `incidents.gs`): an accountability ledger of ~2,250 AIAAIC records (CC BY-SA 4.0) plus live AIID reports, as visually distinct parallel streams; filters by source/year/sector and the site's first full-text search. Third nav tab on all pages.
- **v3.0** (2026-08) — Voices redesigned as an **author grid**: squares with portraits (auto duotone via `images/voices/<slug>.jpg`) or shape-mark placeholders; clicking a square opens that voice's posts (hash-addressable, browser back works). Roster trimmed to 19 (retired Erik Hoel, L.M. Sacasas, Tressie McMillan Cottom; `removeRetiredVoices()` purges their rows). Voice dropdown and latest-strip retired with it.
- **v2.9** (2026-08) — Instant page switching: both pages cache the downloaded CSV in localStorage and render from it immediately; the network is consulted only when the copy is over 10 minutes old, with quiet background updates (skipped mid-scroll so the page never jumps). Stale data also stands in when the network fails.
- **v2.8** (2026-08) — Bookmarklet author detection via JSON-LD structured data (fixes "Unknown" on sites like Yahoo where the byline isn't in meta tags); publication from og:site_name; success alert echoes the captured author/year. Client-side only — re-drag the bookmarklet, no redeploy.
- **v2.7** (2026-08) — Page numbers in Arxiu PDFs via an optional template Doc (`ARXIU_TEMPLATE_ID` in voices.gs): the script copies a Doc whose footer has page numbers, since Apps Script cannot insert page-number fields directly.
- **v2.6** (2026-08) — Every PDF's "Archived" line now stamps the script version that produced it (and testArxiu's alert shows it), so a stale web-app deployment is immediately visible.
- **v2.5** (2026-08) — Arxiu PDF redesign: serif typography, paragraph spacing, hero image (via bookmarklet's og:image), junk-line filtering (photo credits, "read more", media-player fallbacks), drop-cap fix, and a fix for italic styling bleeding into the body. Requires re-pasting voices.gs, a deployment "New version", and re-dragging the bookmarklet.
- **v2.4** (2026-08) — "Last N days" input selects its value on focus, so typing a number replaces "all" directly (both pages).
- **v2.3** (2026-08) — `testArxiu()` debug function + menu item: creates a test PDF from the editor, forces the Drive/Docs authorization prompt, and prints redeploy instructions. (Apps Script gotcha: a web app runs the code snapshot from its deployment — after pasting new code, update the deployment via Manage deployments → New version.)
- **v2.2** (2026-08) — Bookmarklet renamed "🗂 Save to Arxiu" (clearer in the bookmarks bar); tooltips on archive buttons name the Drive folder.
- **v2.1** (2026-08) — **Arxiu**: save any essay or news article as a PDF (`LastName - Year - Title.pdf`) to Drive, with a bookmarklet capturing full text of subscriber-only articles. Voice marks redesigned: desk colors + per-voice geometric shapes. Desk/voice filters made mutually exclusive. Press coverage switched to Bing News (direct article links). Monthly tabs + auto-formatting for the voices sheet. HTML-entity cleanup across both pages.
- **v2** (2026-08) — Keyword overhaul: Meta actually matches now (llama, zuckerberg, facebook…), 18 new companies (DeepSeek, Cursor, CoreWeave, SSI, Thinking Machines…), 4 new topics (AI Agents, AI Coding, AI Copyright, AI Economy), people keywords for the major labs, stale keywords fixed (Gelsinger→Lip-Bu Tan, Wang→Meta), `aisi` false-positive fix, dead Reuters feed replaced with The Guardian + Wired. New **Voices** page (`voices.html` + `voices.gs`): a reading room of ~22 curated AI voices in four desks, with monthly tabs and per-voice summary.
- **v1** (2025) — Original headlines tracker: RSS + AISI scraping, keyword scoring, Google Sheets pipeline, PWA dashboard with saved-tag sync.
