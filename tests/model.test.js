"use strict";

var assert = require("assert");
var ics = require("../js/ics.js");
var model = require("../js/model.js");

global.HomeBoardICS = ics;

var failures = 0;

function check(cond, msg) {
  if (!cond) {
    failures++;
    console.error("FAIL " + msg);
  }
}

function eq(actual, expected, msg) {
  var a = JSON.stringify(actual);
  var e = JSON.stringify(expected);
  if (a !== e) {
    failures++;
    console.error("FAIL " + msg);
    console.error("  expected " + e);
    console.error("  actual   " + a);
  }
}

(function seedHasBoard() {
  var data = model.seed();
  check(data.version === 2, "seed version 2");
  check(data.people.length === 4, "seed people");
  check(data.events.length >= 4, "seed events");
  check(data.lists.length >= 2, "seed lists");
  check(data.todos.length >= 4, "seed todos");
  check(data.chores.length >= 4, "seed chores");
  check(data.rewards.length >= 2, "seed rewards");
  check(data.recipes.length >= 2, "seed recipes");
  check(data.meals.length >= 7, "seed meals");
  check(data.lists[0].groups.length >= 1, "grocery groups");
})();

(function migrateV1() {
  var v1 = {
    version: 1,
    people: [{ id: "p1", name: "Paul", color: "#8AA4B5" }],
    calendars: [{ id: "c1", name: "This iPad", source: "local", enabled: true }],
    events: [{ id: "e1", summary: "Keep me", calendarId: "c1", source: "local" }],
    lists: [{ id: "l1", name: "Chores" }, { id: "l2", name: "Grocery" }],
    todos: [
      { id: "t1", listId: "l1", title: "Dishes", personId: "p1", done: false },
      { id: "t2", listId: "l2", title: "Milk", done: false }
    ],
    settings: { view: "tasks", installDismissed: true }
  };
  var data = model.normalizeData(v1);
  eq(data.version, 2, "migrated version");
  eq(data.people[0].name, "Paul", "kept person");
  eq(data.people[0].color, "#5E7C94", "mapped old color");
  eq(data.events[0].summary, "Keep me", "kept event");
  eq(data.todos.length, 2, "kept todos");
  eq(data.lists[1].name, "Grocery", "kept grocery list");
  check(data.chores.length === 1, "chores list copied onto chores screen");
  eq(data.chores[0].title, "Dishes", "migrated chore title");
  eq(data.settings.section, "lists", "old tasks view becomes lists");
  eq(data.settings.installDismissed, true, "kept install dismiss");
  eq(data.settings.familyName, "Home Board", "default family name");
  check(data.people[0].stars === 0, "stars start at 0");
})();

(function weatherCodes() {
  eq(model.weatherLabel(0).icon, "sun", "clear icon");
  eq(model.weatherLabel(61).icon, "rain", "rain icon");
  eq(model.weatherLabel(71).icon, "snow", "snow icon");
})();

if (failures) {
  console.error(failures + " failed");
  process.exit(1);
}
console.log("model tests passed");
