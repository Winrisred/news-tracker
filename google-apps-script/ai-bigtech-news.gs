// ============================================================
// AI & BigTech News Tracker — Google Apps Script
// Version: v3.40 (2026-12)
//
// Sheets:
//   • "All News"        — every article ever collected
//   • "2026-04" etc     — auto-created monthly tabs
//   • "Summary"         — dashboard with counts & stats
//
// Setup:
//   1. Create a new Google Sheet
//   2. Extensions → Apps Script → paste this code
//   3. Run setupSheets() once
//   4. Run createHourlyTrigger() to automate
// ============================================================

// ── Configuration ───────────────────────────────────────────

const MASTER_SHEET = "All News";
const SUMMARY_SHEET = "Summary";

// "All News" is the tab the website reads. These publications stay in it
// for good; stories from every other source leave it a year after they
// were published. Their monthly tabs keep them all the same. (Until v3.40
// the tab was cut at 10,000 rows, oldest first, whatever the source.)
const KEEP_FOREVER = ["FT", "NYT", "The Economist", "The Guardian", "AISI"];
const OTHERS_KEEP_DAYS = 365;

// ── Scraped Sources (no RSS feed available) ────────────────

const SCRAPE_SOURCES = [
  { url: "https://www.aisi.gov.uk/blog", source: "AISI", baseUrl: "https://www.aisi.gov.uk" },
];

// ── RSS Feeds ───────────────────────────────────────────────
// An article is kept when it names a company or topic from the maps
// below, or when its headline or standfirst is about AI in general
// ("Can the AI arms race be stopped?"): most AI coverage names neither.
//
// Optional per-feed fields:
//   since — ignore items published before this date (ISO string)
//   pages — URL of page {n} of the feed, for feeds that can be paged
//           back in time; "Recover missed stories" uses it

// The month the tracker started collecting. Backfills stop here, so every
// publication covers the same span and the counts on the page compare.
const TRACKER_START = "2026-04-01";

// The Economist has no AI feed (its topic page answers 403), so it comes
// from "latest" (every section, ~3 weeks deep) plus the sections that
// carry most of its AI coverage (~a year deep, so a stalled trigger can
// catch up).

const RSS_FEEDS = [
  // Major newspapers
  { url: "https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml", source: "NYT" },
  { url: "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml", source: "NYT" },
  { url: "https://www.ft.com/technology?format=rss", source: "FT",
    pages: "https://www.ft.com/technology?format=rss&page={n}" },
  { url: "https://www.ft.com/artificial-intelligence?format=rss", source: "FT",
    pages: "https://www.ft.com/artificial-intelligence?format=rss&page={n}" },
  { url: "https://www.economist.com/latest/rss.xml", source: "The Economist", since: TRACKER_START },
  { url: "https://www.economist.com/leaders/rss.xml", source: "The Economist", since: TRACKER_START },
  { url: "https://www.economist.com/briefing/rss.xml", source: "The Economist", since: TRACKER_START },
  { url: "https://www.economist.com/business/rss.xml", source: "The Economist", since: TRACKER_START },
  { url: "https://www.economist.com/finance-and-economics/rss.xml", source: "The Economist", since: TRACKER_START },
  { url: "https://www.economist.com/science-and-technology/rss.xml", source: "The Economist", since: TRACKER_START },
  { url: "https://www.economist.com/international/rss.xml", source: "The Economist", since: TRACKER_START },

  // Tech publications
  { url: "https://techcrunch.com/category/artificial-intelligence/feed/", source: "TechCrunch",
    pages: "https://techcrunch.com/category/artificial-intelligence/feed/?paged={n}" },
  { url: "https://www.theverge.com/rss/index.xml", source: "The Verge" },
  // feeds.arstechnica.com ignores paging; the same feed on the main site honours it
  { url: "https://feeds.arstechnica.com/arstechnica/technology-lab", source: "Ars Technica",
    pages: "https://arstechnica.com/information-technology/feed/?paged={n}" },
  // VentureBeat retired in v3.39: since late Aug 2026 its feed answers HTTP 429
  // to scripts, so nothing arrived. Its old rows stay in the sheet.

  // Newspapers & magazines
  { url: "https://www.theguardian.com/uk/technology/rss", source: "The Guardian" },
  { url: "https://www.wired.com/feed/tag/ai/latest/rss", source: "Wired" },

  // AI specific
  { url: "https://www.technologyreview.com/feed/", source: "MIT Tech Review",
    pages: "https://www.technologyreview.com/feed/?paged={n}" },
];

// ── Companies & Keywords ────────────────────────────────────

const KEYWORD_MAP = {
  // AI Labs
  "OpenAI": ["openai", "chatgpt", "gpt-", "dall-e", "sora", "sam altman", "stargate"],
  "Anthropic": ["anthropic", "claude", "amodei"],
  "Google DeepMind": ["deepmind", "gemini", "demis hassabis"],
  "Mistral": ["mistral"],
  "xAI": ["xai", "grok"],
  "Cohere": ["cohere"],
  "Stability AI": ["stability ai", "stable diffusion"],
  "Safe Superintelligence": ["safe superintelligence", "sutskever"],
  "Thinking Machines": ["thinking machines", "murati"],

  // Big Tech
  "Google": ["google", "alphabet", "waymo", "youtube ai", "sundar pichai"],
  "Microsoft": ["microsoft", "copilot", "azure ai", "bing ai", "satya nadella", "mustafa suleyman"],
  "Apple": ["apple intelligence", "apple ai", "apple chip", "siri", "tim cook"],
  "Meta": ["meta ai", "meta platform", "llama", "zuckerberg", "facebook", "instagram", "metaverse", "superintelligence lab", "alexandr wang"],
  "Amazon": ["amazon ai", "aws ai", "alexa ai", "amazon web services", "andy jassy", "trainium"],
  "Samsung": ["samsung ai", "samsung chip"],
  "IBM": ["ibm", "watsonx"],

  // Chips & Hardware
  "NVIDIA": ["nvidia", "nvda", "geforce", "cuda", "h100", "b200", "blackwell", "jensen huang"],
  "AMD": ["amd", "advanced micro devices", "ryzen ai", "instinct", "lisa su"],
  "Intel": ["intel", "gaudi", "lip-bu tan"],
  "TSMC": ["tsmc", "taiwan semiconductor"],
  "ASML": ["asml", "euv lithography"],
  "Qualcomm": ["qualcomm", "snapdragon"],
  "Broadcom": ["broadcom"],
  "Arm": ["arm holdings", "arm chips", "arm ipo"],
  "SK Hynix": ["sk hynix", "hbm memory"],
  "Micron": ["micron"],
  "Groq": ["groq"],
  "Cerebras": ["cerebras"],

  // Cloud & Data Centers
  "AWS": ["aws", "amazon web services"],
  "Azure": ["azure", "microsoft cloud"],
  "Google Cloud": ["google cloud", "gcp"],
  "Oracle": ["oracle cloud", "oracle ai"],
  "CoreWeave": ["coreweave"],
  "Equinix": ["equinix"],
  "Digital Realty": ["digital realty"],

  // Internet Infrastructure
  "Cloudflare": ["cloudflare"],
  "Akamai": ["akamai"],
  "Fastly": ["fastly"],
  "Zscaler": ["zscaler"],

  // EV & Tech
  "Tesla": ["tesla"],
  "BYD": ["byd"],

  // Defense & Government Tech
  "Anduril": ["anduril", "palmer luckey"],
  "Palantir": ["palantir"],
  "Shield AI": ["shield ai"],

  // Enterprise & Software
  "Salesforce": ["salesforce", "einstein ai"],
  "SAP": ["sap ai"],
  "Databricks": ["databricks"],
  "Snowflake": ["snowflake"],
  "ServiceNow": ["servicenow"],
  "Adobe": ["adobe ai", "firefly"],

  // AI Coding
  "Cursor": ["cursor", "anysphere"],
  "Windsurf": ["windsurf"],
  "Replit": ["replit"],
  "Lovable": ["lovable"],

  // Chinese Tech
  "ByteDance": ["bytedance", "tiktok"],
  "Huawei": ["huawei"],
  "Baidu": ["baidu", "ernie bot"],
  "Alibaba": ["alibaba", "qwen"],
  "Tencent": ["tencent"],
  "DeepSeek": ["deepseek"],
  "Moonshot AI": ["moonshot ai", "kimi"],
  "Zhipu AI": ["zhipu", "z.ai"],
  "Unitree": ["unitree"],

  // Other
  "SpaceX": ["spacex", "starlink"],
  "Uber": ["uber ai"],
  "Spotify": ["spotify ai"],
  "Netflix": ["netflix ai"],
  "Scale AI": ["scale ai"],
  "Perplexity": ["perplexity"],
  "Runway": ["runway ai", "runway ml"],
  "Midjourney": ["midjourney"],
  "Hugging Face": ["hugging face"],
  "Character.AI": ["character.ai", "character ai"],
  "ElevenLabs": ["elevenlabs", "eleven labs"],
  "Suno": ["suno"],
  "Figure AI": ["figure ai", "figure robot"],

  // Government AI Bodies
  "AISI": ["ai safety institute", "ai security institute", "uk ai safety"],
};

