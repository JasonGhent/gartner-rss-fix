// Fetch Gartner's newsroom RSS and re-serialize it into clean, well-formed RSS 2.0,
// writing public/gartner.xml + index.html.
import { XMLParser } from "fast-xml-parser";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import * as crypto from "node:crypto";

const execFileP = promisify(execFile);

const SRC = process.env.GARTNER_RSS_URL ?? "https://www.gartner.com/en/newsroom/rss";
const SELF = process.env.FEED_SELF_URL ?? ""; // public URL of the published feed, for <atom:self>
const FETCH_PY = fileURLToPath(new URL("./fetch.py", import.meta.url));

const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const esc = (s) => xml(s).replace(/"/g, "&quot;");
const cdata = (h) => `<![CDATA[${String(h).replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
const titleDate = (d) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" }).format(d);

// True when the response isn't an actual feed (e.g. an interstitial/error page).
function notAFeed(t) {
  return !/<rss|<channel|<feed/i.test(t);
}

// Fetch via curl_cffi (Python), impersonating a real browser's TLS/HTTP fingerprint
// — the upstream rejects clients whose fingerprint doesn't match a current browser.
async function fetchOnce(profile) {
  const { stdout } = await execFileP("python3", [FETCH_PY, profile], {
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GARTNER_RSS_URL: SRC },
  });
  if (notAFeed(stdout)) throw new Error("upstream did not return a feed");
  return stdout;
}

// The upstream is intermittent; rotate browser profiles and retry.
async function fetchGartner() {
  const profiles = ["chrome", "safari17_0", "chrome", "safari17_0", "chrome"];
  let last;
  for (let i = 0; i < profiles.length; i++) {
    try {
      return await fetchOnce(profiles[i]);
    } catch (e) {
      last = e.message;
      console.warn(`fetch attempt ${i + 1}/${profiles.length} (${profiles[i]}) failed: ${last}`);
      if (i < profiles.length - 1) await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
  throw new Error(`Gartner fetch failed after ${profiles.length} attempts: ${last}`);
}

// Read from a local file (GARTNER_RSS_FILE) for offline/testing, else fetch live.
async function getSource() {
  return process.env.GARTNER_RSS_FILE ? readFile(process.env.GARTNER_RSS_FILE, "utf8") : fetchGartner();
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", processEntities: true });

function buildFeed(srcXml) {
  const channel = parser.parse(srcXml)?.rss?.channel;
  const raw = channel?.item;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];

  const items = list
    .map((it) => {
      const link = String(it.link ?? "");
      const guidVal = it.guid && typeof it.guid === "object" ? it.guid["#text"] : it.guid;
      const pub = it.pubDate ? new Date(String(it.pubDate)) : undefined;
      const date = pub && !isNaN(pub.getTime()) ? pub : undefined;
      const desc = String(it.description ?? "").trim();
      const titleText = String(it.title ?? "").trim();
      return {
        id: `gartner:${guidVal ? hash(String(guidVal)) : hash(link)}`,
        // Title leads with the date.
        title: date ? `${titleDate(date)} — ${titleText}` : titleText,
        link,
        date,
        body: [
          desc ? `<p>${desc}</p>` : "",
          link ? `<p><a href="${esc(link)}">Read the full press release &raquo;</a></p>` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    })
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));

  const now = new Date().toUTCString();
  const itemXml = items
    .map((it) =>
      [
        "    <item>",
        `      <title>${xml(it.title)}</title>`,
        it.link ? `      <link>${xml(it.link)}</link>` : "",
        `      <guid isPermaLink="false">${xml(it.id)}</guid>`,
        it.date ? `      <pubDate>${it.date.toUTCString()}</pubDate>` : "",
        `      <description>${cdata(it.body)}</description>`,
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n");

  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Gartner Press Releases</title>
    <link>https://www.gartner.com/en/newsroom</link>
${SELF ? `    <atom:link href="${xml(SELF)}" rel="self" type="application/rss+xml" />\n` : ""}    <description>Gartner newsroom press releases, normalized to clean RSS 2.0.</description>
    <language>en-us</language>
    <generator>gartner-rss-fix</generator>
    <lastBuildDate>${now}</lastBuildDate>
${itemXml}
  </channel>
</rss>
`;
  return { feed, count: items.length, now };
}

const src = await getSource();
const { feed, count, now } = buildFeed(src);
await mkdir("public", { recursive: true });
await writeFile("public/gartner.xml", feed, "utf8");
await writeFile(
  "public/index.html",
  `<!doctype html><meta charset="utf-8"><title>gartner-rss-fix</title>
<body style="font:15px/1.5 system-ui,sans-serif;max-width:700px;margin:3rem auto;padding:0 1rem">
<h1>gartner-rss-fix</h1>
<p>A clean RSS 2.0 mirror of the Gartner newsroom feed.</p>
<p>Feed: <a href="./gartner.xml">gartner.xml</a> — ${count} items, updated ${now}.</p>
</body>`,
  "utf8",
);
console.log(`Wrote public/gartner.xml (${count} items)`);
