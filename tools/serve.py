#!/usr/bin/env python3
"""Serve Home Board, and optionally fetch allowlisted calendar feeds.

Browsers cannot read a Google or iCloud calendar link: those servers do not
send Access-Control-Allow-Origin, and this app has no place to hide an OAuth
secret. This process serves the static files and can fetch those links for
the iPad, from your own network.

    python3 tools/serve.py
    python3 tools/serve.py --listen 0.0.0.0 --port 8080 --token choose-a-secret

Then, in the app, Settings, Proxy prefix:

    http://THIS-COMPUTER:8080/fetch?token=choose-a-secret&url=

An HTTPS page cannot call an HTTP proxy. Use HTTP for both on a trusted LAN,
or put HTTPS in front of this process. See the README.
"""

import argparse
import hmac
import os
import sys
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_BYTES = 8 * 1024 * 1024
TIMEOUT = 20
UA = "HomeBoardCalendar/1.0"


def host_allowed(hostname):
    host = (hostname or "").lower().rstrip(".")
    if host == "calendar.google.com":
        return True
    if host == "icloud.com" or host.endswith(".icloud.com"):
        return True
    return False


def check_target(raw):
    parsed = urlparse(raw)
    if parsed.scheme != "https":
        raise ValueError("Only https calendar links are fetched.")
    if parsed.username or parsed.password:
        raise ValueError("Links with a username or password are refused.")
    if not host_allowed(parsed.hostname):
        raise ValueError("Only calendar.google.com and icloud.com links are fetched.")
    if not parsed.path or parsed.path == "/":
        raise ValueError("The link needs a calendar path.")
    return parsed.geturl()


class GuardRedirect(urllib.request.HTTPRedirectHandler):
    max_redirs = 4

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_target(newurl)
        return urllib.request.HTTPRedirectHandler.redirect_request(
            self, req, fp, code, msg, headers, newurl
        )


def fetch_calendar(url):
    safe = check_target(url)
    opener = urllib.request.build_opener(GuardRedirect())
    req = urllib.request.Request(
        safe,
        headers={"User-Agent": UA, "Accept": "text/calendar, text/plain, */*"},
    )
    chunks = []
    total = 0
    with opener.open(req, timeout=TIMEOUT) as res:
        while True:
            block = res.read(65536)
            if not block:
                break
            total += len(block)
            if total > MAX_BYTES:
                raise ValueError("The calendar file is larger than 8 MB.")
            chunks.append(block)
    return b"".join(chunks)


class Handler(SimpleHTTPRequestHandler):
    server_version = "HomeBoard/1.0"
    token = ""

    def log_request(self, code="-", size="-"):
        if urlparse(self.path).path == "/fetch":
            sys.stderr.write("%s - fetch %s\n" % (self.address_string(), code))
            return
        SimpleHTTPRequestHandler.log_request(self, code, size)

    def end_headers(self):
        if urlparse(self.path).path == "/fetch":
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-cache")
        SimpleHTTPRequestHandler.end_headers(self)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def blocked_path(self, path):
        parts = [part for part in unquote(path).split("/") if part]
        for part in parts:
            if part.startswith("."):
                return True
        return False

    def do_OPTIONS(self):
        if urlparse(self.path).path == "/fetch":
            self.send_response(204)
            self.end_headers()
            return
        self.send_error(404)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/fetch":
            self.handle_fetch(parsed)
            return
        if self.blocked_path(parsed.path):
            self.send_error(404)
            return
        SimpleHTTPRequestHandler.do_GET(self)

    def handle_fetch(self, parsed):
        qs = parse_qs(parsed.query)
        if self.token:
            given = (qs.get("token") or [""])[0]
            if not hmac.compare_digest(given, self.token):
                self.send_error(401, "Token required")
                return
        raw = (qs.get("url") or [""])[0].strip()
        if not raw:
            self.send_error(400, "Missing url")
            return
        try:
            body = fetch_calendar(raw)
        except ValueError as err:
            self.send_error(400, str(err))
            return
        except urllib.error.HTTPError as err:
            self.send_error(502, "Calendar server returned %s" % err.code)
            return
        except Exception:
            self.send_error(502, "Calendar fetch failed")
            return
        text = body.decode("utf-8", "replace")
        if "BEGIN:VCALENDAR" not in text and "BEGIN:VEVENT" not in text:
            self.send_error(502, "Response was not a calendar file")
            return
        data = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/calendar; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    parser = argparse.ArgumentParser(description="Serve Home Board and an allowlisted calendar proxy.")
    parser.add_argument("--listen", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--token", default=os.environ.get("HOMEBOARD_TOKEN", ""))
    args = parser.parse_args()
    if args.listen in ("0.0.0.0", "::") and not args.token:
        print(
            "Warning: listening on all interfaces without a token. Anyone who can reach this port can ask it to fetch allowlisted calendar links.",
            file=sys.stderr,
        )
    os.chdir(ROOT)
    Handler.token = args.token
    Handler.extensions_map = dict(Handler.extensions_map)
    Handler.extensions_map.update({
        ".webmanifest": "application/manifest+json",
        ".js": "text/javascript",
        ".ics": "text/calendar",
        ".ttf": "font/ttf",
    })
    httpd = ThreadingHTTPServer((args.listen, args.port), Handler)
    shown = args.listen
    print("Home Board at http://%s:%s/" % (shown, args.port))
    if args.token:
        print("Proxy prefix: http://%s:%s/fetch?token=%s&url=" % (shown, args.port, args.token))
    else:
        print("Proxy prefix: http://%s:%s/fetch?url=" % (shown, args.port))
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print()
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
