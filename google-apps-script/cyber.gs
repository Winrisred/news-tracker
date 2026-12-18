// ============================================================
// Cyber Tracker — Google Apps Script
// Version: v3.42 (2026-12)
//
// Collects cyber attacks in the age of AI, and the research and
// official warnings around them, for cyber.html. Three sections,
// kept apart by the Section column:
//
//   • Attacks — real cases, each with its MITRE ATT&CK stages and
//     who / how / against whom (the Diamond Model's corners):
//       – AI Cyber Misuse Tracker, Christopher Witkowski
//         (CC BY 4.0): human-reviewed entries, read as JSON.
//       – MITRE ATLAS (Apache 2.0): its case studies of type
//         "Incident", read as YAML whenever MITRE publishes a
//         new release. A case both hold is kept once.
//   • Intelligence — threat research and specialist journalism,
//     only the items that are about AI.
//   • Warnings — official alerts and advice, everything they send:
//     the Swiss NCSC and the FBI (their list pages are read), CIS,
//     NCSC UK, CERT-EU, and CISA's list of flaws under attack.
//
// Sheets:
//   • "All Cyber" — every record (this is the tab the page reads)
//   • "Summary"   — counts by section, source and stage
//
// Setup (use a NEW Google Sheet, separate from the other three):
//   1. Extensions → Apps Script → paste this code, save
//   2. Run setUpCyber() once: it makes the sheets, does the first
//      fetch (about a minute) and creates the 6-hour trigger
//   3. File → Share → Publish to web → "All Cyber" as CSV, and
//      paste the URL into CYBER_CSV_URL in cyber.html
//
// Nothing here opens a popup: results go to the execution log and
// a small notice in the sheet.
// ============================================================

const SCRIPT_VERSION = "v3.42";

const MASTER_SHEET = "All Cyber";
const SUMMARY_SHEET = "Summary";
const MAX_ROWS = 8000; // the oldest news and warnings go first; attacks always stay

const USER_AGENT = "Mozilla/5.0 NewsTracker/1.0";

const ATTACKS = "Attacks";
const INTELLIGENCE = "Intelligence";
const WARNINGS = "Warnings";

// ── Attacks ──
const ACMT = "AI Cyber Misuse Tracker";
const ACMT_JSON_URL = "https://raw.githubusercontent.com/yeggindustries/ai-cyber-misuse-tracker/HEAD/docs/entries.json";
const ACMT_PAGE = "https://github.com/yeggindustries/ai-cyber-misuse-tracker/blob/HEAD/docs/TRACKER.md";

const ATLAS = "MITRE ATLAS";
const ATLAS_DIR = "https://raw.githubusercontent.com/mitre-atlas/atlas-data/main/dist/v6/";
const ATLAS_PAGE = "https://atlas.mitre.org/studies/";
const ATLAS_RELEASE_KEY = "ATLAS_RELEASE"; // script property: the last release stored

// Attack software the cases name. Looked for in an entry's title and
// tags only: a summary may mention a tool the attackers didn't use.
const ATTACK_TOOLS = ["ARTEX", "PentAGI", "Cairn", "CyberStrikeAI", "HexStrike", "Strix", "OpenCode", "Claude Code"];

// ── Intelligence and warnings ──
// aiOnly keeps the items whose title or summary is about AI.
// skip drops titles that aren't news (product awards, podcasts…).
const FEEDS = [
  { section: WARNINGS, source: "CIS", url: "https://www.cisecurity.org/feed/advisories" },

  { section: INTELLIGENCE, source: "Google", url: "https://cloudblog.withgoogle.com/topics/threat-intelligence/rss/", aiOnly: true },
  { section: INTELLIGENCE, source: "Microsoft", url: "https://www.microsoft.com/en-us/security/blog/topic/threat-intelligence/feed/", aiOnly: true },
  { section: INTELLIGENCE, source: "Unit 42", url: "https://unit42.paloaltonetworks.com/feed/", aiOnly: true },
  { section: INTELLIGENCE, source: "Cisco Talos", url: "https://blog.talosintelligence.com/rss/", aiOnly: true },
  { section: INTELLIGENCE, source: "Krebs on Security", url: "https://krebsonsecurity.com/feed/", aiOnly: true },
  { section: INTELLIGENCE, source: "CyberScoop", url: "https://cyberscoop.com/feed/", aiOnly: true },

  { section: WARNINGS, source: "NCSC UK", url: "https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml" },
  { section: WARNINGS, source: "CERT-EU", url: "https://cert.europa.eu/publications/threat-intelligence-rss" },
  { section: WARNINGS, source: "CERT-EU", url: "https://cert.europa.eu/publications/security-advisories-rss" },

  { section: INTELLIGENCE, source: "CIS", url: "https://www.cisecurity.org/feed/blog", aiOnly: true }
];