const TOPIC_MAP = {
  // AI Topics
  "AI Regulation": ["ai regulation", "ai act", "regulate ai", "ai law", "ai legislation", "ai governance", "ai policy"],
  "AI Safety": ["ai safety", "ai alignment", "ai risk", "existential risk", "ai threat", "superintelligence"],
  "AI Ethics": ["ai ethics", "ai bias", "algorithmic bias", "fairness ai", "responsible ai"],
  "Deepfakes": ["deepfake", "synthetic media", "face swap", "voice clone"],
  "AGI": ["agi", "artificial general intelligence", "human-level ai"],
  "LLM": ["large language model", "llm", "foundation model", "transformer model"],
  "Generative AI": ["generative ai", "genai", "text-to-image", "text-to-video", "ai-generated"],
  "Open Source AI": ["open source ai", "open-source model", "open weights", "hugging face"],
  "AI Healthcare": ["ai healthcare", "ai medical", "ai drug", "ai diagnosis", "biotech ai"],
  "AI Military": ["ai military", "ai defense", "ai weapon", "autonomous weapon", "ai warfare"],
  "AI Climate": ["ai climate", "ai energy", "ai sustainability", "green ai"],
  "AI Education": ["ai education", "ai tutor", "ai learning", "edtech ai"],
  "AI Agents": ["ai agent", "agentic", "autonomous agent"],
  "AI Coding": ["vibe coding", "ai coding", "coding assistant", "code assistant", "coding agent"],
  "AI Copyright": ["copyright", "training data", "fair use"],
  "AI Economy": ["ai bubble", "ai investment", "ai spending", "capex", "ai valuation"],

  // Industry Topics
  "Semiconductors": ["semiconductor", "chip war", "chip shortage", "foundry", "fab", "wafer", "nanometer", "process node"],
  "Data Centers": ["data center", "data centre", "hyperscale", "hyperscaler", "colocation", "server farm", "cooling system"],
  "Cloud Computing": ["cloud computing", "cloud infrastructure", "multi-cloud", "hybrid cloud"],
  "Cybersecurity": ["cybersecurity", "cyber attack", "ransomware", "data breach", "hacking", "zero-day"],
  "Robotics": ["robotics", "robot", "humanoid", "automation"],
  "Quantum Computing": ["quantum computing", "quantum computer", "qubit"],
  "5G/6G": ["5g", "6g", "telecom", "wireless network"],

  // Policy & Society
  "Government Policy": ["executive order", "white house ai", "congress ai", "senate ai", "eu commission", "china ai policy"],
  "Export Controls": ["export control", "chip ban", "sanctions semiconductor", "trade war tech"],
  "Antitrust": ["antitrust", "monopoly", "competition law", "breakup tech", "market dominance"],
  // Not bare "tracking": it tagged motion-tracking toothbrushes, head-tracking
  // headphones and missile-tracking satellites as privacy stories
  "Privacy": ["privacy", "gdpr", "surveillance", "facial recognition", "location tracking", "phone tracking", "online tracking", "ad tracking"],
  "Jobs & Labor": ["job displacement", "automation jobs", "ai replace", "workforce ai", "layoff tech", "hiring ai"],
  "Misinformation": ["misinformation", "disinformation", "fake news", "election ai", "propaganda ai"],
};

// ── Source Colors (for web page) ────────────────────────────

const SOURCE_COLORS = {
  "FT": "#FFF1E5",
  "NYT": "#F7F7F7",
  "The Economist": "#E3120B",
  "TechCrunch": "#0A8F08",
  "The Verge": "#E84C3D",
  "Ars Technica": "#FF6600",
  "VentureBeat": "#2C68C9",
  "The Guardian": "#052962",
  "Wired": "#000000",
  "MIT Tech Review": "#011B3C",
  "AISI": "#1D1D44",
};


// ============================================================
// MAIN: Fetch and store news
// ============================================================

// One run at a time. A big batch (a new source's backlog) takes a while
// to write; if the hourly trigger or a second click started another run
// meanwhile, both read the sheet before either had written and every
// article went in twice.
function fetchNews() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    Logger.log("Another fetch is still running — skipped this one.");
    return;
  }
  try {
    fetchNews_();
  } finally {
    lock.releaseLock();
  }
}

function fetchNews_() {
  var started = Date.now();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var master = getOrCreateSheet_(ss, MASTER_SHEET, getHeaders_());

  // Get existing URLs to avoid duplicates
  var existingUrls = getExistingUrls_(master);
  var cutoff = expiryCutoff_();
  var newArticles = [];

  // Every feed in one go: read one after another they could take minutes
  var perFeed = fetchFeeds_(RSS_FEEDS);
  for (var i = 0; i < RSS_FEEDS.length; i++) {
    var feed = RSS_FEEDS[i];
    var since = feed.since ? new Date(feed.since) : null;
    try {
      var articles = perFeed[i];
      for (var j = 0; j < articles.length; j++) {
        var article = articles[j];
        var key = linkKey_(article.link);
        if (since && article.date < since) continue;
        if (isExpired_(article.source, article.date, cutoff)) continue;
        if (!existingUrls[key] && tagArticle_(article)) {
          newArticles.push(article);
          existingUrls[key] = true;
        }
      }
    } catch (e) {
      Logger.log("Error fetching " + feed.source + ": " + e.message);
    }
  }

  // Scrape non-RSS sources
  for (var i = 0; i < SCRAPE_SOURCES.length; i++) {
    var scrapeConfig = SCRAPE_SOURCES[i];
    try {
      var articles = scrapeSource_(scrapeConfig);
      for (var j = 0; j < articles.length; j++) {
        var article = articles[j];
        var key = linkKey_(article.link);
        if (!existingUrls[key]) {
          article.companies = matchKeywords_(article, KEYWORD_MAP);
          article.topics = matchKeywords_(article, TOPIC_MAP);
          article.tags = article.companies.concat(article.topics).join(", ");

          // AISI posts are always relevant (AI safety by definition)
          if (article.companies.length > 0 || article.topics.length > 0 || scrapeConfig.source === "AISI") {
            if (article.tags === "") {
              article.companies = ["AISI"];
              article.topics = ["AI Safety"];
              article.tags = "AISI, AI Safety";
            }
            newArticles.push(article);
            existingUrls[key] = true;
          }
        }
      }
    } catch (e) {
      Logger.log("Error scraping " + scrapeConfig.source + ": " + e.message);
    }
  }

  var read = Date.now();
  if (newArticles.length === 0) {
    Logger.log("No new articles found (sources read in " + seconds_(started, read) + ").");
    return;
  }

  saveArticles_(ss, master, newArticles);
  Logger.log("Added " + newArticles.length + " new articles. Sources read in " +
    seconds_(started, read) + ", saved in " + seconds_(read, Date.now()) + ".");
}

function seconds_(from, to) {
  return Math.round((to - from) / 1000) + " s";
}

// Downloads every feed at once (UrlFetchApp.fetchAll) and parses each.
// Returns one list of articles per feed, empty where a feed failed. If the
// batch itself fails (a network error rather than an HTTP status), the
// feeds are read one at a time instead.
function fetchFeeds_(feeds) {
  var requests = feeds.map(function(f) {
    return {
      url: f.url,
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { "User-Agent": "Mozilla/5.0 NewsTracker/1.0" }
    };
  });
  var responses;
  try {
    responses = UrlFetchApp.fetchAll(requests);
  } catch (e) {
    Logger.log("Reading the feeds together failed (" + e.message + "); reading them one by one.");
    return feeds.map(function(f) { return parseFeed_(f.url, f.source); });
  }
  return feeds.map(function(f, i) {
    var code = responses[i].getResponseCode();
    if (code !== 200) {
      Logger.log(f.source + " returned HTTP " + code);
      return [];
    }
    try {
      return parseFeedText_(responses[i].getContentText(), f.source);
    } catch (e) {
      Logger.log("Parse error for " + f.source + ": " + e.message);
      return [];
    }
  });
}

