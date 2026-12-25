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
  check(data.version === 3, "seed version 3");
  check(data.people.length === 4, "seed people");
  check(data.events.length >= 4, "seed events");
  check(data.lists.length >= 2, "seed lists");
  check(data.todos.length >= 4, "seed todos");
  check(data.chores.length >= 4, "seed chores");
  check(data.rewards.length >= 2, "seed rewards");
  check(data.recipes.length >= 2, "seed recipes");
  check(data.meals.length >= 7, "seed meals");
  check(data.lists[0].groups.length >= 1, "grocery groups");
  eq(data.settings.section, "home", "seed lands on home");
  check(data.chores.some(function (c) { return !c.personId; }), "seed has an up for grabs task");
  check(!!data.rewards[0].icon, "seed rewards have icons");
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
  eq(data.version, 3, "migrated version");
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

(function migrateBoardNav() {
  var v2 = {
    version: 2,
    people: [{ id: "p1", name: "Paul", color: "#5E7C94", stars: 4 }],
    calendars: [{ id: "c1", name: "This iPad", source: "local", enabled: true }],
    events: [],
    lists: [{ id: "l1", name: "Grocery" }],
    todos: [],
    chores: [{ id: "ch1", title: "Dishes", personId: "", stars: 1, days: [0, 1, 2, 3, 4, 5, 6], completions: {} }],
    rewards: [{ id: "r1", title: "Ice cream", stars: 10 }],
    settings: { section: "chores", view: "week" }
  };
  var data = model.normalizeData(v2);
  eq(data.settings.section, "tasks", "chores section becomes tasks");
  eq(data.chores[0].personId, "", "unassigned task stays unassigned");
  check(!!data.rewards[0].icon, "reward icon filled in");
  check(data.settings.homeWidgets.calendar === true, "home widgets default on");
  eq(data.settings.sleepReturn, "home", "sleep returns home");
})();

(function v2CalendarLandsHome() {
  var data = model.normalizeData({
    version: 2,
    people: [],
    calendars: [{ id: "c1", name: "This iPad", source: "local", enabled: true }],
    events: [],
    lists: [{ id: "l1", name: "Grocery" }],
    todos: [],
    settings: { section: "calendar" }
  });
  eq(data.settings.section, "home", "version 2 calendar save opens home once");
})();

(function taskHelpers() {
  var today = new Date(2026, 11, 25);
  var chore = { title: "Dishes", personId: "p1", days: [0, 1, 2, 3, 4, 5, 6], completions: {} };
  check(model.choreOnDate(chore, today), "daily task is on Friday");
  eq(model.choreRepeatLabel(chore), "Daily", "seven days is daily");
  eq(model.choreRepeatLabel({ days: [1] }), "Weekly", "one day is weekly");
  eq(model.choreLateDays(chore, today), 0, "never completed is not marked late");
  chore.completions["2026-12-23"] = true;
  eq(model.choreLateDays(chore, today), 1, "missed yesterday is one day late");
  eq(model.choresFor([chore, { personId: "", days: [5], completions: {} }], "", today).length, 1, "up for grabs filters unassigned");
  eq(model.daysUntil(today, new Date(2026, 11, 28)), 3, "days until later date");
  check(model.looksLikeCountdown("Mado birthday"), "birthday counts as countdown");
  check(model.SECTIONS.home && model.SECTIONS.sleep && model.SECTIONS.tasks, "new sections exist");
})();

if (failures) {
  console.error(failures + " failed");
  process.exit(1);
}
console.log("model tests passed");