// cisecurity.org's robots.txt asks for 10 seconds between requests
const CRAWL_DELAY_MS = { "www.cisecurity.org": 10000 };

const BACS = "NCSC Switzerland";
const BACS_ORIGIN = "https://www.bacs.admin.ch";
const BACS_LIST_URL = BACS_ORIGIN + "/en/hot-topics";

// cisa.gov answers Google's servers with "403 Forbidden", so it isn't
// asked. CISA's list of flaws under attack comes from the copy it keeps
// on GitHub for scripts (CC0), and the advisories it signs jointly with
// the FBI from the FBI's own list.
const CISA = "CISA";
const KEV_JSON_URL = "https://raw.githubusercontent.com/cisagov/kev-data/HEAD/known_exploited_vulnerabilities.json";
const KEV_PAGE = "https://www.cisa.gov/known-exploited-vulnerabilities-catalog";
const KEV_DAYS = 90; // how far back a run looks; older entries stay in the sheet

const FBI = "FBI";
const FBI_ORIGIN = "https://www.ic3.gov";
const FBI_LIST_URL = FBI_ORIGIN + "/CSA";

const AI_PATTERN = /(?:^|[^a-z0-9])(?:ai|ais|a\.i\.|artificial intelligence|machine learning|chatbots?|llms?|language models?|agentic|deepfakes?|artex|pentagi|cyberstrikeai|hexstrike)(?![a-z0-9])/;
const NOT_NEWS = /magic quadrant|forrester wave|\b(?:named|recognized as) an? (?:overall )?leader|\bleadership compass\b|\bwebinar\b|\bspotlight:/i;


// ============================================================
// MAIN
// ============================================================

// One run at a time: a second one started meanwhile would read the
// sheet before the first had written it, and store everything twice
function fetchCyber() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    report_("Another fetch is still running — skipped this one.");
    return;
  }
  try {
    fetchCyber_();
  } finally {
    lock.releaseLock();
  }
}

// The sheet is read once, brought up to date in memory, and written
// once, so a run costs about the same however long the archive gets.
function fetchCyber_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getOrCreateSheet_(ss);
  var rows = readRows_(sheet);
  var before = rows.map(rowKey_).join("\n");
  var log = [];

  // Attacks: an entry can be corrected after it is published, so the
  // stored copies follow the source
  var acmt = attempt_(ACMT, function() { return fetchAcmt_(rows); });
  if (acmt) rows = syncSource_(rows, ACMT, acmt, log);

  var atlas = attempt_(ATLAS, function() { return fetchAtlas_(rows); });
  if (atlas) rows = syncSource_(rows, ATLAS, atlas.items, log);
  rows = dropRepeats_(rows, atlas ? atlas.items : [], log);

  // News and warnings: added once, never changed
  var known = {};
  rows.forEach(function(r) { known[linkKey_(r.link)] = true; });
  var add = function(label, items) {
    var n = 0;
    (items || []).forEach(function(x) {
      var key = linkKey_(x.link);
      if (known[key]) return;
      known[key] = true;
      rows.push(x);
      n++;
    });
    if (n) log.push(label + " +" + n);
  };
  add(BACS, attempt_(BACS, fetchBacs_));
  add(FBI, attempt_(FBI, fetchFbi_));
  FEEDS.forEach(function(feed) { add(feed.source, attempt_(feed.source, function() { return fetchFeed_(feed); })); });

  // A day's entry on CISA's list can grow during the day, so it is
  // replaced rather than added once
  rows = refresh_(rows, CISA, attempt_(CISA, fetchKev_) || [], log);

  rows = trimRows_(sortRows_(rows));
  if (rows.map(rowKey_).join("\n") === before) {
    if (atlas) rememberAtlas_(atlas.release);
    report_("Cyber: nothing new.");
    return;
  }

  writeRows_(sheet, rows);
  if (atlas) rememberAtlas_(atlas.release); // only once it is in the sheet
  updateSummary_(ss, rows);
  report_("Cyber: " + rows.length + " records. " + (log.join(" · ") || "Details updated."));
}

// One source failing must not cost the others their run
function attempt_(label, read) {
  try {
    return read();
  } catch (e) {
    Logger.log(label + " error: " + e.message);
    return null;
  }
}

