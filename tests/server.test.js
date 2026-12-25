"use strict";

var http = require("http");
var path = require("path");
var fs = require("fs");
var os = require("os");
var Board = require("../lib/board.js");
var Model = require("../js/model.js");

var failures = 0;

function check(cond, msg) {
  if (!cond) {
    failures++;
    console.error("FAIL " + msg);
  }
}

function eq(actual, expected, msg) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures++;
    console.error("FAIL " + msg);
    console.error("  expected " + JSON.stringify(expected));
    console.error("  actual   " + JSON.stringify(actual));
  }
}

(function reminderRouting() {
  var data = Model.normalizeData(Model.seed());
  var grocery = Board.applyReminder(data, { title: "Webhook milk", list: "Grocery", completed: false });
  eq(grocery.kind, "list", "grocery reminder lands on lists");
  check(data.todos.some(function (todo) { return todo.title === "Webhook milk" && !todo.done; }), "grocery item added");
  var again = Board.applyReminder(data, { title: "Webhook milk", list: "Grocery List", completed: true });
  eq(again.action, "updated", "same grocery title is deduped");
  check(data.todos.filter(function (todo) { return todo.title === "Webhook milk"; }).length === 1, "grocery title stays unique");
  var task = Board.applyReminder(data, { title: "Webhook stretch", list: "Personal", assignee: "Paul", completed: false });
  eq(task.kind, "task", "unknown list becomes a task");
  check(data.chores.some(function (chore) { return chore.title === "Webhook stretch"; }), "task added");
  var grabs = Board.applyReminder(data, { title: "Sweep porch", assignee: "Up for Grabs" });
  eq(grabs.assignee, "Up for Grabs", "up for grabs stays unassigned");
})();

(function calendarAndLists() {
  var data = Model.normalizeData(Model.seed());
  var added = Board.applyCalendar(data, {
    title: "Webhook dentist",
    start: "2026-12-26T14:00:00",
    end: "2026-12-26T15:00:00",
    member: "Jordan",
    location: "Clinic"
  });
  eq(added.action, "added", "calendar event added");
  var updated = Board.applyCalendar(data, {
    title: "Webhook dentist",
    start: "2026-12-26T14:00:00",
    location: "Clinic 2"
  });
  eq(updated.action, "updated", "calendar event deduped by title and start");
  check(data.events.filter(function (ev) { return ev.summary === "Webhook dentist"; }).length === 1, "calendar title stays unique");
  var list = Board.applyListWebhook(data, { list: "Supplies", item: "Webhook soap", checked: false });
  eq(list.kind, "list", "lists webhook adds an item");
  Board.applyListWebhook(data, { list: "Supplies", item: "Webhook soap", checked: true });
  check(data.todos.some(function (todo) { return todo.title === "Webhook soap" && todo.done; }), "lists webhook can check an item");
})();

function request(port, method, urlPath, body, headers) {
  return new Promise(function (resolve, reject) {
    var req = http.request({
      hostname: "127.0.0.1",
      port: port,
      path: urlPath,
      method: method,
      headers: headers || {}
    }, function (res) {
      var chunks = [];
      res.on("data", function (chunk) { chunks.push(chunk); });
      res.on("end", function () {
        var text = Buffer.concat(chunks).toString("utf8");
        var json = null;
        try { json = JSON.parse(text); } catch (err) { json = text; }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function liveServer() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), "home-board-"));
  process.env.HOME_BOARD_DATA_DIR = dir;
  process.env.IFTTT_WEBHOOK_TOKEN = "test-webhook-token";
  delete process.env.DATABASE_URL;
  var server = require("../server.js");
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  var port = server.address().port;
  var denied = await request(port, "POST", "/api/webhooks/ifttt/reminders", JSON.stringify({ title: "Nope", list: "Grocery" }), { "content-type": "application/json" });
  eq(denied.status, 401, "webhook rejects a missing token");
  var reminder = await request(
    port,
    "POST",
    "/api/webhooks/ifttt/reminders?token=test-webhook-token",
    JSON.stringify({ title: "Server milk", list: "Grocery", completed: false }),
    { "content-type": "application/json" }
  );
  eq(reminder.status, 200, "reminders webhook accepts query token");
  var calendar = await request(
    port,
    "POST",
    "/api/webhooks/ifttt/calendar",
    JSON.stringify({ title: "Server picnic", start: "2026-12-27T11:00:00", end: "2026-12-27T12:00:00", member: "Sam" }),
    { "content-type": "application/json", "X-Webhook-Token": "test-webhook-token" }
  );
  eq(calendar.status, 200, "calendar webhook accepts header token");
  var lists = await request(
    port,
    "POST",
    "/api/webhooks/ifttt/lists",
    JSON.stringify({ list: "To-Do", item: "Server towels", checked: false }),
    { "content-type": "application/json", Authorization: "Bearer test-webhook-token" }
  );
  eq(lists.status, 200, "lists webhook accepts bearer token");
  var state = await request(port, "GET", "/api/state");
  eq(state.status, 200, "shared state loads");
  check(state.body.data.todos.some(function (todo) { return todo.title === "Server milk"; }), "reminder webhook item is on the board");
  check(state.body.data.events.some(function (ev) { return ev.summary === "Server picnic"; }), "calendar webhook event is on the board");
  check(state.body.data.todos.some(function (todo) { return todo.title === "Server towels"; }), "lists webhook item is on the board");
  var status = await request(port, "GET", "/api/sync-status");
  check(status.body.webhookConfigured === true, "sync status reports the webhook token");
  check(JSON.stringify(status.body).indexOf("test-webhook-token") === -1, "sync status does not echo the token");
  await new Promise(function (resolve) { server.close(resolve); });
}

liveServer().then(function () {
  if (failures) {
    console.error(failures + " failed");
    process.exit(1);
  }
  console.log("server tests passed");
}).catch(function (err) {
  console.error(err);
  process.exit(1);
});