// A story from outside KEEP_FOREVER published before the cutoff: it no
// longer belongs in "All News".
function isExpired_(source, date, cutoff) {
  return KEEP_FOREVER.indexOf(source) === -1 && date < cutoff;
}

function expiryCutoff_() {
  return new Date(Date.now() - OTHERS_KEEP_DAYS * 24 * 60 * 60 * 1000);
}

// Tags an RSS article with companies and topics, and says whether it
// belongs in the tracker: it names one of them, or it is about AI.
function tagArticle_(article) {
  article.companies = matchKeywords_(article, KEYWORD_MAP);
  article.topics = matchKeywords_(article, TOPIC_MAP);
  article.tags = article.companies.concat(article.topics).join(", ");
  return article.companies.length > 0 || article.topics.length > 0 || isAboutAi_(article);
}

// Only the tabs that received stories are sorted, and only the new rows
// are restyled. Until v3.40 every run re-sorted and re-styled all ~36 tabs,
// re-ordered them and rewrote the Summary cell by cell: several hundred
// spreadsheet calls, which by December 2026 took over six minutes and hit
// Apps Script's limit ("Exceeded maximum execution time") about one hour
// in five. "Reformat all sheets" in the menu still does the full pass.
function saveArticles_(ss, master, articles) {
  // Sort by date (newest first)
  articles.sort(function(a, b) { return b.date - a.date; });

  writeArticles_(master, articles);
  tidyNewRows_(master, articles.length);

  var months = writeToMonthlySheets_(ss, articles);
  for (var i = 0; i < months.written.length; i++) {
    tidyNewRows_(months.written[i].sheet, months.written[i].count);
  }
  if (months.created) reorderSheets_(ss);

  trimExpired_(master);
  updateSummary_(ss, master);
}

// New rows go in under the header and copy its bold grey look, so they
// get the data style here. The tab is then sorted newest first: a story
// found late (an older feed page, a slow feed) belongs further down.
function tidyNewRows_(sheet, count) {
  var cols = getHeaders_().length;
  sheet.getRange(2, 1, count, cols)
    .setFontFamily("Arial")
    .setFontSize(9)
    .setFontColor("#333333")
    .setFontWeight("normal")
    .setBackground("#ffffff");
  sheet.getRange(2, 1, count, 1).setNumberFormat("dd/MM/yyyy");
  var lastRow = sheet.getLastRow();
  if (lastRow > 2) sheet.getRange(2, 1, lastRow - 1, cols).sort({ column: 1, ascending: false });
}

// Takes out of "All News" the stories that have outlived their year (see
// KEEP_FOREVER). The tab is sorted newest first, so they sit at the bottom,
// between stories kept for good; each unbroken run of them goes in one
// call, from the bottom up so the row numbers above stay put.
function trimExpired_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues(); // Date … Source
  var cutoff = expiryCutoff_();
  var expired = function(k) { return isExpired_(rows[k][3], new Date(rows[k][0]), cutoff); };
  var removed = 0, calls = 0;
  for (var i = rows.length - 1; i >= 0 && calls < 200; ) {
    if (!expired(i)) { i--; continue; }
    var end = i;
    while (i >= 0 && expired(i)) i--;
    sheet.deleteRows(i + 3, end - i); // rows[k] is sheet row k + 2
    removed += end - i;
    calls++;
  }
  if (removed) Logger.log("Took " + removed + " stories over a year old out of " + MASTER_SHEET + " (kept in their monthly tabs).");
  return removed;
}


// ============================================================
// RECOVER MISSED STORIES (backfill)
// ============================================================
// Before v3.24 an article needed a company or topic to be kept, so
// stories about AI in general were dropped — and so were stories naming
// a company that joined the keyword maps later. Feeds with `pages` can be
// read back to TRACKER_START, and this adds whatever the sheet lacks.
// The other feeds only ever show their last few days.
//
// Resumable: it stops fetching after 2.5 minutes, leaving the rest of
// Apps Script's 6-minute limit for saving, and the next run picks up
// where it left off. It reports in the execution log and a sheet toast,
// never a popup: an alert waits for a click in the *sheet* tab, and a
// run left waiting there hits the 6-minute limit ("Exceeded maximum
// execution time") although its work is done.

var BACKFILL_PROGRESS_KEY = "recoverMissedStories";
var BACKFILL_BATCH = 8;                  // pages fetched in parallel
var BACKFILL_MAX_PAGE = 200;
var BACKFILL_BUDGET_MS = 2.5 * 60 * 1000;

function recoverMissedStories() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    report_("A fetch is still running. Try again in a minute.");
    return;
  }

  var started = Date.now();
  var props = PropertiesService.getScriptProperties();
  var progress = JSON.parse(props.getProperty(BACKFILL_PROGRESS_KEY) || '{"feed":0,"page":1}');
  var feeds = RSS_FEEDS.filter(function(f) { return f.pages; });
  var since = new Date(TRACKER_START);
  var cutoff = expiryCutoff_();
  var found = [], perSource = {}, notes = [];

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var master = getOrCreateSheet_(ss, MASTER_SHEET, getHeaders_());
    var existing = getExistingUrls_(master);
    var lastFirstKey = null;

    while (progress.feed < feeds.length && Date.now() - started < BACKFILL_BUDGET_MS) {
      var feed = feeds[progress.feed];
      var requests = [];
      for (var n = progress.page; n < progress.page + BACKFILL_BATCH; n++) {
        requests.push({
          url: n === 1 ? feed.url : feed.pages.replace("{n}", n),
          muteHttpExceptions: true,
          followRedirects: true,
          headers: { "User-Agent": "Mozilla/5.0 NewsTracker/1.0" }
        });
      }
      var responses = UrlFetchApp.fetchAll(requests);

      var feedDone = false;
      for (var r = 0; r < responses.length && !feedDone; r++) {
        var page = progress.page + r;
        var code = responses[r].getResponseCode();
        if (code !== 200) {
          notes.push(feed.source + " stopped at page " + page + " (HTTP " + code + ")");
          feedDone = true;
          break;
        }
        var articles;
        try {
          articles = parseFeedText_(responses[r].getContentText(), feed.source);
        } catch (e) {
          notes.push(feed.source + " stopped at page " + page + " (unreadable)");
          feedDone = true;
          break;
        }
        // An empty page, or one repeating the last (the paging parameter
        // ignored), means there is nothing further back
        if (articles.length === 0) { feedDone = true; break; }
        var firstKey = linkKey_(articles[0].link);
        if (firstKey === lastFirstKey) { feedDone = true; break; }
        lastFirstKey = firstKey;

        for (var j = 0; j < articles.length; j++) {
          var article = articles[j];
          if (article.date < since) { feedDone = true; continue; }
          if (isExpired_(feed.source, article.date, cutoff)) continue;
          var key = linkKey_(article.link);
          if (!existing[key] && tagArticle_(article)) {
            found.push(article);
            existing[key] = true;
            perSource[feed.source] = (perSource[feed.source] || 0) + 1;
          }
        }
        if (page >= BACKFILL_MAX_PAGE) feedDone = true;
      }

      if (feedDone) {
        progress = { feed: progress.feed + 1, page: 1 };
        lastFirstKey = null;
      } else {
        progress.page += BACKFILL_BATCH;
      }
    }

    if (found.length > 0) saveArticles_(ss, master, found);

    // Progress moves on only once what it covers is saved
    var finished = progress.feed >= feeds.length;
    if (finished) props.deleteProperty(BACKFILL_PROGRESS_KEY);
    else props.setProperty(BACKFILL_PROGRESS_KEY, JSON.stringify(progress));
  } finally {
    lock.releaseLock();
  }

  var lines = Object.keys(perSource).map(function(k) { return "  " + k + ": " + perSource[k]; });
  report_(
    "Recovered " + found.length + " stories since " + TRACKER_START + " in this run.\n" +
    (lines.length ? lines.join("\n") + "\n" : "") +
    (notes.length ? notes.join("\n") + "\n" : "") +
    (finished
      ? "All done — every pageable feed has been read back to " + TRACKER_START + "."
      : "Not finished yet: run it again to continue (next: " +
        feeds[progress.feed].source + ", page " + progress.page + ").")
  );
}

// Results of the long-running repairs: the execution log (what the editor
// shows while it runs) plus a toast in the sheet, which never blocks.
function report_(message) {
  Logger.log(message);
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(message.split("\n")[0], "News Tracker", 15);
  } catch (e) {}
}