// Replaces a source's stored rows with its current list. An entry the
// source has withdrawn goes too, unless the list shrank by more than a
// fifth: that is more likely a broken file than a clear-out.
function syncSource_(rows, source, items, log) {
  var stored = rows.filter(function(r) { return r.source === source; });
  if (!items.length || items.length < stored.length * 0.8) {
    Logger.log(source + ": only " + items.length + " entries against " + stored.length + " stored — kept the stored ones.");
    return rows;
  }
  var had = {};
  stored.forEach(function(r) { had[r.id] = true; });
  var fresh = items.filter(function(x) { return !had[x.id]; }).length;
  if (fresh) log.push(source + " +" + fresh);
  return rows.filter(function(r) { return r.source !== source; }).concat(items);
}

// Puts in the latest version of each item, matched by ID
function refresh_(rows, label, items, log) {
  var had = {}, now = {};
  rows.forEach(function(r) { if (r.id) had[r.id] = true; });
  items.forEach(function(x) { now[x.id] = true; });
  var fresh = items.filter(function(x) { return !had[x.id]; }).length;
  if (fresh) log.push(label + " +" + fresh);
  return rows.filter(function(r) { return !now[r.id]; }).concat(items);
}

// A case in both datasets (they cite the same report) is kept once, as
// the AI Cyber Misuse Tracker has it, with a pointer to the ATLAS page.
function dropRepeats_(rows, atlasItems, log) {
  var refs = {}; // report link → ATLAS id, from this run's ATLAS read
  atlasItems.forEach(function(x) {
    x.refs.forEach(function(u) { refs[linkKey_(u)] = x.id; });
  });
  var repeated = {};
  rows.forEach(function(r) {
    if (r.source !== ACMT) return;
    (r.refs || [r.link]).forEach(function(u) {
      var id = refs[linkKey_(u)];
      if (id) r.alsoIn = id;
    });
    if (r.alsoIn) repeated[r.alsoIn] = true;
  });
  return rows.filter(function(r) { return !(r.source === ATLAS && repeated[r.id]); });
}


// ============================================================
// AI CYBER MISUSE TRACKER (JSON)
// ============================================================

// Real attacks only. The dataset also holds lab evaluations and
// policy news, which aren't cases.
const ACMT_SCOPES = { ai_enabled_offense: true, attack_on_ai_system: true };

function fetchAcmt_(rows) {
  var entries = JSON.parse(download_(ACMT_JSON_URL));
  // ATLAS is only read when MITRE publishes a release, so the pointers
  // found then are carried over on the runs in between
  var alsoIn = {};
  rows.forEach(function(r) { if (r.source === ACMT && r.alsoIn) alsoIn[r.id] = r.alsoIn; });
  return entries.filter(function(e) { return ACMT_SCOPES[e.scope]; }).map(function(e) {
    var ai = e.ai || {}, actor = e.actor || {}, targets = e.targets || {}, impact = e.impact || {};
    var sources = e.sources || [];
    var labels = (e.title + " | " + (e.tags || []).join(" | ")).toLowerCase().replace(/[_-]/g, " ");
    var tools = ATTACK_TOOLS.filter(function(t) {
      return new RegExp("(^|[^a-z0-9])" + t.toLowerCase() + "($|[^a-z0-9])").test(labels);
    });
    var title = cleanText_(e.title);
    return row_({
      date: day_((e.dates || {}).reported),
      dateType: "reported",
      section: ATTACKS,
      source: ACMT,
      id: e.id,
      headline: title,
      link: sources.length ? sources[0].url : ACMT_PAGE,
      summary: cleanText_(e.summary),
      stages: list_((e.techniques || {}).tactics),
      adversary: cleanText_(actor.name_as_reported),
      adversaryType: known_(actor.type),
      country: actor.attribution_basis === "stated_by_source" ? cleanText_(actor.attributed_country) : "",
      capability: list_(e.capability_domain),
      tools: tools.join("; "),
      models: list_(ai.models),
      autonomy: known_(ai.autonomy),
      victims: list_(targets.sectors).replace(/_/g, " "),
      regions: list_(targets.regions),
      outcome: known_(impact.outcome),
      severity: known_(impact.severity),
      evidence: known_((e.evidence || {}).verification),
      record: ACMT_PAGE + "#" + githubAnchor_(e.id + ": " + title),
      alsoIn: alsoIn[e.id] || "",
      refs: sources.map(function(s) { return s.url; })
    });
  });
}

// The #anchor GitHub gives a heading
function githubAnchor_(heading) {
  return heading.toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, "").replace(/ /g, "-");
}


