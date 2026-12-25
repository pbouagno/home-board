/* Shared Home Board mutations for the Node server and webhook routes. */
"use strict";

var Model = require("../js/model.js");

function trimText(value) {
  return String(value == null ? "" : value).replace(/^\s+|\s+$/g, "");
}

function truthy(value) {
  if (value === true || value === 1) return true;
  var text = trimText(value).toLowerCase();
  return text === "true" || text === "yes" || text === "1" || text === "checked" || text === "completed";
}

function clone(data) {
  return JSON.parse(JSON.stringify(data || {}));
}

function localCalendarId(data) {
  var i;
  data.calendars = data.calendars || [];
  for (i = 0; i < data.calendars.length; i++) {
    if (data.calendars[i].source === "local" && !data.calendars[i].isDemo) return data.calendars[i].id;
  }
  return Model.ensureLocal(data);
}

function listMatches(listName, key) {
  var name = trimText(listName).toLowerCase();
  var want = trimText(key).toLowerCase();
  if (!want) return false;
  if (name === want) return true;
  if (name.indexOf(want) !== -1 || want.indexOf(name) !== -1) return true;
  if (want.replace(/ list$/, "") === name.replace(/ list$/, "")) return true;
  return false;
}

function findNamedList(lists, key) {
  var i;
  lists = lists || [];
  if (!trimText(key)) return null;
  for (i = 0; i < lists.length; i++) {
    if (lists[i].id === key || listMatches(lists[i].name, key)) return lists[i];
  }
  return null;
}

function parseWhen(value) {
  var text = trimText(value);
  var date;
  var m;
  if (!text) return null;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) {
    return {
      y: +m[1], m: +m[2], d: +m[3], hh: 0, mm: 0, ss: 0,
      allDay: true, utc: false, tzid: null, ms: Date.UTC(+m[1], +m[2] - 1, +m[3])
    };
  }
  date = new Date(text);
  if (isNaN(date.getTime())) return null;
  return {
    y: date.getFullYear(),
    m: date.getMonth() + 1,
    d: date.getDate(),
    hh: date.getHours(),
    mm: date.getMinutes(),
    ss: date.getSeconds(),
    allDay: false,
    utc: /z$/i.test(text),
    tzid: null,
    ms: date.getTime()
  };
}

function sameStart(event, start) {
  if (!event || !event.start || !start) return false;
  return event.start.y === start.y && event.start.m === start.m && event.start.d === start.d &&
    (event.start.hh || 0) === (start.hh || 0) && (event.start.mm || 0) === (start.mm || 0);
}

function applyListItem(data, list, title, checked, notes) {
  var i, todo;
  title = trimText(title);
  if (!list || !title) return { action: "ignored", reason: "missing-item" };
  data.todos = data.todos || [];
  for (i = 0; i < data.todos.length; i++) {
    todo = data.todos[i];
    if (todo.listId === list.id && Model.sameTitle(todo.title, title)) {
      todo.done = !!checked;
      if (notes) todo.notes = notes;
      todo.isDemo = false;
      return { action: "updated", kind: "list", list: list.name, title: todo.title, checked: !!todo.done };
    }
  }
  data.todos.push({
    id: Model.uid("todo"),
    listId: list.id,
    title: title,
    notes: notes || "",
    done: !!checked,
    personId: "",
    due: "",
    repeat: "",
    groupId: "",
    isDemo: false
  });
  return { action: "added", kind: "list", list: list.name, title: title, checked: !!checked };
}

function applyTask(data, title, assignee, completed, notes, dueDate) {
  var i, chore, personId, today;
  title = trimText(title);
  if (!title) return { action: "ignored", reason: "missing-title" };
  personId = Model.findPersonId(data.people, assignee);
  data.chores = data.chores || [];
  today = Model.ymd(new Date());
  for (i = 0; i < data.chores.length; i++) {
    chore = data.chores[i];
    if (String(chore.personId || "") === String(personId || "") && Model.sameTitle(chore.title, title)) {
      chore.completions = chore.completions || {};
      if (completed) chore.completions[today] = true;
      else delete chore.completions[today];
      chore.isDemo = false;
      return { action: "updated", kind: "task", title: chore.title, assignee: personId || "Up for Grabs", completed: !!completed };
    }
  }
  chore = {
    id: Model.uid("chore"),
    title: title,
    personId: personId,
    stars: 1,
    days: [0, 1, 2, 3, 4, 5, 6],
    completions: {},
    notes: notes || "",
    due: trimText(dueDate),
    isDemo: false
  };
  if (completed) chore.completions[today] = true;
  data.chores.push(chore);
  return { action: "added", kind: "task", title: title, assignee: personId || "Up for Grabs", completed: !!completed };
}

