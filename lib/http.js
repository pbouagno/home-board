/* Shared HTTP helpers for Home Board API routes. */
"use strict";

var Store = require("./store.js");
var Board = require("./board.js");

var MAX_BODY = 256 * 1024;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function webhookToken() {
  return String(process.env.IFTTT_WEBHOOK_TOKEN || "").trim();
}

function makerKey() {
  return String(process.env.IFTTT_MAKER_KEY || "").trim();
}

function readToken(request) {
  var header = request.headers.get("x-webhook-token") || "";
  var auth = request.headers.get("authorization") || "";
  var url;
  if (header) return header.trim();
  if (/^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, "").trim();
  try {
    url = new URL(request.url);
    return String(url.searchParams.get("token") || "").trim();
  } catch (err) {
    return "";
  }
}

function tokensMatch(given, expected) {
  var a = String(given || "");
  var b = String(expected || "");
  var i, out = 0;
  if (!a || !b || a.length !== b.length) return false;
  for (i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function readJsonBody(request) {
  var text = await request.text();
  if (text.length > MAX_BODY) {
    var err = new Error("too-large");
    err.status = 413;
    throw err;
  }
  if (!text) return {};
  return JSON.parse(text);
}

async function boardIdentity(request) {
  var identityMod = await import("../cursor/identity.js");
  return identityMod.getIdentity(request);
}

function stageOf(identity) {
  return identity && identity.stage === "preview" ? "preview" : "production";
}

async function requireBoardAccess(request) {
  var identity = await boardIdentity(request);
  if (identity && identity.verified) return { ok: true, identity: identity, stage: stageOf(identity) };
  if (!process.env.CURSOR_APP_ID && !process.env.VERCEL) {
    return { ok: true, identity: identity, stage: "production" };
  }
  if (identity && identity.reason === "missing_header") {
    /* Public published apps have no sign-in header. Private hosts already block unsigned callers. */
    return { ok: true, identity: { stage: "production", appVisibility: "public" }, stage: "production" };
  }
  return { ok: false, identity: identity };
}

async function handleStateGet(request) {
  var access = await requireBoardAccess(request);
  var record;
  if (!access.ok) return json(401, { error: "Sign in to open the shared board." });
  record = await Store.loadBoard(access.stage);
  return json(200, {
    shared: true,
    revision: record.revision,
    updatedAt: record.updatedAt,
    data: record.data
  });
}

async function handleStatePut(request) {
  var access = await requireBoardAccess(request);
  var body, saved;
  if (!access.ok) return json(401, { error: "Sign in to save the shared board." });
  try {
    body = await readJsonBody(request);
  } catch (err) {
    return json(err.status || 400, { error: "The board update was not valid JSON." });
  }
  if (!body || !body.data || typeof body.data !== "object") {
    return json(400, { error: "Send the board data to save." });
  }
  saved = await Store.saveBoard(access.stage, body.data, body.revision);
  if (saved.conflict) {
    return json(409, {
      error: "The board changed on another device.",
      revision: saved.record.revision,
      updatedAt: saved.record.updatedAt,
      data: saved.record.data
    });
  }
  return json(200, {
    shared: true,
    revision: saved.record.revision,
    updatedAt: saved.record.updatedAt,
    data: saved.record.data
  });
}

async function handleStatus(request) {
  var access = await requireBoardAccess(request);
  var record;
  var origin;
  if (!access.ok) return json(401, { error: "Sign in to read sync status." });
  record = await Store.loadBoard(access.stage);
  try { origin = new URL(request.url).origin; } catch (err) { origin = ""; }
  return json(200, {
    shared: true,
    revision: record.revision,
    webhookConfigured: !!webhookToken(),
    makerKeyConfigured: !!makerKey(),
    endpoints: {
      reminders: origin + "/api/webhooks/ifttt/reminders",
      calendar: origin + "/api/webhooks/ifttt/calendar",
      lists: origin + "/api/webhooks/ifttt/lists"
    }
  });
}

async function handleWebhook(request, kind) {
  var expected = webhookToken();
  var given = readToken(request);
  var body, mutated, identity, stage;
  if (!expected) return json(503, { error: "IFTTT_WEBHOOK_TOKEN is not configured." });
  if (!tokensMatch(given, expected)) return json(401, { error: "The webhook token was missing or did not match." });
  try {
    body = await readJsonBody(request);
  } catch (err) {
    return json(err.status || 400, { error: "The webhook body was not valid JSON." });
  }
  identity = await boardIdentity(request);
  stage = identity && identity.verified ? stageOf(identity) : "production";
  mutated = await Store.mutateBoard(stage, function (data) {
    if (kind === "reminders") return Board.applyReminder(data, body || {});
    if (kind === "lists") return Board.applyListWebhook(data, body || {});
    return Board.applyCalendar(data, body || {});
  });
  return json(200, {
    ok: true,
    revision: mutated.record.revision,
    result: mutated.result
  });
}

module.exports = {
  json: json,
  handleStateGet: handleStateGet,
  handleStatePut: handleStatePut,
  handleStatus: handleStatus,
  handleWebhook: handleWebhook,
  webhookToken: webhookToken
};