// ============================================================
// MITRE ATLAS (YAML, one file per release)
// ============================================================
// ATLAS-latest.yaml holds the name of the newest release's file. The
// release itself (1.3 MB) is downloaded only when that name changes,
// about once a month, or when the sheet holds no ATLAS rows yet.

// { release, items }, or null when there is nothing new to read
function fetchAtlas_(rows) {
  var latest = download_(ATLAS_DIR + "ATLAS-latest.yaml").trim();
  if (!/^[\w.\-]+\.yaml$/.test(latest)) throw new Error("ATLAS-latest.yaml no longer names a release");
  var stored = rows.some(function(r) { return r.source === ATLAS; });
  var last = PropertiesService.getScriptProperties().getProperty(ATLAS_RELEASE_KEY);
  if (stored && last === latest) return null;
  return { release: latest, items: parseAtlas_(download_(ATLAS_DIR + latest)) };
}

function rememberAtlas_(release) {
  PropertiesService.getScriptProperties().setProperty(ATLAS_RELEASE_KEY, release);
}

function parseAtlas_(text) {
  var lines = text.split(/\r?\n/);
  var sections = yamlFields_(lines, 0);
  var tactics = yamlNames_(sections["tactics"]);
  var techniques = yamlNames_(sections["techniques"]);

  // Which stages and techniques each case went through, in order
  var steps = {}, current = null;
  sections["relationships"].forEach(function(line) {
    var m = line.match(/^ {4}- source: (\S+)/);
    if (m) { current = m[1]; return; }
    m = line.match(/^ {6}(target|tactic): (\S+)/);
    if (!m || !current) return;
    var s = steps[current] = steps[current] || { target: [], tactic: [] };
    if (s[m[1]].indexOf(m[2]) < 0) s[m[1]].push(m[2]);
  });

  var items = [];
  var cases = yamlFields_(sections["case-studies"], 2);
  for (var id in cases) {
    var f = yamlFields_(cases[id], 4);
    var get = function(key) { return cleanText_(stripMarkdown_(yamlScalar_(f[key]))); };
    if (get("type") !== "Incident") continue; // the rest are exercises and research
    var refs = yamlList_(f["references"], 4)
      .map(function(r) { return yamlScalar_(yamlFields_(r, 6)["url"]).trim(); })
      .filter(function(u) { return /^https?:/.test(u); });
    var did = steps[id] || { target: [], tactic: [] };
    var stages = did.tactic.map(function(t) { return slug_(tactics[t]); });
    var methods = [];
    did.target.forEach(function(t) {
      // Sub-techniques are named "Direct", "Infrastructure"…: use the parent
      var name = techniques[t.replace(/\.\d{3}$/, "")];
      if (name && methods.indexOf(name) < 0) methods.push(name);
    });
    items.push(row_({
      date: day_(get("start-date")),
      dateType: "started-" + (get("start-date-granularity") || "day").toLowerCase(),
      section: ATTACKS,
      source: ATLAS,
      id: id,
      headline: get("name"),
      link: ATLAS_PAGE + id,
      summary: shorten_(get("description"), 700),
      stages: stages.filter(String).join("; "),
      adversary: /^unknown( \w+)?( actor)?$/i.test(get("actor")) ? "" : get("actor"),
      capability: methods.slice(0, 5).join("; "),
      victims: get("target").replace(/\.$/, ""),
      record: ATLAS_PAGE + id,
      refs: refs
    }));
  }
  return items;
}

// ── Just enough YAML for ATLAS's files ──
// Apps Script has no YAML reader. ATLAS's files are machine-written, so
// their layout is regular: fields at a fixed indent, longer text folded
// onto deeper-indented lines.

// The fields at one indent: { name: [its lines] }. The text after the
// colon comes first, as a line of its own.
function yamlFields_(lines, indent) {
  var start = new RegExp("^ {" + indent + "}([A-Za-z][\\w.&-]*):(?: (.*))?$");
  var fields = {}, current = null;
  (lines || []).forEach(function(line) {
    var m = line.match(start);
    if (m) current = fields[m[1]] = [m[2] || ""];
    else if (current) current.push(line);
  });
  return fields;
}

// The entries of a list of maps, each as lines two spaces further in
function yamlList_(lines, indent) {
  var items = [], pad = " ".repeat(indent);
  (lines || []).forEach(function(line) {
    if (line.indexOf(pad + "- ") === 0) items.push([pad + "  " + line.substring(indent + 2)]);
    else if (items.length) items[items.length - 1].push(line);
  });
  return items;
}