// ============================================================
// SYNC MONTHLY TABS (repair)
// ============================================================
// Makes every month tab hold every "All News" row of its month. A run cut
// off by the 6-minute limit can leave All News written but a month tab
// short; this adds whatever is missing and never duplicates (links are
// compared the same way as everywhere else). Safe to run any time: when
// nothing is missing it changes nothing and says so.

function syncMonthlyTabs() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    report_("A fetch is still running. Try again in a minute.");
    return;
  }
  var added = 0, tabs = [];
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var master = ss.getSheetByName(MASTER_SHEET);
    var lastRow = master ? master.getLastRow() : 0;
    if (lastRow < 2) { report_("All News is empty — nothing to sync."); return; }

    var tz = Session.getScriptTimeZone();
    var byMonth = {};
    var data = master.getRange(2, 1, lastRow - 1, 10).getValues();
    for (var i = 0; i < data.length; i++) {
      var date = data[i][0] instanceof Date ? data[i][0] : new Date(data[i][0]);
      if (!data[i][2] || isNaN(date.getTime())) continue;
      var month = Utilities.formatDate(date, tz, "yyyy-MM");
      (byMonth[month] = byMonth[month] || []).push(data[i]);
    }

    for (var month in byMonth) {
      var sheet = getOrCreateSheet_(ss, month, getHeaders_());
      var have = getExistingUrls_(sheet);
      var missing = byMonth[month].filter(function(row) { return !have[linkKey_(row[2])]; });
      if (missing.length === 0) continue;
      sheet.insertRowsAfter(1, missing.length);
      sheet.getRange(2, 1, missing.length, 10).setValues(missing);
      added += missing.length;
      tabs.push(month + " +" + missing.length);
    }
    if (added > 0) autoFormatSheets_(ss);
  } finally {
    lock.releaseLock();
  }
  report_(added === 0
    ? "Monthly tabs already match All News — nothing was missing."
    : "Added " + added + " rows missing from the monthly tabs.\n  " + tabs.join("\n  "));
}


// ============================================================
// HTML SCRAPING (for sources without RSS)
// ============================================================

function scrapeSource_(scrapeConfig) {
  var articles = [];
  try {
    var response = UrlFetchApp.fetch(scrapeConfig.url, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { "User-Agent": "Mozilla/5.0 NewsTracker/1.0" }
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(scrapeConfig.source + " returned HTTP " + response.getResponseCode());
      return articles;
    }

    var html = response.getContentText();

    if (scrapeConfig.source === "AISI") {
      articles = scrapeAisiBlog_(html, scrapeConfig);
    }
  } catch (e) {
    Logger.log("Scrape error for " + scrapeConfig.source + ": " + e.message);
  }
  return articles;
}

function scrapeAisiBlog_(html, config) {
  var articles = [];
  var baseUrl = config.baseUrl;

  Logger.log("AISI: HTML length = " + html.length);

  // Step 1: collect all unique /blog/slug paths and the position of their first occurrence
  var slugPattern = /href=["']?(\/blog\/[a-zA-Z0-9][a-zA-Z0-9\-]*[a-zA-Z0-9])["']?/gi;
  var slugPositions = {};
  var m;
  while ((m = slugPattern.exec(html)) !== null) {
    var slug = m[1];
    if (!slugPositions.hasOwnProperty(slug)) {
      slugPositions[slug] = m.index;
    }
  }

  var slugs = Object.keys(slugPositions);
  Logger.log("AISI: Found " + slugs.length + " unique slugs");
  if (slugs.length > 0) Logger.log("AISI: First slug = " + slugs[0]);

  // Step 2: for each slug, inspect a window of HTML around it to pull title/date/desc
  for (var i = 0; i < slugs.length; i++) {
    var slug = slugs[i];
    var pos = slugPositions[slug];

    // 500 chars before + 2000 chars after the href to capture surrounding card HTML
    var windowStart = Math.max(0, pos - 500);
    var windowEnd   = Math.min(html.length, pos + 2000);
    var win = html.substring(windowStart, windowEnd);

    // ── Title ──────────────────────────────────────────────────
    var title = "";
    var titlePatterns = [
      /<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i,
      /<div[^>]*class="[^"]*(?:title|heading|name)[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
      /<span[^>]*class="[^"]*(?:title|heading)[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    ];
    for (var tp = 0; tp < titlePatterns.length; tp++) {
      var tm = win.match(titlePatterns[tp]);
      if (tm) {
        var candidate = tm[1].replace(/<[^>]+>/g, "").trim();
        if (candidate.length >= 10 && candidate.toLowerCase().indexOf("read post") < 0) {
          title = candidate;
          break;
        }
      }
    }
    // Last resort: strip all tags from the anchor's inner content
    if (!title) {
      var anchorInner = win.match(/href=["']?\/blog\/[^"'\s>]+["']?[^>]*>([\s\S]*?)<\/a>/i);
      if (anchorInner) {
        var stripped = anchorInner[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (stripped.length >= 10 && stripped.toLowerCase().indexOf("read post") < 0) {
          title = stripped;
        }
      }
    }
    if (!title) continue;

    // ── Date ───────────────────────────────────────────────────
    var dateMatch = win.match(/(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[a-z]*\.?\s+\d{1,2},?\s+\d{4}/i);
    if (!dateMatch) {
      dateMatch = win.match(/\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[a-z]*\.?\s+\d{4}/i);
    }
    var date = dateMatch ? parseDate_(dateMatch[0]) : new Date();

    // ── Description ────────────────────────────────────────────
    var desc = "";
    var descPatterns = [
      /<div[^>]*class="[^"]*(?:desc|summary|excerpt|body|preview|intro)[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
      /<p[^>]*class="[^"]*(?:desc|summary|excerpt|body|preview|intro)[^"]*"[^>]*>([\s\S]*?)<\/p>/i,
      /<p[^>]*>([\s\S]*?)<\/p>/i,
    ];
    for (var dp = 0; dp < descPatterns.length; dp++) {
      var dm = win.match(descPatterns[dp]);
      if (dm) {
        var dcandidate = dm[1].replace(/<[^>]+>/g, "").trim();
        if (dcandidate.length > 20) { desc = dcandidate; break; }
      }
    }

    // ── Category ───────────────────────────────────────────────
    var catMatch = win.match(/(?:Cyber[^<"]{0,30}|Red Team|Organisation|Analysis|Safety Cases|Control|Engineering|Societal Resilience|Science of Evaluations|Strategic Awareness|Human Influence|Model Transparency)/i);
    if (catMatch) {
      var cat = catMatch[0].trim();
      desc = desc ? "[" + cat + "] " + desc : "[" + cat + "]";
    }

    articles.push({
      date: date,
      headline: cleanText_(title),
      link: baseUrl + slug,
      source: config.source,
      imageUrl: "",
      description: cleanText_(desc),
      author: "UK AI Safety Institute"
    });
  }

  Logger.log("AISI: Parsed " + articles.length + " articles");
  return articles;
}

// Run from the Apps Script menu to debug AISI scraping
function testAisiScrape() {
  var config = SCRAPE_SOURCES[0]; // AISI
  var response = UrlFetchApp.fetch(config.url, {
    muteHttpExceptions: true,
    followRedirects: true,
    headers: { "User-Agent": "Mozilla/5.0 NewsTracker/1.0" }
  });
  var code = response.getResponseCode();
  var html = response.getContentText();
  Logger.log("HTTP status: " + code);
  Logger.log("HTML length: " + html.length);
  Logger.log("First 1000 chars:\n" + html.substring(0, 1000));

  var articles = scrapeAisiBlog_(html, config);
  Logger.log("Total articles found: " + articles.length);
  for (var i = 0; i < Math.min(articles.length, 3); i++) {
    Logger.log("Article " + (i+1) + ": " + articles[i].headline + " | " + articles[i].date + " | " + articles[i].link);
  }

  SpreadsheetApp.getUi().alert(
    "AISI scrape test complete.\n" +
    "HTTP status: " + code + "\n" +
    "HTML length: " + html.length + " chars\n" +
    "Articles found: " + articles.length + "\n\n" +
    "Check Apps Script logs (View > Logs) for details."
  );
}


// ============================================================
// RSS PARSING
// ============================================================

function parseFeed_(url, source) {
  var articles = [];

  try {
    var response = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { "User-Agent": "Mozilla/5.0 NewsTracker/1.0" }
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(source + " returned HTTP " + response.getResponseCode());
      return articles;
    }

    articles = parseFeedText_(response.getContentText(), source);
  } catch (e) {
    Logger.log("Parse error for " + source + ": " + e.message);
  }

  return articles;
}

// Handles both RSS and Atom formats; throws on XML it cannot parse
function parseFeedText_(text, source) {
  var root = XmlService.parse(text).getRootElement();
  if (root.getName() === "rss") return parseRss_(root, source);
  if (root.getName() === "feed") return parseAtom_(root, source);
  return [];
}

function parseRss_(root, source) {
  var articles = [];
  var channel = root.getChild("channel");
  if (!channel) return articles;

  var items = channel.getChildren("item");
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    // Author: try dc:creator first, then author
    var dcNs = XmlService.getNamespace("dc", "http://purl.org/dc/elements/1.1/");
    var author = "";
    try { author = getChildText_(item, "creator", dcNs); } catch(e) {}
    if (!author) author = getChildText_(item, "author");

    var article = {
      date: parseDate_(getChildText_(item, "pubDate")),
      headline: cleanText_(getChildText_(item, "title")),
      link: getChildText_(item, "link"),
      source: source,
      imageUrl: extractImage_(item),
      description: cleanText_(getChildText_(item, "description")),
      author: cleanText_(author)
    };
    if (article.headline && article.link) {
      articles.push(article);
    }
  }
  return articles;
}

function parseAtom_(root, source) {
  var articles = [];
  var ns = root.getNamespace();
  var entries = root.getChildren("entry", ns);

  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    var linkEl = null;
    var links = entry.getChildren("link", ns);
    for (var j = 0; j < links.length; j++) {
      var rel = links[j].getAttribute("rel");
      if (!rel || rel.getValue() === "alternate") {
        linkEl = links[j];
        break;
      }
    }

    // Author: try author/name (Atom standard)
    var author = "";
    var authorEl = entry.getChild("author", ns);
    if (authorEl) {
      var nameEl = authorEl.getChild("name", ns);
      author = nameEl ? nameEl.getText() : authorEl.getText();
    }

    var article = {
      date: parseDate_(getChildText_(entry, "published", ns) || getChildText_(entry, "updated", ns)),
      headline: cleanText_(getChildText_(entry, "title", ns)),
      link: linkEl ? linkEl.getAttribute("href").getValue() : "",
      source: source,
      imageUrl: extractImageAtom_(entry, ns),
      description: cleanText_(getChildText_(entry, "summary", ns) || getChildText_(entry, "content", ns)),
      author: cleanText_(author)
    };
    if (article.headline && article.link) {
      articles.push(article);
    }
  }
  return articles;
}


// ============================================================
// IMAGE EXTRACTION
// ============================================================

function extractImage_(item) {
  // Try media:content
  var mediaNs = XmlService.getNamespace("media", "http://search.yahoo.com/mrss/");
  var mediaContent = item.getChild("content", mediaNs);
  if (mediaContent) {
    var url = mediaContent.getAttribute("url");
    if (url) return url.getValue();
  }

  // Try media:thumbnail
  var thumb = item.getChild("thumbnail", mediaNs);
  if (thumb) {
    var url = thumb.getAttribute("url");
    if (url) return url.getValue();
  }

  // Try enclosure
  var enclosure = item.getChild("enclosure");
  if (enclosure) {
    var type = enclosure.getAttribute("type");
    if (type && type.getValue().indexOf("image") >= 0) {
      var url = enclosure.getAttribute("url");
      if (url) return url.getValue();
    }
  }

  // Try to extract from description HTML
  var desc = getChildText_(item, "description");
  if (desc) {
    var match = desc.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match) return match[1];
  }

  return "";
}

function extractImageAtom_(entry, ns) {
  // Try media:content
  var mediaNs = XmlService.getNamespace("media", "http://search.yahoo.com/mrss/");
  try {
    var mediaContent = entry.getChild("content", mediaNs);
    if (mediaContent) {
      var url = mediaContent.getAttribute("url");
      if (url) return url.getValue();
    }
    var thumb = entry.getChild("thumbnail", mediaNs);
    if (thumb) {
      var url = thumb.getAttribute("url");
      if (url) return url.getValue();
    }
  } catch (e) {}

  // Try content for embedded images
  var content = getChildText_(entry, "content", ns);
  if (content) {
    var match = content.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match) return match[1];
  }

  return "";
}


// ============================================================
// KEYWORD MATCHING (Scoring System)
// ============================================================
// Headline match = 3 points, Description match = 1 point per occurrence
// Threshold = 3 (headline match alone qualifies, or 3+ description mentions)
// Keywords match whole words: "intel" must not fire on "intelligence",
// "aws" on "laws", "agi" on "magic", "amd" on "Mamdani". A plural ending
// is allowed ("robot" → "robots", "data centre" → "data centres"), and a
// space also matches a hyphen ("open-source AI", "phone-tracking").

var MATCH_THRESHOLD = 3;
var HEADLINE_WEIGHT = 3;
var DESCRIPTION_WEIGHT = 1;

var keywordRegexCache_ = {};

function keywordRegex_(kw) {
  var re = keywordRegexCache_[kw];
  if (!re) {
    var escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s-]");
    // "gpt-" ends in a separator on purpose, so it takes no word end
    var end = /[a-z0-9]$/.test(kw) ? "(?:s|es)?(?![a-z0-9])" : "";
    re = new RegExp("(?:^|[^a-z0-9])" + escaped + end, "g");
    keywordRegexCache_[kw] = re;
  }
  return re;
}