function applyReminder(data, body) {
  var listName = trimText(body.list);
  var title = trimText(body.title || body.item);
  var list = findNamedList(data.lists, listName);
  if (list) return applyListItem(data, list, title, truthy(body.completed) || truthy(body.checked), trimText(body.notes));
  return applyTask(data, title, body.assignee, truthy(body.completed), trimText(body.notes), body.dueDate);
}

function applyListWebhook(data, body) {
  var list = findNamedList(data.lists, body.list) || Model.findList(data.lists, body.list);
  return applyListItem(data, list, body.item || body.title, truthy(body.checked) || truthy(body.completed), trimText(body.notes));
}

function applyCalendar(data, body) {
  var title = trimText(body.title);
  var start = parseWhen(body.start);
  var end = parseWhen(body.end);
  var allDay = truthy(body.allDay) || (start && start.allDay);
  var i, ev, durationMs, durationDays, personId, calId;
  if (!title || !start) return { action: "ignored", reason: "missing-event" };
  data.events = data.events || [];
  calId = localCalendarId(data);
  personId = Model.findPersonId(data.people, body.member);
  durationMs = 3600000;
  durationDays = 1;
  if (allDay) {
    durationMs = 0;
    if (end) durationDays = Math.max(1, Math.round((Date.UTC(end.y, end.m - 1, end.d) - Date.UTC(start.y, start.m - 1, start.d)) / 86400000) || 1);
  } else if (end && end.ms > start.ms) {
    durationMs = end.ms - start.ms;
  }
  for (i = 0; i < data.events.length; i++) {
    ev = data.events[i];
    if (Model.sameTitle(ev.summary, title) && sameStart(ev, start)) {
      ev.summary = title;
      ev.location = trimText(body.location) || ev.location || "";
      ev.allDay = !!allDay;
      ev.start = { y: start.y, m: start.m, d: start.d, hh: allDay ? 0 : start.hh, mm: allDay ? 0 : start.mm, ss: 0, allDay: !!allDay, utc: false, tzid: null };
      ev.durationMs = durationMs;
      ev.durationDays = durationDays;
      ev.calendarId = ev.calendarId || calId;
      ev.source = ev.source || "local";
      ev.isDemo = false;
      if (personId && (!ev.peopleIds || ev.peopleIds.indexOf(personId) === -1)) {
        ev.peopleIds = (ev.peopleIds || []).concat([personId]);
      }
      if (body.calendar) ev.description = ev.description || ("From " + trimText(body.calendar));
      return { action: "updated", kind: "calendar", title: title };
    }
  }
  data.events.push({
    id: Model.uid("event"),
    uid: Model.uid("event") + "@homeboard",
    summary: title,
    description: body.calendar ? "From " + trimText(body.calendar) : "",
    location: trimText(body.location),
    calendarId: calId,
    source: "local",
    isDemo: false,
    status: "CONFIRMED",
    allDay: !!allDay,
    utc: false,
    tzid: null,
    start: { y: start.y, m: start.m, d: start.d, hh: allDay ? 0 : start.hh, mm: allDay ? 0 : start.mm, ss: 0, allDay: !!allDay, utc: false, tzid: null },
    end: null,
    durationMs: durationMs,
    durationDays: durationDays,
    rrule: null,
    exdates: [],
    rdates: [],
    recurrenceId: null,
    overrides: [],
    partialRule: false,
    unresolvedTz: false,
    peopleIds: personId ? [personId] : [],
    explicitDuration: false
  });
  return { action: "added", kind: "calendar", title: title };
}

function normalizeBoard(data) {
  if (!data || !data.version) data = Model.seed();
  return Model.normalizeData(clone(data));
}

module.exports = {
  trimText: trimText,
  truthy: truthy,
  findNamedList: findNamedList,
  applyReminder: applyReminder,
  applyListWebhook: applyListWebhook,
  applyCalendar: applyCalendar,
  normalizeBoard: normalizeBoard
};