// The text of a field, whichever way it is quoted or folded
function yamlScalar_(lines) {
  if (!lines) return "";
  var parts = lines.map(function(l) { return l.trim(); });
  if (/^[|>][+-]?$/.test(parts[0])) return parts.slice(1).join(" ").trim();
  var quote = parts[0].charAt(0);
  if (quote === '"') {
    // A line ending in \ runs straight on into the next
    return parts.join("\n").replace(/\\\n(\\ )?/g, function(m, space) { return space ? " " : ""; }).replace(/\n/g, " ")
      .replace(/^"|"\s*$/g, "")
      .replace(/\\(?:x([0-9A-Fa-f]{2})|u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8})|(.))/g, function(m, x, u, U, c) {
        if (c) return c === "n" || c === "t" ? " " : c;
        return String.fromCodePoint(parseInt(x || u || U, 16));
      });
  }
  var text = parts.join(" ").trim();
  return quote === "'" ? text.replace(/^'|'$/g, "").replace(/''/g, "'") : text;
}

// { id: name } for a section of named things
function yamlNames_(lines) {
  var names = {}, things = yamlFields_(lines, 2);
  for (var id in things) names[id] = cleanText_(yamlScalar_(yamlFields_(things[id], 4)["name"]));
  return names;
}

// "[[ref-1]]" citations go; "[text](url)" keeps its text
function stripMarkdown_(s) {
  return s.replace(/\[\[[^\]]*\]\]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "");
}


// ============================================================
// NCSC SWITZERLAND (no feed: its "Hot topics" page is read)
// ============================================================
// Each card on the page carries a date, a title, a summary and a link.

function fetchBacs_() {
  var html = download_(BACS_LIST_URL);
  var cards = html.split(/<div[^>]*\bid="teaser-item/).slice(1);
  var items = [];
  cards.forEach(function(card) {
    var date = card.match(/meta-info__item[^>]*>\s*(\d{1,2} [A-Z][a-z]+ \d{4})/);
    var title = card.match(/<h\d[^>]*>([\s\S]*?)<\/h\d>/);
    var text = card.match(/card__description[^>]*>([\s\S]*?)<\/div>/);
    var link = card.match(/<a\b[^>]*\bhref="([^"]+)"/);
    if (!title || !link) return;
    items.push(row_({
      date: date ? new Date(date[1] + " 12:00") : "",
      section: WARNINGS,
      source: BACS,
      headline: cleanText_(title[1]),
      link: link[1].charAt(0) === "/" ? BACS_ORIGIN + link[1] : link[1],
      summary: shorten_(cleanText_(text ? text[1] : ""), 240)
    }));
  });
  if (!items.length) throw new Error("no items found on its Hot topics page — has the layout changed?");
  return items;
}


// ============================================================
// FBI (its list of cyber alerts, many signed with CISA and others)
// ============================================================
// Its RSS feed holds only the five newest; the page has the whole year.