function matchKeywords_(article, keywordMap) {
  var headline = (article.headline || "").toLowerCase();
  var description = (article.description || "").toLowerCase();
  var matched = [];

  for (var tag in keywordMap) {
    var keywords = keywordMap[tag];
    var score = 0;

    for (var i = 0; i < keywords.length; i++) {
      var re = keywordRegex_(keywords[i].toLowerCase());

      // Headline match (strong signal)
      re.lastIndex = 0;
      if (re.test(headline)) {
        score += HEADLINE_WEIGHT;
      }

      // Description matches (count occurrences)
      var found = description.match(re);
      if (found) {
        score += found.length * DESCRIPTION_WEIGHT;
      }
    }

    if (score >= MATCH_THRESHOLD) {
      matched.push(tag);
    }
  }

  return matched;
}

// A story about AI in general. Headline or standfirst: the FT and The
// Economist often put the AI angle in the standfirst.
var AI_STORY_PATTERN = /(?:^|[^a-z0-9])(?:ai|ais|a\.i\.|artificial intelligence|machine learning|chatbots?)(?![a-z0-9])/;

function isAboutAi_(article) {
  return AI_STORY_PATTERN.test((article.headline + " " + article.description).toLowerCase());
}


// ============================================================
// SHEET WRITING
// ============================================================

function getHeaders_() {
  return ["Date", "Headline", "Link", "Source", "Author", "Image URL", "Companies", "Topics", "Tags", "APA Citation"];
}

function buildApaCitation_(article) {
  // APA 7th edition: Author. (Year, Month Day). Title. Source. URL
  // If no author: Source. (Year, Month Day). Title. Source. URL
  var dateStr = Utilities.formatDate(article.date, Session.getScriptTimeZone(), "yyyy, MMMM d");
  var who = article.author || article.source;
  var citation = who + ". (" + dateStr + "). " + article.headline + ". " + article.source + ". " + article.link;
  return citation;
}

// The whole batch in one insert and one write: row by row, a backlog of
// ~150 articles took minutes.
function writeArticles_(sheet, articles) {
  if (articles.length === 0) return;
  var rows = [];
  for (var i = 0; i < articles.length; i++) {
    var a = articles[i];
    rows.push([
      a.date,
      a.headline,
      a.link,
      a.source,
      a.author || "",
      a.imageUrl,
      a.companies.join(", "),
      a.topics.join(", "),
      a.tags,
      buildApaCitation_(a)
    ]);
  }
  sheet.insertRowsAfter(1, rows.length);
  sheet.getRange(2, 1, rows.length, 10).setValues(rows);
}

function writeToMonthlySheets_(ss, articles) {
  var monthGroups = {};

  for (var i = 0; i < articles.length; i++) {
    var a = articles[i];
    var monthKey = Utilities.formatDate(a.date, Session.getScriptTimeZone(), "yyyy-MM");
    if (!monthGroups[monthKey]) monthGroups[monthKey] = [];
    monthGroups[monthKey].push(a);
  }

  var written = [], created = false;
  for (var monthKey in monthGroups) {
    if (!ss.getSheetByName(monthKey)) created = true;
    var monthSheet = getOrCreateSheet_(ss, monthKey, getHeaders_());
    writeArticles_(monthSheet, monthGroups[monthKey]);
    written.push({ sheet: monthSheet, count: monthGroups[monthKey].length });
  }
  return { written: written, created: created };
}

function getOrCreateSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setFontFamily("Arial")
      .setFontSize(10)
      .setBackground("#f3f3f3")
      .setFontColor("#333333");
    sheet.setFrozenRows(1);

    // Column widths
    sheet.setColumnWidth(1, 100);  // Date
    sheet.setColumnWidth(2, 450);  // Headline
    sheet.setColumnWidth(3, 200);  // Link
    sheet.setColumnWidth(4, 100);  // Source
    sheet.setColumnWidth(5, 150);  // Author
    sheet.setColumnWidth(6, 150);  // Image URL
    sheet.setColumnWidth(7, 180);  // Companies
    sheet.setColumnWidth(8, 180);  // Topics
    sheet.setColumnWidth(9, 250);  // Tags
    sheet.setColumnWidth(10, 400); // APA Citation

    // Set default font for all data
    sheet.getRange("A2:J").setFontFamily("Arial").setFontSize(9).setFontColor("#444444");
    sheet.getRange("A2:A").setNumberFormat("dd/MM/yyyy");
  }
  return sheet;
}

function reorderSheets_(ss) {
  // Order: Summary → All News → monthly tabs (newest first) → anything else (alphabetical)
  var sheets = ss.getSheets();
  var monthRegex = /^\d{4}-\d{2}$/;

  var summary = null, master = null;
  var months = [];
  var others = [];

  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName();
    if (name === SUMMARY_SHEET) summary = sheets[i];
    else if (name === MASTER_SHEET) master = sheets[i];
    else if (monthRegex.test(name)) months.push(sheets[i]);
    else others.push(sheets[i]);
  }

  // Newest month first (e.g. 2026-04 before 2026-03)
  months.sort(function(a, b) {
    return a.getName() < b.getName() ? 1 : (a.getName() > b.getName() ? -1 : 0);
  });
  others.sort(function(a, b) {
    return a.getName() < b.getName() ? -1 : (a.getName() > b.getName() ? 1 : 0);
  });

  var ordered = [];
  if (summary) ordered.push(summary);
  if (master) ordered.push(master);
  ordered = ordered.concat(months, others);

  // Already in order: moving each tab costs two calls, so don't
  var name = function(s) { return s.getName(); };
  if (ordered.map(name).join("\n") === sheets.map(name).join("\n")) return;

  // setActiveSheet + moveActiveSheet uses 1-based positions
  for (var i = 0; i < ordered.length; i++) {
    ss.setActiveSheet(ordered[i]);
    ss.moveActiveSheet(i + 1);
  }
}

function autoFormatSheets_(ss) {
  reorderSheets_(ss);

  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    var name = s.getName();
    if (name === SUMMARY_SHEET) continue;
    var lastRow = s.getLastRow();
    var lastCol = s.getLastColumn();
    if (lastRow < 2 || lastCol < 1) continue;

    // Sort by date descending (newest on top)
    s.getRange(2, 1, lastRow - 1, lastCol).sort({column: 1, ascending: false});

    // Ensure clean formatting on header
    s.getRange(1, 1, 1, lastCol)
      .setFontWeight("bold")
      .setFontFamily("Arial")
      .setFontSize(10)
      .setBackground("#f3f3f3")
      .setFontColor("#333333");

    // Ensure data rows have clean formatting
    s.getRange(2, 1, lastRow - 1, lastCol)
      .setFontFamily("Arial")
      .setFontSize(9)
      .setFontColor("#333333")
      .setFontWeight("normal")
      .setBackground("#ffffff");

    // Date format
    s.getRange(2, 1, lastRow - 1, 1).setNumberFormat("dd/MM/yyyy");
  }
}

function getExistingUrls_(sheet) {
  var urls = {};
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return urls;

  var linkCol = 3; // Column C = Link
  var data = sheet.getRange(2, linkCol, lastRow - 1, 1).getValues();
  for (var i = 0; i < data.length; i++) {
    if (data[i][0]) urls[linkKey_(data[i][0])] = true;
  }
  return urls;
}

// Links are compared without query string, fragment or trailing slash:
// the FT's older feed pages add "?syn-25a6b1a6=1" to links the sheet
// already holds without it.
function linkKey_(url) {
  return String(url || "").split("#")[0].split("?")[0].replace(/\/+$/, "").toLowerCase();
}



// ============================================================
// SUMMARY DASHBOARD
// ============================================================

function updateSummary_(ss, master) {
  var sheet = ss.getSheetByName(SUMMARY_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SUMMARY_SHEET);
  }
  sheet.clear();

  var lastRow = master.getLastRow();
  if (lastRow <= 1) return;

  var data = master.getRange(2, 1, lastRow - 1, 10).getValues();
  var now = new Date();
  var thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // Count companies, topics, sources
  var companyCounts = {};
  var topicCounts = {};
  var sourceCounts = {};
  var monthlyCounts = {};
  var totalArticles = data.length;
  var last30 = 0;

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var date = new Date(row[0]);
    var source = row[3];
    var companies = row[6] ? row[6].toString().split(", ") : [];
    var topics = row[7] ? row[7].toString().split(", ") : [];

    // Monthly
    var monthKey = Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM");
    monthlyCounts[monthKey] = (monthlyCounts[monthKey] || 0) + 1;

    // Last 30 days
    if (date >= thirtyDaysAgo) {
      last30++;

      // Source counts (last 30 days)
      sourceCounts[source] = (sourceCounts[source] || 0) + 1;

      // Company counts (last 30 days)
      for (var j = 0; j < companies.length; j++) {
        if (companies[j].trim()) {
          companyCounts[companies[j].trim()] = (companyCounts[companies[j].trim()] || 0) + 1;
        }
      }

      // Topic counts (last 30 days)
      for (var j = 0; j < topics.length; j++) {
        if (topics[j].trim()) {
          topicCounts[topics[j].trim()] = (topicCounts[topics[j].trim()] || 0) + 1;
        }
      }
    }
  }

  // Laid out in memory and written in one call, then styled a block at a
  // time: cell by cell it took a few hundred calls on every run.
  var out = [], titles = [], heads = [], labels = [];
  var add = function(a, b) { out.push([a, b === undefined ? "" : b]); return out.length; };
  var title = function(text) { titles.push(add(text)); };
  var head = function(a, b) { heads.push(add(a, b)); };
  var table = function(pairs, limit) {
    for (var i = 0; i < Math.min(pairs.length, limit); i++) add(pairs[i][0], pairs[i][1]);
  };

  title("AI & BIGTECH NEWS TRACKER — SUMMARY");
  add("");
  labels.push(add("Total articles:", totalArticles));
  labels.push(add("Last 30 days:", last30));
  var updatedRow = add("Last updated:", new Date());
  labels.push(updatedRow);
  add("");

  title("TOP COMPANIES (last 30 days)");
  head("Company", "Articles");
  table(sortByCount_(companyCounts), 20);
  add("");

  title("TOP TOPICS (last 30 days)");
  head("Topic", "Articles");
  table(sortByCount_(topicCounts), 20);
  add("");

  title("ARTICLES BY SOURCE (last 30 days)");
  head("Source", "Articles");
  table(sortByCount_(sourceCounts), Infinity);
  add("");

  title("ARTICLES BY MONTH");
  head("Month", "Articles");
  var months = Object.keys(monthlyCounts).sort().reverse();
  table(months.map(function(m) { return [m, monthlyCounts[m]]; }), Infinity);

  sheet.getRange(1, 1, out.length, 2).setValues(out)
    .setFontFamily("Arial").setFontSize(9).setFontColor("#444444");
  sheet.getRange(updatedRow, 2).setNumberFormat("yyyy-MM-dd HH:mm");
  sheet.getRangeList(labels.map(function(r) { return "A" + r; })).setFontWeight("bold");
  sheet.getRangeList(heads.map(function(r) { return "A" + r + ":B" + r; }))
    .setFontWeight("bold").setBackground("#fafafa").setFontColor("#666666");
  sheet.getRangeList(titles.map(function(r) { return "A" + r; }))
    .setFontWeight("bold").setFontSize(11).setBackground("#f3f3f3").setFontColor("#333333");
  for (var t = 0; t < titles.length; t++) {
    sheet.getRange(titles[t], 1, 1, t === 0 ? 4 : 2).merge();
  }

  sheet.setColumnWidth(1, 250);
  sheet.setColumnWidth(2, 120);
}

