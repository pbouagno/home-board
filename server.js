/* Local and npm-start server for the shared Home Board. */
"use strict";

var http = require("http");
var fs = require("fs");
var path = require("path");
var Http = require("./lib/http.js");

var ROOT = __dirname;
var PORT = parseInt(process.env.PORT, 10) || 8787;
var TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".ics": "text/calendar; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8"
};

function safeFile(urlPath) {
  var decoded = decodeURIComponent(String(urlPath || "/").split("?")[0]);
  var resolved;
  if (decoded === "/") decoded = "/index.html";
  resolved = path.normalize(path.join(ROOT, decoded));
  if (resolved.indexOf(ROOT) !== 0) return null;
  if (resolved.indexOf(path.join(ROOT, "data")) === 0) return null;
  if (resolved.indexOf(path.join(ROOT, "lib")) === 0) return null;
  if (resolved.indexOf(path.join(ROOT, "cursor")) === 0) return null;
  return resolved;
}

function sendFile(res, filePath) {
  fs.readFile(filePath, function (err, buf) {
    var ext;
    if (err) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "content-type": TYPES[ext] || "application/octet-stream" });
    res.end(buf);
  });
}

function toRequest(req, body) {
  var headers = new Headers();
  var key;
  var host = req.headers.host || "127.0.0.1";
  var url = "http://" + host + req.url;
  for (key in req.headers) {
    if (Object.prototype.hasOwnProperty.call(req.headers, key) && req.headers[key] != null) {
      headers.set(key, String(req.headers[key]));
    }
  }
  return new Request(url, {
    method: req.method,
    headers: headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : body
  });
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    var size = 0;
    req.on("data", function (chunk) {
      size += chunk.length;
      if (size > 256 * 1024) {
        reject(new Error("too-large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", function () { resolve(Buffer.concat(chunks)); });
    req.on("error", reject);
  });
}

async function sendWeb(res, response) {
  var buf = Buffer.from(await response.arrayBuffer());
  var headers = {};
  response.headers.forEach(function (value, key) { headers[key] = value; });
  res.writeHead(response.status, headers);
  res.end(buf);
}

async function handleApi(req, res) {
  var url = new URL(req.url, "http://" + (req.headers.host || "127.0.0.1"));
  var body = Buffer.alloc(0);
  var request;
  if (req.method !== "GET" && req.method !== "HEAD") body = await readBody(req);
  request = toRequest(req, body);
  if (url.pathname === "/api/state" && req.method === "GET") return sendWeb(res, await Http.handleStateGet(request));
  if (url.pathname === "/api/state" && (req.method === "PUT" || req.method === "POST")) return sendWeb(res, await Http.handleStatePut(request));
  if (url.pathname === "/api/sync-status" && req.method === "GET") return sendWeb(res, await Http.handleStatus(request));
  if (url.pathname === "/api/webhooks/ifttt/reminders" && req.method === "POST") return sendWeb(res, await Http.handleWebhook(request, "reminders"));
  if (url.pathname === "/api/webhooks/ifttt/calendar" && req.method === "POST") return sendWeb(res, await Http.handleWebhook(request, "calendar"));
  if (url.pathname === "/api/webhooks/ifttt/lists" && req.method === "POST") return sendWeb(res, await Http.handleWebhook(request, "lists"));
  if (url.pathname === "/api/events" && req.method === "GET") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive"
    });
    res.write("event: ping\ndata: {}\n\n");
    req.on("close", function () { res.end(); });
    return;
  }
  res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: "Unknown API route." }));
}

var server = http.createServer(function (req, res) {
  var filePath;
  if (String(req.url || "").indexOf("/api/") === 0) {
    handleApi(req, res).catch(function () {
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "The shared board hit a server problem." }));
    });
    return;
  }
  filePath = safeFile(req.url);
  if (!filePath) {
    res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    res.end("Bad path");
    return;
  }
  sendFile(res, filePath);
});

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", function () {
    console.log("Home Board shared server on http://127.0.0.1:" + PORT);
  });
}

module.exports = server;
