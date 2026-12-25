/* Durable board storage: Postgres when DATABASE_URL is set, otherwise a JSON file. */
"use strict";

var fs = require("fs");
var path = require("path");
var Board = require("./board.js");

var memory = {};
var pool = null;
function dataDir() {
  return process.env.HOME_BOARD_DATA_DIR || path.join(__dirname, "..", "data");
}

function stageKey(stage) {
  return stage === "preview" ? "preview" : "production";
}

function emptyRecord() {
  return { revision: 0, updatedAt: 0, data: null };
}

function jsonPath(key) {
  return path.join(dataDir(), "board-" + key + ".json");
}

function readJson(key) {
  try {
    return JSON.parse(fs.readFileSync(jsonPath(key), "utf8"));
  } catch (err) {
    return memory[key] || emptyRecord();
  }
}

function writeJson(key, record) {
  memory[key] = record;
  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(jsonPath(key), JSON.stringify(record));
  } catch (err) {
    /* Memory still holds the latest copy if the disk is read-only. */
  }
  return record;
}

function getPool() {
  if (pool) return pool;
  if (!process.env.DATABASE_URL) return null;
  try {
    pool = new (require("pg").Pool)({
      connectionString: process.env.DATABASE_URL,
      max: 4
    });
  } catch (err) {
    pool = null;
  }
  return pool;
}

async function ensureTable(client) {
  await client.query(
    "CREATE TABLE IF NOT EXISTS board_state (" +
      "id TEXT PRIMARY KEY," +
      "revision INTEGER NOT NULL," +
      "updated_at BIGINT NOT NULL," +
      "data JSONB NOT NULL" +
    ")"
  );
}

async function readRecord(stage) {
  var key = stageKey(stage);
  var db = getPool();
  var result, row;
  if (!db) return readJson(key);
  await ensureTable(db);
  result = await db.query("SELECT revision, updated_at, data FROM board_state WHERE id = $1", [key]);
  row = result.rows[0];
  if (!row) return emptyRecord();
  return { revision: row.revision || 0, updatedAt: Number(row.updated_at) || 0, data: row.data };
}

async function writeRecord(stage, record) {
  var key = stageKey(stage);
  var db = getPool();
  if (!db) return writeJson(key, record);
  await ensureTable(db);
  await db.query(
    "INSERT INTO board_state (id, revision, updated_at, data) VALUES ($1, $2, $3, $4::jsonb) " +
      "ON CONFLICT (id) DO UPDATE SET revision = EXCLUDED.revision, updated_at = EXCLUDED.updated_at, data = EXCLUDED.data",
    [key, record.revision, record.updatedAt, JSON.stringify(record.data)]
  );
  return record;
}

async function loadBoard(stage) {
  var record = await readRecord(stage);
  if (!record.data || !record.data.version) {
    record = {
      revision: 1,
      updatedAt: Date.now(),
      data: Board.normalizeBoard(null)
    };
    await writeRecord(stage, record);
  } else {
    record.data = Board.normalizeBoard(record.data);
  }
  return record;
}

async function saveBoard(stage, data, baseRevision) {
  var current = await loadBoard(stage);
  if (baseRevision != null && Number(baseRevision) !== Number(current.revision)) {
    return { conflict: true, record: current };
  }
  current = {
    revision: current.revision + 1,
    updatedAt: Date.now(),
    data: Board.normalizeBoard(data)
  };
  await writeRecord(stage, current);
  return { conflict: false, record: current };
}

async function mutateBoard(stage, mutator) {
  var current = await loadBoard(stage);
  var data = Board.normalizeBoard(current.data);
  var result = mutator(data) || {};
  current = {
    revision: current.revision + 1,
    updatedAt: Date.now(),
    data: Board.normalizeBoard(data)
  };
  await writeRecord(stage, current);
  return { record: current, result: result };
}

module.exports = {
  loadBoard: loadBoard,
  saveBoard: saveBoard,
  mutateBoard: mutateBoard,
  stageKey: stageKey
};