function fetchFbi_() {
  var items = [];
  download_(FBI_LIST_URL).split(/<li class="usa-collection__item"/).slice(1).forEach(function(entry) {
    var link = entry.match(/<a\b[^>]*usa-collection__heading[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    var date = entry.match(/<time\b[^>]*datetime="(\d{4}-\d{2}-\d{2})/);
    if (!link) return;
    items.push(row_({
      date: date ? day_(date[1]) : "",
      section: WARNINGS,
      source: FBI,
      headline: cleanText_(link[2]),
      link: link[1].charAt(0) === "/" ? FBI_ORIGIN + link[1] : link[1]
    }));
  });
  // The page shows one year at a time, so early January may be empty
  if (!items.length) throw new Error("no items found on its alerts page — a new year, or has the layout changed?");
  return items;
}


// ============================================================
// CISA (its list of flaws attackers are known to be using)
// ============================================================
// The list has one line per flaw, up to dozens a day. They become one
// item per day, which names the products affected.

function fetchKev_() {
  var since = Utilities.formatDate(new Date(Date.now() - KEV_DAYS * 24 * 3600 * 1000), "UTC", "yyyy-MM-dd");
  var days = {};
  JSON.parse(download_(KEV_JSON_URL)).vulnerabilities.forEach(function(v) {
    if (v.dateAdded >= since) (days[v.dateAdded] = days[v.dateAdded] || []).push(v);
  });

  return Object.keys(days).map(function(day) {
    var flaws = days[day], n = flaws.length;
    var products = [];
    flaws.forEach(function(v) {
      var name = cleanText_(v.product.indexOf(v.vendorProject) === 0 ? v.product : v.vendorProject + " " + v.product);
      if (products.indexOf(name) < 0) products.push(name);
    });
    var more = products.length - 8;
    var gangs = flaws.filter(function(v) { return v.knownRansomwareCampaignUse === "Known"; }).length;
    return row_({
      date: day_(day),
      section: WARNINGS,
      source: CISA,
      id: "KEV-" + day,
      headline: n === 1
        ? "Attackers are using a security flaw in " + products[0]
        : "Attackers are using " + n + " more security flaws",
      link: KEV_PAGE + (n === 1 ? "?field_cve=" + encodeURIComponent(flaws[0].cveID) : ""),
      summary: (n === 1
        ? cleanText_(flaws[0].vulnerabilityName) + " (" + flaws[0].cveID + ")."
        : "In " + products.slice(0, 8).join(", ") + (more > 0 ? " and " + more + " more" : "") + ".") +
        (gangs ? " " + (n === 1 ? "Ransomware groups use it." : "Ransomware groups use " + gangs + " of them.") : "")
    });
  });
}


// ============================================================
// FEEDS (RSS and Atom)
// ============================================================

function fetchFeed_(feed) {
  // Control characters are not allowed in XML, and some feeds have them
  var text = download_(feed.url).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  var root = XmlService.parse(text).getRootElement();
  var items = root.getName() === "feed" ? atomItems_(root) : rssItems_(root);

  return items.filter(function(x) {
    if (!x.title || !/^https?:/.test(x.link) || NOT_NEWS.test(x.title)) return false;
    return !feed.aiOnly || isAboutAi_(x);
  }).map(function(x) {
    return row_({
      date: x.date,
      section: feed.section,
      source: feed.source,
      headline: x.title,
      link: x.link,
      summary: shorten_(x.text.replace(/ The post .{1,300} appeared first on .{1,60}$/, ""), 240)
    });
  });
}

// Some feeds send the whole article as the description: its opening
// says what it is about, the rest mentions AI in passing
function isAboutAi_(x) {
  return AI_PATTERN.test((x.title + " " + x.text.substring(0, 300)).toLowerCase());
}

function rssItems_(root) {
  var channel = root.getChild("channel");
  return (channel ? channel.getChildren("item") : []).map(function(item) {
    return {
      title: cleanText_(getChildText_(item, "title")),
      link: getChildText_(item, "link").trim(),
      date: moment_(getChildText_(item, "pubDate")),
      text: cleanText_(getChildText_(item, "description"))
    };
  });
}

function atomItems_(root) {
  var ns = root.getNamespace();
  return root.getChildren("entry", ns).map(function(entry) {
    var link = "";
    entry.getChildren("link", ns).forEach(function(l) {
      var rel = l.getAttribute("rel");
      if (!link && (!rel || rel.getValue() === "alternate")) link = l.getAttribute("href").getValue();
    });
    return {
      title: cleanText_(getChildText_(entry, "title", ns)),
      link: link.trim(),
      date: moment_(getChildText_(entry, "published", ns) || getChildText_(entry, "updated", ns)),
      text: cleanText_(getChildText_(entry, "summary", ns) || getChildText_(entry, "content", ns))
    };
  });
}


// ============================================================
// DOWNLOADING
// ============================================================

var lastRequest_ = {}; // host → when it was last asked, for CRAWL_DELAY_MS

function download_(url) {
  var host = url.split("/")[2];
  var wait = (CRAWL_DELAY_MS[host] || 0) - (Date.now() - (lastRequest_[host] || 0));
  if (wait > 0) Utilities.sleep(wait);
  lastRequest_[host] = Date.now();

  var response = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true,
    followRedirects: true,
    headers: { "User-Agent": USER_AGENT }
  });
  if (response.getResponseCode() !== 200) throw new Error("HTTP " + response.getResponseCode() + " from " + url);
  return response.getContentText("UTF-8");
}


// ============================================================
// THE SHEET
// ============================================================

// Column header → field of a row
const COLUMNS = [
  ["Date", "date"], ["DateType", "dateType"], ["Section", "section"], ["Source", "source"],
  ["ID", "id"], ["Headline", "headline"], ["Link", "link"], ["Summary", "summary"],
  ["Stages", "stages"], ["Adversary", "adversary"], ["AdversaryType", "adversaryType"],
  ["Country", "country"], ["Capability", "capability"], ["Tools", "tools"], ["Models", "models"],
  ["Autonomy", "autonomy"], ["Victims", "victims"], ["Regions", "regions"], ["Outcome", "outcome"],
  ["Severity", "severity"], ["Evidence", "evidence"], ["Record", "record"], ["AlsoIn", "alsoIn"]
];

// A row with every field present
function row_(fields) {
  var row = { refs: fields.refs || [] }; // refs are only used during the run
  COLUMNS.forEach(function(c) { row[c[1]] = fields[c[1]] || ""; });
  return row;
}

function readRows_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  return sheet.getRange(2, 1, lastRow - 1, COLUMNS.length).getValues()
    .filter(function(values) { return String(values[5]).trim(); })
    .map(function(values) {
      var row = {};
      COLUMNS.forEach(function(c, i) {
        row[c[1]] = i === 0 ? values[0] : String(values[i]).trim();
      });
      return row;
    });
}

