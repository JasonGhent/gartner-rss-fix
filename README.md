# gartner-rss-fix

A clean RSS 2.0 mirror of Gartner's newsroom feed
(`https://www.gartner.com/en/newsroom/rss`). The upstream feed is awkward for some
readers; this republishes it as well-formed RSS 2.0 via GitHub Pages.

## Output

- Feed: `https://<owner>.github.io/gartner-rss-fix/gartner.xml`
- Index: `https://<owner>.github.io/gartner-rss-fix/`

Item titles lead with the date (`Fri, May 22 — …`).

## How it works

`src/build.mjs` (Node) fetches the upstream feed via `src/fetch.py` (Python
`curl_cffi`, impersonating a current browser), parses each `<item>`, and rebuilds a
clean RSS 2.0 document (CDATA bodies, valid `pubDate`/`guid`, correct `atom:self`)
into `public/`.

`.github/workflows/build.yml` runs it every 4 hours on a GitHub-hosted runner and
deploys `public/` to GitHub Pages.

## Setup

1. Repo **Settings → Pages → Source: GitHub Actions**.
2. Subscribe your feed reader to `https://<owner>.github.io/gartner-rss-fix/gartner.xml`.

## Local run

```bash
npm install
python3 -m pip install curl_cffi
npm run build   # writes public/gartner.xml
```
