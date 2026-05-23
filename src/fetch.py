"""Fetch a URL with curl_cffi, impersonating a real browser's TLS/HTTP fingerprint.

Usage: python3 fetch.py [profile]   (default profile: chrome)
Reads the URL from GARTNER_RSS_URL. Prints the response body to stdout.
"""
import os
import sys

from curl_cffi import requests

url = os.environ.get("GARTNER_RSS_URL", "https://www.gartner.com/en/newsroom/rss")
profile = sys.argv[1] if len(sys.argv) > 1 else "chrome"

resp = requests.get(url, impersonate=profile, timeout=30)
sys.stdout.write(resp.text)