function sortByCount_(obj) {
  var arr = [];
  for (var key in obj) {
    arr.push([key, obj[key]]);
  }
  arr.sort(function(a, b) { return b[1] - a[1]; });
  return arr;
}


// ============================================================
// UTILITY FUNCTIONS
// ============================================================

function getChildText_(element, childName, ns) {
  var child = ns ? element.getChild(childName, ns) : element.getChild(childName);
  return child ? child.getText() : "";
}

function cleanText_(text) {
  if (!text) return "";
  // Remove HTML tags
  text = text.replace(/<[^>]+>/g, "");
  // Decode numeric entities (e.g. &#x27; / &#8217; → ')
  text = text.replace(/&#(\d+);/g, function(m, n) {
    try { return String.fromCharCode(parseInt(n, 10)); } catch (e) { return m; }
  });
  text = text.replace(/&#x([0-9a-fA-F]+);/g, function(m, n) {
    try { return String.fromCharCode(parseInt(n, 16)); } catch (e) { return m; }
  });
  // Decode named HTML entities
  text = text.replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ");
  // Trim and collapse whitespace
  return text.replace(/\s+/g, " ").trim();
}

function parseDate_(dateStr) {
  if (!dateStr) return new Date();
  try {
    var d = new Date(dateStr);
    return isNaN(d.getTime()) ? new Date() : d;
  } catch (e) {
    return new Date();
  }
}


// ============================================================
// SETUP & TRIGGERS
// ============================================================

function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  getOrCreateSheet_(ss, MASTER_SHEET, getHeaders_());
  SpreadsheetApp.getUi().alert(
    "Setup complete!\n\n" +
    "1. Run 'fetchNews' to collect articles\n" +
    "2. Run 'createHourlyTrigger' to automate"
  );
}

function createHourlyTrigger() {
  // Remove existing triggers
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "fetchNews") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger("fetchNews")
    .timeBased()
    .everyHours(1)
    .create();

  SpreadsheetApp.getUi().alert("Hourly trigger created! News will be fetched every hour.");
}

function removeTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  SpreadsheetApp.getUi().alert("All triggers removed.");
}


// ============================================================
// MENU
// ============================================================

function onOpen() {
  SpreadsheetApp.getUi().createMenu("News Tracker")
    .addItem("Fetch news now", "fetchNews")
    .addItem("Setup sheets", "setupSheets")
    .addSeparator()
    .addItem("Create hourly trigger", "createHourlyTrigger")
    .addItem("Remove triggers", "removeTriggers")
    .addSeparator()
    .addItem("Update summary", "updateSummaryManual")
    .addItem("Reformat all sheets", "reformatAllSheets")
    .addItem("Reorder sheet tabs", "reorderSheetsManual")
    .addItem("Backfill authors", "backfillAuthors")
    .addItem("Cleanup false AISI tags", "cleanupAisiFalsePositives")
    .addItem("Remove duplicate rows", "removeDuplicateRows")
    .addItem("Recover missed stories", "recoverMissedStories")
    .addItem("Sync monthly tabs", "syncMonthlyTabs")
    .addItem("Fix Privacy tags", "fixPrivacyTags")
    .addSeparator()
    .addItem("Test AISI scrape (debug)", "testAisiScrape")
    .addToUi();
}

// One-time cleanup: the old bare "aisi" keyword substring-matched words
// like "raising"/"praising", falsely tagging unrelated articles as AISI.
// Keeps AISI on scraped AISI posts (Source = "AISI") and on articles whose
// headline genuinely mentions the institute; strips it everywhere else.
// Rows left with no companies AND no topics are deleted outright — they
// only survived the relevance filter because of the false match.
function cleanupAisiFalsePositives() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var monthRegex = /^\d{4}-\d{2}$/;
  var realAisi = ["ai safety institute", "ai security institute", "uk ai safety"];
  var cleaned = 0, deleted = 0;

  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s];
    var name = sheet.getName();
    if (name !== MASTER_SHEET && !monthRegex.test(name)) continue;
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) continue;

    var data = sheet.getRange(2, 1, lastRow - 1, 10).getValues();

    // Bottom-up so row deletions don't shift the rows still to process
    for (var i = data.length - 1; i >= 0; i--) {
      var row = data[i];
      var companies = String(row[6] || "");
      if (companies.indexOf("AISI") < 0) continue;
      if (String(row[3]) === "AISI") continue; // scraped AISI blog post

      var headline = String(row[1] || "").toLowerCase();
      var legit = false;
      for (var k = 0; k < realAisi.length; k++) {
        if (headline.indexOf(realAisi[k]) >= 0) { legit = true; break; }
      }
      if (legit) continue;

      var newCompanies = removeTag_(companies, "AISI");
      var topics = String(row[7] || "").trim();
      var newTags = removeTag_(String(row[8] || ""), "AISI");

      if (!newCompanies && !topics) {
        sheet.deleteRow(i + 2);
        deleted++;
      } else {
        sheet.getRange(i + 2, 7).setValue(newCompanies);
        sheet.getRange(i + 2, 9).setValue(newTags);
        cleaned++;
      }
    }
  }

  var master = ss.getSheetByName(MASTER_SHEET);
  if (master) updateSummary_(ss, master);

  SpreadsheetApp.getUi().alert(
    "AISI cleanup complete.\n\n" +
    "Rows fixed (false AISI tag removed): " + cleaned + "\n" +
    "Rows deleted (no other tags left): " + deleted + "\n\n" +
    "Counts include monthly-tab copies of the same article."
  );
}

// One-time repair: two overlapping fetches (possible before the lock in
// fetchNews) could write the same batch twice, and the FT's two link
// formats let a few stories in twice. On every tab, keeps the first row
// for each link and drops later copies, plus fully blank rows left by a
// run that stopped halfway.
function removeDuplicateRows() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    report_("A fetch is still running. Try again in a minute.");
    return;
  }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheets = ss.getSheets();
    var removed = 0, tabs = 0;

    for (var s = 0; s < sheets.length; s++) {
      var sheet = sheets[s];
      if (sheet.getName() === SUMMARY_SHEET) continue;
      var lastRow = sheet.getLastRow();
      var lastCol = sheet.getLastColumn();
      if (lastRow < 3) continue;

      var linkCol = sheet.getRange(1, 1, 1, lastCol).getValues()[0].indexOf("Link");
      if (linkCol < 0) continue;

      var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      var seen = {}, kept = [];
      for (var r = 0; r < data.length; r++) {
        var link = linkKey_(data[r][linkCol]);
        if (data[r].join("") === "") continue;
        if (link && seen[link]) continue;
        if (link) seen[link] = true;
        kept.push(data[r]);
      }

      var drop = data.length - kept.length;
      if (drop === 0 || kept.length === 0) continue;
      sheet.getRange(2, 1, data.length, lastCol).clearContent();
      sheet.getRange(2, 1, kept.length, lastCol).setValues(kept);
      sheet.deleteRows(kept.length + 2, drop);
      removed += drop;
      tabs++;
    }

    autoFormatSheets_(ss);
    var master = ss.getSheetByName(MASTER_SHEET);
    if (master) updateSummary_(ss, master);
  } finally {
    lock.releaseLock();
  }

  report_(
    "Duplicate cleanup complete. Rows removed: " + removed + " (across " + tabs +
    " tabs, counting monthly-tab copies)."
  );
}