// What a row says, for telling whether a run changed anything
function rowKey_(row) {
  return COLUMNS.map(function(c) {
    var v = row[c[1]];
    return c[1] === "date" ? (v ? Utilities.formatDate(new Date(v), "UTC", "yyyy-MM-dd") : "") : String(v).trim();
  }).join("\t");
}

function sortRows_(rows) {
  var time = function(r) { return r.date ? new Date(r.date).getTime() : 0; };
  return rows.slice().sort(function(a, b) {
    return (time(b) - time(a)) || (String(a.link) < String(b.link) ? -1 : 1);
  });
}

function trimRows_(rows) {
  var over = rows.length - MAX_ROWS;
  if (over <= 0) return rows;
  var kept = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    if (over > 0 && rows[i].section !== ATTACKS) over--;
    else kept.unshift(rows[i]);
  }
  return kept;
}

function writeRows_(sheet, rows) {
  var values = rows.map(function(row) {
    return COLUMNS.map(function(c) { return c[1] === "date" ? row.date : cell_(row[c[1]]); });
  });
  var need = values.length + 1 - sheet.getMaxRows();
  if (need > 0) sheet.insertRowsAfter(sheet.getMaxRows(), need);
  sheet.getRange(2, 1, values.length, COLUMNS.length)
    .setValues(values)
    .setFontFamily("Arial").setFontSize(9).setFontColor("#333333");
  // The page reads dates as day/month/year, whatever the sheet's locale
  sheet.getRange(2, 1, values.length, 1).setNumberFormat("dd/MM/yyyy");
  var extra = sheet.getLastRow() - values.length - 1;
  if (extra > 0) sheet.getRange(values.length + 2, 1, extra, COLUMNS.length).clearContent();
}

// Text from other sites must never run as a formula in this sheet
function cell_(value) {
  var s = String(value == null ? "" : value);
  return /^[=+\-@]/.test(s) ? " " + s : s;
}

function getOrCreateSheet_(ss) {
  var sheet = ss.getSheetByName(MASTER_SHEET);
  if (sheet) return sheet;
  sheet = ss.insertSheet(MASTER_SHEET, 0);
  if (sheet.getMaxColumns() < COLUMNS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), COLUMNS.length - sheet.getMaxColumns());
  }
  sheet.getRange(1, 1, 1, COLUMNS.length)
    .setValues([COLUMNS.map(function(c) { return c[0]; })])
    .setFontWeight("bold").setFontFamily("Arial").setFontSize(10)
    .setBackground("#f3f3f3").setFontColor("#333333");
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(6, 420); // Headline
  sheet.setColumnWidth(8, 320); // Summary
  return sheet;
}

function updateSummary_(ss, rows) {
  var sheet = ss.getSheetByName(SUMMARY_SHEET) || ss.insertSheet(SUMMARY_SHEET);
  sheet.clear();

  var lines = [["CYBER TRACKER — SUMMARY", ""], ["Total records", rows.length], ["Last updated", new Date()], ["", ""]];
  var titles = [1];
  var block = function(title, field, only) {
    var counts = {};
    rows.forEach(function(r) {
      if (only && r.section !== only) return;
      String(r[field]).split(";").forEach(function(v) {
        v = v.trim();
        if (v) counts[v] = (counts[v] || 0) + 1;
      });
    });
    lines.push([title, ""]);
    titles.push(lines.length);
    Object.keys(counts).sort(function(a, b) { return counts[b] - counts[a]; })
      .forEach(function(k) { lines.push([k, counts[k]]); });
    lines.push(["", ""]);
  };
  block("BY SECTION", "section");
  block("ATTACKS BY STAGE", "stages", ATTACKS);
  block("ATTACKS BY SOURCE", "source", ATTACKS);
  block("INTELLIGENCE BY SOURCE", "source", INTELLIGENCE);
  block("WARNINGS BY SOURCE", "source", WARNINGS);

  sheet.getRange(1, 1, lines.length, 2).setValues(lines)
    .setFontFamily("Arial").setFontSize(9).setFontColor("#444444");
  sheet.getRange(3, 2).setNumberFormat("yyyy-MM-dd HH:mm");
  titles.forEach(function(r) {
    sheet.getRange(r, 1, 1, 2).setFontWeight("bold").setFontSize(11).setBackground("#f3f3f3");
  });
  sheet.setColumnWidth(1, 260);
}


// ============================================================
// UTILITIES
// ============================================================

function getChildText_(element, name, ns) {
  var child = ns ? element.getChild(name, ns) : element.getChild(name);
  return child ? child.getText() : "";
}

function cleanText_(text) {
  if (!text) return "";
  var decode = function(s) {
    return s.replace(/&#(\d+);/g, function(m, n) {
      try { return String.fromCodePoint(parseInt(n, 10)); } catch (e) { return m; }
    }).replace(/&#x([0-9a-fA-F]+);/g, function(m, n) {
      try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return m; }
    }).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
      .replace(/&(?:apos|rsquo|lsquo);/g, "'").replace(/&[lr]dquo;/g, '"')
      .replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&hellip;/g, "…")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  };
  // Feeds often carry HTML that is itself escaped, so tags are removed
  // once more after decoding — real ones only, not "x < y"
  var tags = /<\/?[a-z!][^>]*>/gi;
  return decode(String(text).replace(tags, " ")).replace(tags, " ").replace(/\s+/g, " ").trim();
}

// Cuts at the end of a sentence if there is one late enough, else a word
function shorten_(text, max) {
  if (text.length <= max) return text;
  var cut = text.substring(0, max);
  var stop = cut.lastIndexOf(". ");
  if (stop > max * 0.6) return cut.substring(0, stop + 1);
  return cut.substring(0, cut.lastIndexOf(" ")).replace(/[\s,;:.]+$/, "") + "…";
}

// "2026-10-29" → that day at noon, so no time zone can move it
function day_(iso) {
  var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : "";
}

// A feed's date, or blank: an undated item is stored undated
function moment_(s) {
  // CERT-EU writes its time zone as "CET", which JavaScript can't read
  var zoned = String(s || "").trim().replace(/ CEST$/, " +0200").replace(/ CET$/, " +0100");
  var d = new Date(zoned || NaN);
  return isNaN(d.getTime()) ? "" : d;
}

function list_(values) {
  return (values || []).map(function(v) { return cleanText_(String(v)).replace(/;/g, ","); }).filter(String).join("; ");
}

function known_(value) {
  return !value || value === "unknown" || value === "not_applicable" ? "" : String(value);
}

function slug_(name) {
  return String(name || "").toLowerCase().replace(/ /g, "-");
}

// Links are compared without their query string, # part and final slash
function linkKey_(url) {
  return String(url || "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
}

function report_(message) {
  Logger.log(message);
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(message, "Cyber Tracker", 15);
  } catch (e) {}
}


// ============================================================
// SETUP, TRIGGER & MENU
// ============================================================

// Everything the sheet needs, in one run. Safe to run again.
function setUpCyber() {
  getOrCreateSheet_(SpreadsheetApp.getActiveSpreadsheet());
  createSixHourTrigger();
  fetchCyber();
  report_("Set up (script " + SCRIPT_VERSION + "). Next: publish the '" + MASTER_SHEET + "' tab to the web as CSV.");
}

function createSixHourTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === "fetchCyber") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("fetchCyber").timeBased().everyHours(6).create();
  report_("Trigger created: fetches every 6 hours.");
}

function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach(function(t) { ScriptApp.deleteTrigger(t); });
  report_("All triggers removed.");
}

// Reads every source and logs what came back, without writing
function testSources() {
  var show = function(label, read) {
    var items = attempt_(label, read);
    Logger.log(label + ": " + (items ? items.length + (items.length ? " — " + items[0].headline : "") : "FAILED"));
  };
  show(ACMT, function() { return fetchAcmt_([]); });
  show(ATLAS, function() { return fetchAtlas_([]).items; });
  show(BACS, fetchBacs_);
  show(FBI, fetchFbi_);
  show(CISA, fetchKev_);
  FEEDS.forEach(function(f) { show(f.source + " (" + f.section + ")", function() { return fetchFeed_(f); }); });
  report_("Source test finished (script " + SCRIPT_VERSION + "). See the execution log.");
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Cyber Tracker")
    .addItem("Fetch now", "fetchCyber")
    .addSeparator()
    .addItem("Set up (sheets, first fetch, trigger)", "setUpCyber")
    .addItem("Create 6-hour trigger", "createSixHourTrigger")
    .addItem("Remove triggers", "removeTriggers")
    .addSeparator()
    .addItem("Test sources (debug)", "testSources")
    .addToUi();
}