// One-time repair for the v3.28 Privacy keywords, on All News and every
// month tab, judged from the headline (descriptions aren't stored):
//   - removes Privacy where the headline only matched the old bare
//     "tracking" (toothbrushes, headphones, missile-tracking…)
//   - adds Privacy where the headline names privacy
//   - deletes a row left with no company, no topic and no AI in its
//     headline: it only got in through the false tag
function fixPrivacyTags() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    report_("A fetch is still running. Try again in a minute.");
    return;
  }
  var removed = 0, added = 0, deleted = [];
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheets = ss.getSheets();
    var monthRegex = /^\d{4}-\d{2}$/;
    var privacyOnly = { "Privacy": TOPIC_MAP["Privacy"] };

    for (var s = 0; s < sheets.length; s++) {
      var sheet = sheets[s];
      var name = sheet.getName();
      if (name !== MASTER_SHEET && !monthRegex.test(name)) continue;
      var lastRow = sheet.getLastRow();
      if (lastRow <= 1) continue;

      var data = sheet.getRange(2, 1, lastRow - 1, 10).getValues();
      var topicsCol = [], tagsCol = [], toDelete = [], changed = false;

      for (var i = 0; i < data.length; i++) {
        var headline = String(data[i][1] || "");
        var companies = splitTags_(data[i][6]);
        var topics = splitTags_(data[i][7]);
        var article = { headline: headline, description: "" };
        var named = matchKeywords_(article, privacyOnly).length > 0;
        var has = topics.indexOf("Privacy") >= 0;

        if (has && !named && /(^|[^a-z0-9])tracking/i.test(headline)) {
          topics.splice(topics.indexOf("Privacy"), 1);
          changed = true;
          if (name === MASTER_SHEET) removed++;
          if (companies.length === 0 && topics.length === 0 && !isAboutAi_(article)) {
            toDelete.push(i + 2);
            if (name === MASTER_SHEET) deleted.push(headline);
          }
        } else if (!has && named) {
          topics.push("Privacy");
          changed = true;
          if (name === MASTER_SHEET) added++;
        }
        topicsCol.push([topics.join(", ")]);
        tagsCol.push([companies.concat(topics).join(", ")]);
      }

      if (!changed) continue;
      sheet.getRange(2, 8, data.length, 1).setValues(topicsCol);
      sheet.getRange(2, 9, data.length, 1).setValues(tagsCol);
      for (var d = toDelete.length - 1; d >= 0; d--) sheet.deleteRow(toDelete[d]);
    }

    var master = ss.getSheetByName(MASTER_SHEET);
    if (master) updateSummary_(ss, master);
  } finally {
    lock.releaseLock();
  }
  report_(
    "Privacy tags fixed in All News: " + removed + " removed, " + added + " added, " +
    deleted.length + " rows deleted (monthly tabs updated to match)." +
    (deleted.length ? "\nDeleted:\n  " + deleted.join("\n  ") : "")
  );
}

function splitTags_(value) {
  return String(value || "").split(",").map(function(t) { return t.trim(); })
    .filter(function(t) { return t; });
}

function removeTag_(list, tag) {
  var parts = String(list).split(",");
  var kept = [];
  for (var i = 0; i < parts.length; i++) {
    var t = parts[i].trim();
    if (t && t !== tag) kept.push(t);
  }
  return kept.join(", ");
}

function reformatAllSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var expectedHeaders = getHeaders_();

  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    var name = s.getName();
    if (name === SUMMARY_SHEET) continue;
    var lastRow = s.getLastRow();
    var lastCol = s.getLastColumn();
    if (lastRow < 1 || lastCol < 1) continue;

    // Migrate: if old 8-column layout (no Author, no APA), add missing columns
    var headers = s.getRange(1, 1, 1, lastCol).getValues()[0];

    // Add Author column if missing (insert after Source = col 4)
    if (headers.indexOf("Author") < 0) {
      s.insertColumnAfter(4);
      s.getRange(1, 5).setValue("Author");
      lastCol++;
      // Re-read headers after insert
      headers = s.getRange(1, 1, 1, lastCol).getValues()[0];
    }

    // Add APA Citation column if missing
    if (headers.indexOf("APA Citation") < 0) {
      lastCol++;
      s.getRange(1, lastCol).setValue("APA Citation");
      headers = s.getRange(1, 1, 1, lastCol).getValues()[0];
    }

    // Clear ALL existing formatting first
    s.getRange(1, 1, s.getMaxRows(), s.getMaxColumns())
      .setBackground("#ffffff")
      .setFontFamily("Arial")
      .setFontSize(9)
      .setFontColor("#333333")
      .setFontWeight("normal");

    // Header row
    s.getRange(1, 1, 1, lastCol)
      .setFontWeight("bold")
      .setFontSize(10)
      .setBackground("#f3f3f3")
      .setFontColor("#333333");
    s.setFrozenRows(1);

    // Date format
    if (lastRow > 1) {
      s.getRange(2, 1, lastRow - 1, 1).setNumberFormat("dd/MM/yyyy");
    }

    // Sort by date descending (most recent on top)
    if (lastRow > 2) {
      s.getRange(2, 1, lastRow - 1, lastCol).sort({column: 1, ascending: false});
    }

    // Generate APA citations for rows missing one
    var citationCol = headers.indexOf("APA Citation") + 1;
    var authorCol = headers.indexOf("Author") + 1;
    if (lastRow > 1 && citationCol > 0) {
      var allData = s.getRange(2, 1, lastRow - 1, lastCol).getValues();
      for (var r = 0; r < allData.length; r++) {
        if (!allData[r][citationCol - 1] || allData[r][citationCol - 1] === "") {
          var date = new Date(allData[r][0]);
          var headline = allData[r][1];
          var link = allData[r][2];
          var source = allData[r][3];
          var author = authorCol > 0 ? allData[r][authorCol - 1] : "";
          if (headline && source) {
            var who = author || source;
            var dateStr = Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy, MMMM d");
            var citation = who + ". (" + dateStr + "). " + headline + ". " + source + ". " + link;
            s.getRange(r + 2, citationCol).setValue(citation);
          }
        }
      }
    }

    // Column widths
    s.setColumnWidth(1, 100);   // Date
    s.setColumnWidth(2, 450);   // Headline
    s.setColumnWidth(3, 200);   // Link
    s.setColumnWidth(4, 100);   // Source
    s.setColumnWidth(5, 150);   // Author
    if (lastCol >= 6) s.setColumnWidth(6, 150);   // Image URL
    if (lastCol >= 7) s.setColumnWidth(7, 180);   // Companies
    if (lastCol >= 8) s.setColumnWidth(8, 180);   // Topics
    if (lastCol >= 9) s.setColumnWidth(9, 250);   // Tags
    if (lastCol >= 10) s.setColumnWidth(10, 400); // APA Citation

    // Add filter for easy searching
    var existingFilter = s.getFilter();
    if (existingFilter) existingFilter.remove();
    if (lastRow > 1) {
      s.getRange(1, 1, lastRow, lastCol).createFilter();
    }
  }

  // Reorder tabs: Summary → All News → newest month → … → oldest
  reorderSheets_(ss);

  // Also update summary
  var master = ss.getSheetByName(MASTER_SHEET);
  if (master) updateSummary_(ss, master);

  SpreadsheetApp.getUi().alert("All sheets reformatted and reordered! Filters enabled — use the dropdown arrows in the header to search/filter by date, company, topic, etc.");
}

function reorderSheetsManual() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  reorderSheets_(ss);
  SpreadsheetApp.getUi().alert("Sheets reordered: Summary → All News → newest month first.");
}

function updateSummaryManual() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var master = ss.getSheetByName(MASTER_SHEET);
  if (master) {
    updateSummary_(ss, master);
    SpreadsheetApp.getUi().alert("Summary updated!");
  }
}

function backfillAuthors() {
  // Re-fetch RSS feeds and match by URL to fill in missing authors
  var authorByUrl = {};

  for (var i = 0; i < RSS_FEEDS.length; i++) {
    var feed = RSS_FEEDS[i];
    try {
      var articles = parseFeed_(feed.url, feed.source);
      for (var j = 0; j < articles.length; j++) {
        if (articles[j].author && articles[j].link) {
          authorByUrl[articles[j].link] = articles[j].author;
        }
      }
    } catch (e) {
      Logger.log("Backfill error for " + feed.source + ": " + e.message);
    }
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var filled = 0;

  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    var name = s.getName();
    if (name === SUMMARY_SHEET) continue;
    var lastRow = s.getLastRow();
    var lastCol = s.getLastColumn();
    if (lastRow < 2 || lastCol < 5) continue;

    var headers = s.getRange(1, 1, 1, lastCol).getValues()[0];
    var authorCol = headers.indexOf("Author") + 1;
    var linkCol = headers.indexOf("Link") + 1;
    var citationCol = headers.indexOf("APA Citation") + 1;
    if (authorCol < 1 || linkCol < 1) continue;

    var data = s.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (var r = 0; r < data.length; r++) {
      var currentAuthor = data[r][authorCol - 1];
      var link = data[r][linkCol - 1];
      if ((!currentAuthor || currentAuthor === "") && link && authorByUrl[link]) {
        // Fill in author
        s.getRange(r + 2, authorCol).setValue(authorByUrl[link]);
        filled++;

        // Update APA citation to include author
        if (citationCol > 0) {
          var date = new Date(data[r][0]);
          var headline = data[r][1];
          var source = data[r][3];
          var dateStr = Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy, MMMM d");
          var citation = authorByUrl[link] + ". (" + dateStr + "). " + headline + ". " + source + ". " + link;
          s.getRange(r + 2, citationCol).setValue(citation);
        }
      }
    }
  }

  SpreadsheetApp.getUi().alert("Backfill complete! Filled " + filled + " author names from current RSS feeds.");
}
