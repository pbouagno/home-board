/* Home Board. Plain script, no build, syntax that older iPad Safari can run.
   No optional chaining, nullish coalescing, or replaceAll. */
(function () {
  "use strict";

  var Model = window.HomeBoardModel;
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var DAY_LETTER = ["S", "M", "T", "W", "T", "F", "S"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var PALETTE = Model.PALETTE;
  var HOUR = 56;
  var SECTIONS = [
    ["home", "Home"],
    ["calendar", "Calendar"],
    ["lists", "Lists"],
    ["tasks", "Tasks"],
    ["rewards", "Rewards"],
    ["settings", "Settings"]
  ];
  var MEAL_LABEL = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Dessert/Snack" };

  var root = document.getElementById("app");
  var saveTimer = null;
  var flashToken = 0;
  var weatherTimer = null;
  var idleTimer = null;
  var idleIndex = 0;
  var state = {
    data: null,
    now: new Date(),
    anchor: "",
    sheet: null,
    addCal: { name: "", personId: "", url: "" },
    settingsDraft: null,
    newPersonName: "",
    newPersonColor: PALETTE[0],
    listDrafts: {},
    flash: "",
    editUrlId: "",
    paintKey: "",
    wakeLock: null,
    wakeMessage: "",
    online: true,
    focusSheet: false,
    revealId: "",
    weather: null,
    photoUrls: {},
    idleOn: false,
    lastActive: Date.now(),
    googleToken: "",
    googleTokenExp: 0,
    googleStatus: "",
    syncStatus: null,
    fabOpen: false,
    filterOpen: false,
    listMenuId: "",
    taskPage: 0,
    timer: { total: 300, left: 300, running: false, endsAt: 0 },
    claimId: ""
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pad(n) {
    n = String(n);
    return n.length < 2 ? "0" + n : n;
  }

  function uid(prefix) { return Model.uid(prefix); }
  function ymd(d) { return Model.ymd(d); }

  function parseYMD(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    return { y: +m[1], m: +m[2], d: +m[3] };
  }

  function parseDate(s) {
    var p = parseYMD(s);
    if (!p) return null;
    return new Date(p.y, p.m - 1, p.d);
  }

  function addDays(d, n) { return Model.addDays(d, n); }

  function addMonths(d, n) {
    var day = d.getDate();
    var next = new Date(d.getFullYear(), d.getMonth() + n, 1);
    var dim = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(day, dim));
    return next;
  }

  function startOfWeek(d, weekStart) { return Model.startOfWeek(d, weekStart); }

  function daysBetween(a, b) {
    var ua = Date.UTC(a.y, a.m - 1, a.d);
    var ub = Date.UTC(b.y, b.m - 1, b.d);
    return Math.round((ub - ua) / 86400000);
  }

  function prefs() { return state.data.settings; }
  function section() { return prefs().section || "home"; }

  function anchorDate() {
    return parseDate(state.anchor) || new Date();
  }

  function setAnchor(d) { state.anchor = ymd(d); }

  function formatTime(d) {
    var h = d.getHours();
    var ap = h >= 12 ? "PM" : "AM";
    h = h % 12;
    if (h === 0) h = 12;
    return h + ":" + pad(d.getMinutes()) + " " + ap;
  }

  function formatClock(d) {
    var h = d.getHours();
    var ap = h >= 12 ? "PM" : "AM";
    h = h % 12;
    if (h === 0) h = 12;
    var core = pad(h) + ":" + pad(d.getMinutes());
    if (prefs() && prefs().showSeconds) core += ":" + pad(d.getSeconds());
    return { core: core, ap: ap };
  }

  function hourName(h) {
    var ap = h >= 12 ? "PM" : "AM";
    var hr = h % 12;
    if (hr === 0) hr = 12;
    return hr + " " + ap;
  }

  function shortDate(value) {
    var p = parseYMD(value);
    var dt, today, diff;
    if (!p) return "";
    dt = new Date(p.y, p.m - 1, p.d);
    today = new Date(state.now.getFullYear(), state.now.getMonth(), state.now.getDate());
    diff = Math.round((dt.getTime() - today.getTime()) / 86400000);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    if (diff === -1) return "Yesterday";
    return MONTHS[p.m - 1].slice(0, 3) + " " + p.d;
  }

  function formatWall(wall) {
    var date, time, p, hm, fake;
    if (!wall) return "";
    date = wall.slice(0, 10);
    time = wall.length > 10 ? wall.slice(11) : "";
    p = parseYMD(date);
    if (!p) return wall;
    if (!time) return DAYS[new Date(p.y, p.m - 1, p.d).getDay()] + " " + p.d + " " + MONTHS[p.m - 1] + " · All day";
    hm = time.split(":");
    fake = new Date(p.y, p.m - 1, p.d, +hm[0], +hm[1] || 0);
    return DAYS[fake.getDay()] + " " + p.d + " " + MONTHS[p.m - 1] + " · " + formatTime(fake);
  }

  function rangeText() {
    var view = prefs().view;
    var d = anchorDate();
    var start, end;
    if (view === "day") return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()];
    if (view === "month") return MONTHS[d.getMonth()] + " " + d.getFullYear();
    if (view === "week" || view === "agenda") {
      start = view === "week" ? startOfWeek(d, prefs().weekStart) : d;
      end = addDays(start, view === "week" ? 6 : 20);
      if (start.getMonth() === end.getMonth()) return start.getDate() + "–" + end.getDate() + " " + MONTHS[start.getMonth()];
      return start.getDate() + " " + MONTHS[start.getMonth()].slice(0, 3) + " – " + end.getDate() + " " + MONTHS[end.getMonth()].slice(0, 3);
    }
    return "";
  }

  function personById(id) {
    var i, people = state.data.people;
    for (i = 0; i < people.length; i++) if (people[i].id === id) return people[i];
    return null;
  }

  function calendarById(id) {
    var i, list = state.data.calendars;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function eventById(id) {
    var i, list = state.data.events;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function listById(id) {
    var i, list = state.data.lists;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function todoById(id) {
    var i, list = state.data.todos;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function choreById(id) {
    var i, list = state.data.chores;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function rewardById(id) {
    var i, list = state.data.rewards;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function recipeById(id) {
    var i, list = state.data.recipes;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function mealById(id) {
    var i, list = state.data.meals;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function photoById(id) {
    var i, list = state.data.photos;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function redemptionById(id) {
    var i, list = state.data.redemptions;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function safeColor(c) { return Model.safeColor(c); }

  function peopleOf(ev) {
    var cal, extra;
    if (!ev) return [];
    if (ev.source === "local") return ev.peopleIds || [];
    extra = ev.calendarId + "|" + ev.uid;
    if (Object.prototype.hasOwnProperty.call(state.data.overlays, extra)) return state.data.overlays[extra] || [];
    cal = calendarById(ev.calendarId);
    if (cal && cal.personId) return [cal.personId];
    return [];
  }

  function personNames(ids) {
    var names = [];
    (ids || []).forEach(function (id) {
      var p = personById(id);
      if (p) names.push(p.name);
    });
    return names.join(", ");
  }

  function matchesPerson(ids) {
    var filter = prefs().personFilter || "all";
    if (filter === "all") return true;
    return (ids || []).indexOf(filter) !== -1;
  }

  function defaultCalendarId() {
    var i, cal;
    for (i = 0; i < state.data.calendars.length; i++) {
      cal = state.data.calendars[i];
      if (cal.source === "local" && !cal.isDemo) return cal.id;
    }
    return Model.ensureLocal(state.data);
  }

  function makeCalendar(name, source, isDemo) { return Model.makeCalendar(name, source, isDemo); }
  function makeList(name, isDemo) { return Model.makeList(name, isDemo); }
  function makePerson(name, color, isDemo) { return Model.makePerson(name, color, isDemo); }

  function hasDemo() { return Model.hasDemo(state.data); }

  function rangeBetween(start, end) {
    return { startDate: ymd(start), endDate: ymd(end), startUtc: start.getTime(), endUtc: end.getTime() };
  }

  function viewSpan() {
    var d = anchorDate();
    var view = prefs().view;
    var start, end;
    if (view === "day") return rangeBetween(d, addDays(d, 1));
    if (view === "week") {
      start = startOfWeek(d, prefs().weekStart);
      return rangeBetween(start, addDays(start, 7));
    }
    if (view === "month") {
      start = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1), prefs().weekStart);
      return rangeBetween(start, addDays(start, 42));
    }
    return rangeBetween(d, addDays(d, 21));
  }

  function collect(range) {
    var out = [];
    state.data.events.forEach(function (ev) {
      var cal = calendarById(ev.calendarId);
      var list = [];
      if (!cal || cal.enabled === false) return;
      try {
        list = window.HomeBoardICS.occurrences(ev, state.data.zones || {}, range);
      } catch (err) {
        list = [];
      }
      list.forEach(function (inst) {
        inst.eventId = ev.id;
        inst.calendarId = ev.calendarId;
        inst.peopleIds = peopleOf(ev);
        inst.source = ev.source;
        inst.isDemo = !!ev.isDemo;
        inst.rrule = ev.rrule || inst.rrule || null;
        if (!matchesPerson(inst.peopleIds)) return;
        out.push(inst);
      });
    });
    out.sort(function (a, b) {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      if (a.allDay && b.allDay) return a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0;
      return (a.startUtc || 0) - (b.startUtc || 0);
    });
    return out;
  }

  function barsHtml(ids) {
    var html = '<span class="bars">';
    if (!ids || !ids.length) html += '<i style="background:rgba(240,240,250,.35)"></i>';
    else ids.forEach(function (id) {
      var p = personById(id);
      html += '<i style="background:' + safeColor(p ? p.color : "") + '"></i>';
    });
    return html + "</span>";
  }

  function onDay(instances, day, allDay) {
    var start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    var end = addDays(day, 1).getTime();
    var ds = ymd(day);
    var next = ymd(addDays(day, 1));
    return instances.filter(function (inst) {
      if (allDay) return inst.allDay && inst.startDate < next && inst.endDate > ds;
      if (inst.allDay) return false;
      var stop = inst.endUtc > inst.startUtc ? inst.endUtc : inst.startUtc + 1800000;
      return inst.startUtc < end && stop > start;
    });
  }

  function layoutLanes(events) {
    var items = events.slice().sort(function (a, b) { return a.startUtc - b.startUtc; });
    var placed = [];
    var cluster = [];
    var clusterEnd = -1;
    function flush() {
      var lanes = [];
      var local = [];
      cluster.forEach(function (ev) {
        var end = ev.endUtc > ev.startUtc ? ev.endUtc : ev.startUtc + 1800000;
        var lane = 0;
        for (; lane < lanes.length; lane++) if (lanes[lane] <= ev.startUtc) break;
        lanes[lane] = end;
        local.push({ ev: ev, lane: lane });
      });
      local.forEach(function (item) {
        item.lanes = Math.max(1, lanes.length);
        placed.push(item);
      });
    }
    items.forEach(function (ev) {
      var end = ev.endUtc > ev.startUtc ? ev.endUtc : ev.startUtc + 1800000;
      if (!cluster.length || ev.startUtc < clusterEnd) {
        cluster.push(ev);
        if (end > clusterEnd) clusterEnd = end;
      } else {
        flush();
        cluster = [ev];
        clusterEnd = end;
      }
    });
    if (cluster.length) flush();
    return placed;
  }

  function eventStyle(inst, day, lane, lanes) {
    var dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    var dayEnd = addDays(day, 1).getTime();
    var start = Math.max(inst.startUtc, dayStart);
    var end = inst.endUtc > inst.startUtc ? inst.endUtc : inst.startUtc + 1800000;
    end = Math.min(end, dayEnd);
    var sh = start <= dayStart ? 0 : (new Date(start).getHours() + new Date(start).getMinutes() / 60);
    var eh = end >= dayEnd ? 24 : (new Date(Math.max(end - 1, start)).getHours() + new Date(Math.max(end - 1, start)).getMinutes() / 60);
    if (end >= dayEnd) eh = 24;
    if (eh < sh + 0.45) eh = Math.min(24, sh + 0.5);
    var height = Math.max(26, (eh - sh) * HOUR);
    return {
      top: (sh * HOUR) + "px",
      height: height + "px",
      left: "calc(" + (lane * 100 / lanes) + "% + 2px)",
      width: "calc(" + (100 / lanes) + "% - 4px)",
      tall: height >= 48
    };
  }

  function nextPill(instances) {
    var now = state.now.getTime();
    var i, inst, current = null, upcoming = null;
    for (i = 0; i < instances.length; i++) {
      inst = instances[i];
      if (inst.allDay) continue;
      if (inst.startUtc <= now && inst.endUtc > now) {
        if (!current || inst.startUtc < current.startUtc) current = inst;
      } else if (inst.startUtc > now && (!upcoming || inst.startUtc < upcoming.startUtc)) upcoming = inst;
    }
    if (current) return "Now · " + current.summary;
    if (upcoming) return "Next · " + upcoming.summary + " · " + formatTime(new Date(upcoming.startUtc));
    for (i = 0; i < instances.length; i++) if (instances[i].allDay) return "Today · " + instances[i].summary;
    return "Nothing else today";
  }

  function isWeekdays(rule) {
    var days = {};
    if (!rule || rule.freq !== "WEEKLY" || !rule.byday || rule.byday.length !== 5) return false;
    rule.byday.forEach(function (b) { days[b.day] = true; });
    return !!(days[1] && days[2] && days[3] && days[4] && days[5]);
  }

  function ruleLabel(rule) {
    if (!rule) return "Does not repeat";
    if (rule.partial) return "Repeats, with a part this app simplifies";
    if (rule.freq === "DAILY" && (!rule.interval || rule.interval === 1)) return "Every day";
    if (isWeekdays(rule)) return "Every weekday";
    if (rule.freq === "WEEKLY") {
      if (rule.byday && rule.byday.length) {
        return "Every week on " + rule.byday.map(function (b) { return DAY_SHORT[b.day] || ""; }).join(", ");
      }
      return "Every week";
    }
    if (rule.freq === "MONTHLY") return "Every month";
    if (rule.freq === "YEARLY") return "Every year";
    return "Repeats";
  }

  function repeatKind(rule) {
    if (!rule) return "none";
    if (rule.freq === "DAILY") return "daily";
    if (isWeekdays(rule)) return "weekdays";
    if (rule.freq === "WEEKLY") return "weekly";
    if (rule.freq === "MONTHLY") return "monthly";
    if (rule.freq === "YEARLY") return "yearly";
    return "none";
  }

  function selectHtml(id, name, value, options, cls, attrs) {
    var html = "<select" + (id ? ' id="' + id + '"' : "") + ' name="' + esc(name) + '"' + (cls ? ' class="' + cls + '"' : "") + (attrs ? " " + attrs : "") + ">";
    options.forEach(function (opt) {
      html += '<option value="' + esc(opt.value) + '"' + (String(opt.value) === String(value) ? " selected" : "") + ">" + esc(opt.label) + "</option>";
    });
    return html + "</select>";
  }

  function personOptions(emptyLabel) {
    var opts = [{ value: "", label: emptyLabel || "Anyone" }];
    state.data.people.forEach(function (p) { opts.push({ value: p.id, label: p.name }); });
    return opts;
  }

  function standalone() {
    try {
      if (window.navigator.standalone) return true;
      return !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    } catch (err) {
      return false;
    }
  }

  function weatherIcon(kind) {
    var common = ' viewBox="0 0 24 24" fill="none" stroke="#3C342C" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    if (kind === "sun") return "<svg" + common + '><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>';
    if (kind === "partly") return "<svg" + common + '><circle cx="8" cy="9" r="3"></circle><path d="M8 3v1.5M3.5 9H5M4.8 5.2l1 1"></path><path d="M8 18h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.5 1.5A3 3 0 0 0 8 18z"></path></svg>';
    if (kind === "rain") return "<svg" + common + '><path d="M7 16h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.6A3 3 0 0 0 7 16z"></path><path d="M8 19v2M12 19v2M16 19v2"></path></svg>';
    if (kind === "snow") return "<svg" + common + '><path d="M7 15h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.6A3 3 0 0 0 7 15z"></path><path d="M8 19h.01M12 20h.01M16 19h.01"></path></svg>';
    if (kind === "storm") return "<svg" + common + '><path d="M7 14h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.6A3 3 0 0 0 7 14z"></path><path d="M13 14l-3 5h3l-2 4"></path></svg>';
    if (kind === "fog") return "<svg" + common + '><path d="M4 10h16M6 14h12M5 18h14"></path></svg>';
    return "<svg" + common + '><path d="M7 17h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.6A3 3 0 0 0 7 17z"></path></svg>';
  }

  function navIcon(name) {
    var common = ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    if (name === "home") return "<svg" + common + '><path d="M4 11.5L12 4l8 7.5"></path><path d="M6 10.5V20h12v-9.5"></path></svg>';
    if (name === "calendar") return "<svg" + common + '><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M3 10h18M8 3v4M16 3v4"></path></svg>';
    if (name === "tasks" || name === "chores") return "<svg" + common + '><path d="M9 6h11M9 12h11M9 18h11"></path><path d="M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17"></path></svg>';
    if (name === "rewards") return "<svg" + common + '><path d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.9 7.2 18l.9-5.4L4.2 8.7l5.4-.8z"></path></svg>';
    if (name === "meals") return "<svg" + common + '><path d="M4 11h16v2a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-2z"></path><path d="M8 11V6M12 11V4M16 11V7"></path></svg>';
    if (name === "lists") return "<svg" + common + '><path d="M8 6h13M8 12h13M8 18h13"></path><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"></path></svg>';
    if (name === "recipes") return "<svg" + common + '><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3V4z"></path><path d="M8 8h8M8 12h8"></path></svg>';
    if (name === "photos") return "<svg" + common + '><rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="9" cy="10" r="1.6"></circle><path d="M21 16l-5-5-8 8"></path></svg>';
    if (name === "sleep") return "<svg" + common + '><path d="M15 4.5A7.5 7.5 0 1 0 19.5 15 6 6 0 0 1 15 4.5z"></path></svg>';
    return "<svg" + common + '><circle cx="12" cy="12" r="3"></circle><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>';
  }

  function personInitial(person) {
    var name = person && person.name ? String(person.name) : "";
    return name ? name.charAt(0).toUpperCase() : "";
  }

  function eventColor(ids) {
    var p = ids && ids.length ? personById(ids[0]) : null;
    return safeColor(p ? p.color : "#5E7C94");
  }

  function headerDateLabel() {
    return DAY_SHORT[state.now.getDay()] + ", " + MONTHS[state.now.getMonth()].slice(0, 3) + " " + state.now.getDate();
  }

  function formatTimer(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    return pad(Math.floor(sec / 60)) + ":" + pad(sec % 60);
  }

  function widgets() {
    return prefs().homeWidgets || { calendar: true, tasks: true, lists: true };
  }

  function findCountdown() {
    var start = new Date(state.now.getFullYear(), state.now.getMonth(), state.now.getDate());
    var items = collect(rangeBetween(start, addDays(start, 400)));
    var i, inst, day, best = null, bestDays = 9999, days;
    for (i = 0; i < items.length; i++) {
      inst = items[i];
      if (!Model.looksLikeCountdown(inst.summary) && !(inst.rrule && inst.rrule.freq === "YEARLY")) continue;
      day = inst.allDay ? parseDate(inst.startDate) : new Date(inst.startUtc);
      if (!day) continue;
      days = Model.daysUntil(start, day);
      if (days < 0) continue;
      if (days < bestDays) {
        bestDays = days;
        best = { summary: inst.summary, days: days };
      }
    }
    return best;
  }

  function weekDaysFrom(d) {
    var start = startOfWeek(d, prefs().weekStart);
    var days = [];
    var i;
    for (i = 0; i < 7; i++) days.push(addDays(start, i));
    return days;
  }

  function dayEvents(day) {
    var instances = collect(rangeBetween(day, addDays(day, 1)));
    return onDay(instances, day, true).concat(onDay(instances, day, false));
  }

  function listOpenCount(list) {
    return state.data.todos.filter(function (t) { return t.listId === list.id && !t.done; }).length;
  }

  function namedList(kind) {
    var i, name, want = String(kind || "").toLowerCase();
    for (i = 0; i < state.data.lists.length; i++) {
      name = String(state.data.lists[i].name || "").toLowerCase();
      if (name.indexOf(want) !== -1) return state.data.lists[i];
    }
    return state.data.lists[0] || null;
  }

  function renderNotes() {
    var html = "";
    var problems = state.data.calendars.filter(function (c) { return c.lastError; }).length;
    if (!state.online) {
      html += '<div class="note"><p><span class="label">Offline</span>Showing the board saved on this iPad. Feeds and weather will not update until the network is back.</p></div>';
    }
    if (hasDemo() && !prefs().sampleDismissed) {
      html += '<div class="note"><p><span class="label">Sample family</span>Example people, events, and lists, stored only on this iPad. Clear them before you use the board for real.</p><button type="button" class="btn" data-action="dismiss-sample">Dismiss</button><button type="button" class="btn" data-action="confirm-clear-demo">Clear sample</button></div>';
    }
    if (!prefs().installDismissed && !standalone()) {
      html += '<div class="note"><p><span class="label">Keep it on this iPad</span>In Safari, tap Share, then Add to Home Screen, and open that icon. Safari may delete data for sites that were not installed.</p><button type="button" class="btn" data-action="dismiss-install">Dismiss</button></div>';
    }
    if (problems) {
      html += '<div class="note"><p><span class="label">Calendar needs attention</span>' + problems + (problems === 1 ? " feed" : " feeds") + ' did not refresh. Nothing was invented to fill the gap.</p><button type="button" class="btn" data-action="open-calendars">Review</button></div>';
    }
    return html;
  }

  function renderHeader() {
    var clock = formatClock(state.now);
    var weather = state.weather || prefs().weatherCache;
    var name = section();
    var useFamily = name === "home" || name === "calendar";
    var html = '<header class="topbar"><div class="brand">';
    html += "<h1>" + esc(useFamily ? (prefs().familyName || "Home Board") : headerDateLabel()) + "</h1>";
    html += '<span class="when" id="clock-time">' + esc(clock.core.replace(/^0/, "") + " " + clock.ap) + "</span>";
    if (weather && weather.temp != null) {
      html += '<div class="weather" title="' + esc(weather.label || "") + '">' + weatherIcon(weather.icon) + "<span>" + esc(String(Math.round(weather.temp))) + "°</span></div>";
    }
    html += '</div><div class="header-actions">';
    html += '<button type="button" class="btn" data-action="open-timer">Timer</button>';
    if (name === "home") html += '<button type="button" class="btn" data-action="open-customize">Customize</button>';
    if (name === "calendar") {
      html += '<div class="view-switch">';
      [["day", "Day"], ["week", "Week"], ["month", "Month"]].forEach(function (item) {
        html += '<button type="button" class="btn' + (prefs().view === item[0] ? " on" : "") + '" data-action="set-view" data-view="' + item[0] + '">' + item[1] + "</button>";
      });
      html += "</div>";
    }
    if (name === "tasks") {
      html += '<div class="view-switch">';
      html += '<button type="button" class="btn' + (prefs().taskView !== "week" ? " on" : "") + '" data-action="set-task-view" data-view="day">Day</button>';
      html += '<button type="button" class="btn' + (prefs().taskView === "week" ? " on" : "") + '" data-action="set-task-view" data-view="week">Week</button>';
      html += "</div>";
    }
    if (name === "calendar" || name === "lists" || name === "tasks" || name === "rewards") {
      html += '<button type="button" class="btn' + (state.filterOpen ? " on" : "") + '" data-action="toggle-filter">Filter</button>';
    }
    if (name === "calendar" || name === "tasks") {
      html += '<div class="stepper"><button type="button" class="btn" data-action="prev" aria-label="Previous">&lt;</button>';
      html += '<button type="button" class="btn" data-action="jump-today">Today</button>';
      html += '<button type="button" class="btn" data-action="next" aria-label="Next">&gt;</button></div>';
    }
    html += "</div></header>";
    if (name === "calendar") {
      var count = findCountdown();
      if (count) {
        html += '<div class="countdown-pill">' + esc(count.summary) + " · " + (count.days === 0 ? "today" : count.days + (count.days === 1 ? " day" : " days")) + "</div>";
      }
    }
    if (state.filterOpen && (name === "calendar" || name === "lists" || name === "tasks" || name === "rewards")) {
      html += '<div class="compact-row">';
      html += chip("all", "All", prefs().personFilter === "all", "");
      state.data.people.forEach(function (p) {
        html += chip(p.id, p.name, prefs().personFilter === p.id, p.color);
      });
      html += "</div>";
    }
    html += '<div class="flash" aria-live="polite">' + esc(state.flash) + "</div>";
    return html;
  }

  function chip(id, label, on, color) {
    return '<button type="button" class="chip' + (on ? " on" : "") + '" data-action="filter" data-person="' + esc(id) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
      (color ? '<i class="swatch" style="background:' + safeColor(color) + '"></i>' : "") + esc(label) + "</button>";
  }

  function renderCalendarBar() {
    return "";
  }

  function eventPillHtml(inst, compact) {
    var who = inst.peopleIds && inst.peopleIds.length ? personById(inst.peopleIds[0]) : null;
    var when = inst.allDay ? "All day" : formatTime(new Date(inst.startUtc));
    var cls = compact ? "event-pill" : "event-bar";
    return '<button type="button" class="' + cls + '" style="background:' + eventColor(inst.peopleIds) + '" data-action="open-event" data-id="' + esc(inst.eventId) + '" data-wall="' + esc(inst.wall || "") + '">' +
      '<span><span class="t">' + esc(inst.summary) + '</span><span class="m">' + esc(when) + "</span></span>" +
      (who ? '<span class="who">' + esc(personInitial(who)) + "</span>" : "") + "</button>";
  }

  function renderMiniMonth(selected) {
    var d = selected || anchorDate();
    var start = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1), prefs().weekStart);
    var html = '<div class="mini-month"><h2>' + esc(MONTHS[d.getMonth()] + " " + d.getFullYear()) + '</h2><div class="mini-grid">';
    var i, day;
    for (i = 0; i < 7; i++) html += '<div class="hd">' + DAY_SHORT[(prefs().weekStart + i) % 7] + "</div>";
    for (i = 0; i < 42; i++) {
      day = addDays(start, i);
      html += '<button type="button" class="mini-day' + (day.getMonth() === d.getMonth() ? "" : " is-out") +
        (ymd(day) === ymd(state.now) ? " is-today" : "") +
        (ymd(day) === ymd(d) ? " is-selected" : "") +
        '" data-action="pick-day" data-date="' + ymd(day) + '">' + day.getDate() + "</button>";
    }
    return html + "</div></div>";
  }

  function renderDayView() {
    var day = anchorDate();
    var items = dayEvents(day);
    var title = ymd(day) === ymd(state.now) ? "Today" : DAYS[day.getDay()] + " " + day.getDate() + " " + MONTHS[day.getMonth()];
    var html = '<div class="day-layout">' + renderMiniMonth(day) + '<div class="day-agenda" data-scroll><h2>' + esc(title) + "</h2>";
    if (!items.length) html += '<p class="today-empty">Nothing scheduled.</p>';
    items.forEach(function (inst) { html += eventPillHtml(inst, false); });
    html += "</div></div>";
    return html;
  }

  function renderHomeCalendar() {
    var days = weekDaysFrom(anchorDate());
    var nextStart = addDays(days[0], 7);
    var html = '<section class="home-card home-cal"><div class="home-card-head"><h2>CALENDAR</h2>';
    html += '<button type="button" class="btn" data-action="set-section" data-section="calendar">Week</button>';
    html += '<div class="stepper"><button type="button" class="btn" data-action="prev">&lt;</button><button type="button" class="btn" data-action="jump-today">Today</button><button type="button" class="btn" data-action="next">&gt;</button></div></div>';
    html += '<div class="week-board">';
    days.forEach(function (day, idx) {
      if (idx === 7) return;
      var items = dayEvents(day);
      var today = ymd(day) === ymd(state.now);
      html += '<div class="week-cell' + (today ? " is-today" : "") + '"><h3>' + DAY_SHORT[day.getDay()] + " ";
      html += today ? '<span class="today-num">' + day.getDate() + "</span>" : day.getDate();
      html += '</h3><div class="count">' + items.length + (items.length === 1 ? " event" : " events") + "</div>";
      items.slice(0, 4).forEach(function (inst) { html += eventPillHtml(inst, true); });
      html += "</div>";
    });
    html += '<div class="week-cell next-week"><h3>Next Week</h3><div class="count">' + MONTHS[nextStart.getMonth()].slice(0, 3) + " " + nextStart.getDate() + " – " + addDays(nextStart, 6).getDate() + "</div>";
    html += '<button type="button" class="btn" data-action="next">Open next week</button></div>';
    html += "</div></section>";
    return html;
  }

  function taskMeta(chore, day) {
    var late = Model.choreLateDays(chore, day || state.now);
    if (late > 0 && !Model.choreDoneOn(chore, ymd(day || state.now))) {
      return { text: late + (late === 1 ? " day late" : " days late"), late: true };
    }
    return { text: Model.choreRepeatLabel(chore), late: false };
  }

  function taskCardHtml(chore, day) {
    var key = ymd(day || state.now);
    var done = Model.choreDoneOn(chore, key);
    var meta = taskMeta(chore, day || state.now);
    var html = '<article class="task-card' + (done ? " is-done" : "") + '">';
    html += '<button type="button" class="todo-main" data-action="edit-chore" data-id="' + esc(chore.id) + '"><span class="t">' + esc(chore.title) + '</span><span class="m' + (meta.late ? " is-late" : "") + '">' + esc(meta.text) + "</span></button>";
    if (!chore.personId) html += '<button type="button" class="btn" data-action="claim-chore" data-id="' + esc(chore.id) + '">Claim</button>';
    html += '<button type="button" class="round-check' + (done ? " is-on" : "") + '" data-action="toggle-chore" data-id="' + esc(chore.id) + '" aria-label="' + esc((done ? "Undo " : "Check ") + chore.title) + '"></button></article>';
    return html;
  }

  function tasksOnDay(personId, day) {
    return Model.choresFor(state.data.chores, personId, day).filter(function (chore) {
      if (prefs().personFilter !== "all" && personId && prefs().personFilter !== personId) return false;
      return true;
    });
  }

  function progressLabel(list, day) {
    var key = ymd(day);
    var done = 0;
    list.forEach(function (chore) { if (Model.choreDoneOn(chore, key)) done += 1; });
    return done + "/" + list.length;
  }

  function renderHomeTasks() {
    var day = state.now;
    var cols = [{ id: "", name: "Up for Grabs", color: "#5E7C94" }].concat(state.data.people);
    var pageSize = 2;
    var start = Math.max(0, Math.min(state.taskPage, Math.max(0, cols.length - pageSize)));
    var shown = cols.slice(start, start + pageSize);
    var html = '<section class="home-card"><div class="home-card-head"><h2>TODAY\'S TASKS</h2>';
    html += '<button type="button" class="btn" data-action="task-page" data-dir="-1">&lt;</button>';
    html += '<button type="button" class="btn" data-action="task-page" data-dir="1">&gt;</button></div><div class="task-mini">';
    shown.forEach(function (person) {
      var list = tasksOnDay(person.id, day);
      html += '<div class="task-mini-col"><div class="col-head-row"><span class="avatar" style="background:' + safeColor(person.color) + '">' + esc(person.id ? personInitial(person) : "★") + "</span><div><strong>" + esc(person.name) + '</strong><div class="meta">✓ ' + progressLabel(list, day) + "</div></div></div>";
      if (!list.length) html += '<div class="grabs-empty"><div class="face">☺</div><p>Nothing to do today.</p></div>';
      list.forEach(function (chore) { html += taskCardHtml(chore, day); });
      html += "</div>";
    });
    html += "</div></section>";
    return html;
  }

  function homeListHtml(list) {
    if (!list) return "";
    var items = state.data.todos.filter(function (t) { return t.listId === list.id; }).sort(function (a, b) {
      return todoRank(a) < todoRank(b) ? -1 : 1;
    });
    var html = '<div class="home-list"><div class="list-head"><strong>' + esc(list.name) + '</strong><span class="count-badge">' + listOpenCount(list) + "</span></div>";
    html += '<form class="list-add" data-action="add-list-item" data-id="' + esc(list.id) + '"><input name="title" type="text" maxlength="140" placeholder="Add item" aria-label="Add item to ' + esc(list.name) + '" value="' + esc(state.listDrafts[list.id] || "") + '"></form>';
    items.slice(0, 6).forEach(function (todo) { html += listItemHtml(todo, true, true); });
    return html + "</div>";
  }

  function renderHomeLists() {
    var grocery = namedList("grocery");
    var todo = namedList("to-do") || namedList("todo") || state.data.lists[1] || grocery;
    var html = '<section class="home-card"><div class="home-card-head"><h2>LISTS</h2></div><div class="home-lists">';
    html += homeListHtml(grocery);
    if (todo && grocery && todo.id !== grocery.id) html += homeListHtml(todo);
    html += "</div></section>";
    return html;
  }

  function renderHome() {
    var w = widgets();
    var html = '<div class="home-dash">';
    if (w.calendar !== false) html += renderHomeCalendar();
    if (w.tasks !== false) html += renderHomeTasks();
    if (w.lists !== false) html += renderHomeLists();
    if (w.calendar === false && w.tasks === false && w.lists === false) {
      html += '<div class="empty"><h2>Home is empty</h2><p>Turn a widget back on with Customize.</p></div>';
    }
    html += "</div>";
    return html;
  }

  function renderToday() {
    var start = new Date(state.now.getFullYear(), state.now.getMonth(), state.now.getDate());
    var items = collect(rangeBetween(start, addDays(start, 1))).slice(0, 8);
    var todos = openTodos().filter(function (t) {
      return t.due && t.due <= ymd(state.now) && matchesPerson(t.personId ? [t.personId] : []);
    }).slice(0, 6);
    var html = '<h2>Today</h2><div class="today-scroller">';
    if (!items.length) html += '<p class="today-empty">Nothing scheduled today.</p>';
    items.forEach(function (inst) {
      var when = inst.allDay ? "All day" : formatTime(new Date(inst.startUtc));
      var who = personNames(inst.peopleIds);
      html += '<button type="button" class="today-card" data-action="open-event" data-id="' + esc(inst.eventId) + '" data-wall="' + esc(inst.wall) + '">' +
        barsHtml(inst.peopleIds) + '<span class="t">' + esc(inst.summary) + '</span><span class="m">' + esc(when + (who ? " · " + who : "")) + "</span></button>";
    });
    html += '</div><h2>Due</h2><div class="today-scroller">';
    if (!todos.length) html += '<p class="today-empty">Nothing due today.</p>';
    todos.forEach(function (todo) {
      html += '<button type="button" class="today-card" data-action="edit-todo" data-id="' + esc(todo.id) + '"><span class="t">' + esc(todo.title) + '</span><span class="m">' + esc(todoMeta(todo)) + "</span></button>";
    });
    html += "</div>";
    return html;
  }

  function renderWeekLike(days) {
    var range = rangeBetween(days[0], addDays(days[days.length - 1], 1));
    var instances = collect(range);
    var html = '<div class="dow-row"><div class="gutter"></div>';
    days.forEach(function (day) {
      var today = ymd(day) === ymd(state.now);
      html += '<div class="dow' + (today ? " is-today" : "") + '"><span class="dow-name">' + DAY_SHORT[day.getDay()] + '</span><span class="dow-num">' + day.getDate() + "</span></div>";
    });
    html += "</div>";
    var anyAll = false;
    days.forEach(function (day) { if (onDay(instances, day, true).length) anyAll = true; });
    if (anyAll) {
      html += '<div class="allday-row"><div class="gutter"><span class="allday-label">All day</span></div>';
      days.forEach(function (day) {
        html += '<div class="allday-cell">';
        onDay(instances, day, true).forEach(function (inst) {
          html += '<button type="button" class="allday-btn" data-action="open-event" data-id="' + esc(inst.eventId) + '" data-wall="' + esc(inst.wall) + '">' +
            barsHtml(inst.peopleIds) + '<span class="t">' + esc(inst.summary) + "</span></button>";
        });
        html += "</div>";
      });
      html += "</div>";
    }
    html += '<div class="week-scroll" data-scroll><div class="week-body"><div class="gutter">';
    var h;
    for (h = 0; h < 24; h++) html += '<div class="hour-label">' + hourName(h) + "</div>";
    html += "</div>";
    days.forEach(function (day) {
      var timed = onDay(instances, day, false);
      var placed = layoutLanes(timed);
      var today = ymd(day) === ymd(state.now);
      html += '<div class="day-col' + (today ? " is-today" : "") + '"><div class="slots">';
      for (h = 0; h < 24; h++) {
        html += '<button type="button" class="hour-slot" data-action="add-at" data-date="' + ymd(day) + '" data-hour="' + h + '" aria-label="Add event ' + hourName(h) + " " + DAY_SHORT[day.getDay()] + '"></button>';
      }
      html += '<div class="events-layer">';
      placed.forEach(function (item) {
        var box = eventStyle(item.ev, day, item.lane, item.lanes);
        var who = personNames(item.ev.peopleIds);
        html += '<button type="button" class="event-block' + (box.tall ? " tall" : "") + '" style="top:' + box.top + ";height:" + box.height + ";left:" + box.left + ";width:" + box.width + '" data-action="open-event" data-id="' + esc(item.ev.eventId) + '" data-wall="' + esc(item.ev.wall) + '">' +
          barsHtml(item.ev.peopleIds) + '<span class="t">' + esc(item.ev.summary) + "</span>" +
          (box.tall ? '<span class="m">' + esc(formatTime(new Date(item.ev.startUtc)) + (who ? " · " + who : "")) + "</span>" : "") + "</button>";
      });
      html += "</div>";
      if (today) {
        var top = (state.now.getHours() + state.now.getMinutes() / 60) * HOUR;
        html += '<div class="now-line" style="top:' + top + 'px"><span>Now</span></div>';
      }
      html += "</div></div>";
    });
    html += "</div></div>";
    return html;
  }

  function renderMonth() {
    var d = anchorDate();
    var start = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1), prefs().weekStart);
    var instances = collect(rangeBetween(start, addDays(start, 42)));
    var html = '<div class="month-scroll" data-scroll><div class="month-head">';
    var i, day, list;
    for (i = 0; i < 7; i++) html += "<div>" + DAY_SHORT[(prefs().weekStart + i) % 7] + "</div>";
    html += '</div><div class="month">';
    for (i = 0; i < 42; i++) {
      day = addDays(start, i);
      list = onDay(instances, day, true).concat(onDay(instances, day, false));
      html += '<div class="month-day' + (day.getMonth() === d.getMonth() ? "" : " is-out") + (ymd(day) === ymd(state.now) ? " is-today" : "") + '" data-action="open-day" data-date="' + ymd(day) + '">';
      html += '<button type="button" class="num" data-action="open-day" data-date="' + ymd(day) + '">' + day.getDate() + "</button>";
      list.slice(0, 2).forEach(function (inst) {
        html += '<button type="button" class="pill" data-action="open-event" data-id="' + esc(inst.eventId) + '" data-wall="' + esc(inst.wall) + '">' +
          barsHtml(inst.peopleIds) + '<span class="t">' + esc(inst.summary) + "</span></button>";
      });
      if (list.length > 2) html += '<span class="more">+' + (list.length - 2) + "</span>";
      html += "</div>";
    }
    html += "</div></div>";
    return html;
  }

  function renderAgenda() {
    var start = anchorDate();
    var end = addDays(start, 21);
    var instances = collect(rangeBetween(start, end));
    var html = '<div class="agenda" data-scroll>';
    var shown = 0;
    var cursor = new Date(start.getTime());
    while (cursor < end) {
      var day = new Date(cursor.getTime());
      var items = onDay(instances, day, true).concat(onDay(instances, day, false));
      if (items.length) {
        shown++;
        html += '<h3 class="day-h"><span class="k">' + (ymd(day) === ymd(state.now) ? "Today" : DAYS[day.getDay()]) + '</span><span class="d">' + day.getDate() + " " + MONTHS[day.getMonth()] + "</span></h3>";
        items.forEach(function (inst) {
          var when = "All day";
          var dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
          if (!inst.allDay && inst.startUtc < dayStart) when = "Until " + formatTime(new Date(inst.endUtc));
          else if (!inst.allDay) when = formatTime(new Date(inst.startUtc));
          var meta = personNames(inst.peopleIds);
          if (inst.location) meta = meta ? meta + " · " + inst.location : inst.location;
          html += '<button type="button" class="agenda-row" data-action="open-event" data-id="' + esc(inst.eventId) + '" data-wall="' + esc(inst.wall) + '">' +
            barsHtml(inst.peopleIds) + '<span class="when">' + esc(when) + '</span><span class="what"><span class="t">' + esc(inst.summary) + "</span>" +
            (meta ? '<span class="m">' + esc(meta) + "</span>" : "") + "</span></button>";
        });
      }
      cursor = addDays(cursor, 1);
    }
    if (!shown) html += '<div class="empty"><h2>Nothing scheduled</h2><p>The next three weeks are clear for the people you are showing.</p></div>';
    html += "</div>";
    return html;
  }

  function openTodos() {
    return state.data.todos.filter(function (t) { return !t.done; });
  }

  function todoMeta(todo) {
    var bits = [];
    var person = personById(todo.personId);
    if (person) bits.push(person.name);
    if (todo.due) {
      if (!todo.done && todo.due < ymd(state.now)) bits.push("Overdue · " + shortDate(todo.due));
      else bits.push(shortDate(todo.due));
    }
    if (todo.repeat) bits.push(todo.repeat === "daily" ? "Daily" : todo.repeat === "weekly" ? "Weekly" : "Monthly");
    var list = listById(todo.listId);
    if (list) bits.push(list.name);
    return bits.join(" · ");
  }

  function todoRank(todo) {
    var due = todo.due || "9999-99-99";
    if (todo.done) return "2-" + due + todo.title;
    if (todo.due && todo.due < ymd(state.now)) return "0-" + due + todo.title;
    return "1-" + due + todo.title;
  }

  function weekDays() {
    var start = startOfWeek(state.now, prefs().weekStart);
    var days = [];
    var i;
    for (i = 0; i < 7; i++) days.push(addDays(start, i));
    return days;
  }

  function renderTaskColumn(person, day, weekMode) {
    var days = weekDaysFrom(day);
    var list = weekMode
      ? state.data.chores.filter(function (c) { return String(c.personId || "") === String(person.id || ""); })
      : tasksOnDay(person.id, day);
    var html = '<section class="person-col" style="--person:' + safeColor(person.color) + '"><div class="col-head"><div class="col-head-row">';
    html += '<span class="avatar">' + esc(person.id ? personInitial(person) : "★") + "</span><div><h2>" + esc(person.name) + '</h2><div class="meta">✓ ' + progressLabel(weekMode ? list : list, day) + "</div></div></div></div><div class=\"col-body\">";
    if (!person.id && !list.length) {
      html += '<div class="grabs-empty"><div class="face">☺</div><p>Chores anyone can tackle.</p><button type="button" class="btn" data-action="add-chore" data-person="">Add task</button></div>';
    } else if (!list.length) html += '<p class="today-empty">No tasks today.</p>';
    list.forEach(function (chore) {
      if (weekMode) {
        var todayKey = ymd(day);
        var doneToday = Model.choreDoneOn(chore, todayKey);
        html += '<article class="chore-card' + (doneToday ? " is-done" : "") + '"><button type="button" class="todo-main" data-action="edit-chore" data-id="' + esc(chore.id) + '"><span class="t">' + esc(chore.title) + '</span><span class="stars">' + esc(Model.choreRepeatLabel(chore)) + "</span></button>";
        html += '<div class="day-circles">';
        days.forEach(function (d) {
          var key = ymd(d);
          var on = Model.choreDoneOn(chore, key);
          var scheduled = Model.choreOnDate(chore, d);
          html += '<button type="button" class="day-dot' + (on ? " on" : "") + '" data-action="toggle-chore-day" data-id="' + esc(chore.id) + '" data-date="' + key + '" aria-label="' + esc(chore.title + " " + DAY_SHORT[d.getDay()]) + '"' + (scheduled ? "" : " disabled") + ">" + DAY_LETTER[d.getDay()] + "</button>";
        });
        html += "</div></article>";
      } else html += taskCardHtml(chore, day);
    });
    html += "</div></section>";
    return html;
  }

  function renderChores() {
    var day = anchorDate();
    var weekMode = prefs().taskView === "week";
    var html = '<div class="compact-row"><button type="button" class="btn white" data-action="open-reminders">Apple Reminders</button></div>';
    html += '<div class="columns">';
    html += renderTaskColumn({ id: "", name: "Up for Grabs", color: "#5E7C94" }, day, weekMode);
    if (!state.data.people.length) html += '<div class="empty"><h2>Add people first</h2><p>Tasks are grouped by person. Add people in Settings.</p></div>';
    state.data.people.forEach(function (person) {
      if (prefs().personFilter !== "all" && prefs().personFilter !== person.id) return;
      html += renderTaskColumn(person, day, weekMode);
    });
    html += "</div>";
    return html;
  }

  function renderRewards() {
    var html = '<div class="compact-row"><button type="button" class="btn white" data-action="add-reward">Add reward</button></div><div class="columns">';
    state.data.people.forEach(function (person) {
      if (prefs().personFilter !== "all" && prefs().personFilter !== person.id) return;
      html += '<section class="person-col" style="--person:' + safeColor(person.color) + '"><div class="col-head"><div class="col-head-row"><span class="avatar">' + esc(personInitial(person)) + "</span><div><h2>" + esc(person.name) + '</h2><div class="star-balance">★ ' + (person.stars || 0) + "</div></div></div></div><div class=\"col-body\">";
      state.data.rewards.forEach(function (reward) {
        var cost = reward.stars || 0;
        var have = person.stars || 0;
        var pct = cost ? Math.max(0, Math.min(100, Math.round(have * 100 / cost))) : 100;
        html += '<article class="reward-card"><div class="reward-icon">' + esc(reward.icon || "⭐") + '</div><span class="t">' + esc(reward.title) + "</span>";
        if (have >= cost) {
          html += '<button type="button" class="redeem-pill" data-action="redeem-reward" data-id="' + esc(reward.id) + '" data-person="' + esc(person.id) + '">Redeem ★ ' + cost + "</button>";
        } else {
          html += '<div class="star-bar"><i style="width:' + pct + '%"></i></div><span class="stars">★ ' + have + "/" + cost + "</span>";
        }
        html += '<div class="chore-actions"><button type="button" class="btn" data-action="edit-reward" data-id="' + esc(reward.id) + '">Edit</button></div></article>';
      });
      if (!state.data.rewards.length) html += '<p class="today-empty">Add a reward to redeem with stars.</p>';
      html += "</div></section>";
    });
    if (!state.data.people.length) html += '<div class="empty"><h2>Add people first</h2><p>Star balances belong to each person.</p></div>';
    html += "</div>";
    return html;
  }

  function mealFor(date, slot) {
    var i;
    for (i = 0; i < state.data.meals.length; i++) {
      if (state.data.meals[i].date === date && state.data.meals[i].slot === slot) return state.data.meals[i];
    }
    return null;
  }

  function renderMeals() {
    var start = startOfWeek(anchorDate(), prefs().weekStart);
    var days = [];
    var i, d, slot, meal, recipe;
    for (i = 0; i < 7; i++) days.push(addDays(start, i));
    var html = '<div class="compact-row"><button type="button" class="btn" data-action="prev">Prev</button><button type="button" class="btn" data-action="jump-today">Today</button><button type="button" class="btn" data-action="next">Next</button><span class="range-label">' + esc(rangeText() || (days[0].getDate() + "–" + days[6].getDate())) + "</span></div>";
    html += '<div class="meal-wrap" data-scroll><div class="meal-grid"><div></div>';
    days.forEach(function (day) {
      html += '<div class="meal-head">' + DAY_SHORT[day.getDay()] + " " + day.getDate() + "</div>";
    });
    Model.MEAL_SLOTS.forEach(function (slotName) {
      html += '<div class="meal-slot">' + MEAL_LABEL[slotName] + "</div>";
      days.forEach(function (day) {
        meal = mealFor(ymd(day), slotName);
        recipe = meal && meal.recipeId ? recipeById(meal.recipeId) : null;
        html += '<button type="button" class="meal-cell' + (ymd(day) === ymd(state.now) ? " is-today" : "") + '" data-action="open-meal" data-date="' + ymd(day) + '" data-slot="' + slotName + '">';
        if (meal) html += '<span class="t">' + esc(meal.title || (recipe && recipe.title) || "Meal") + '</span><span class="m">' + esc(recipe ? recipe.category : "Tap to edit") + "</span>";
        else html += '<span class="m">Add</span>';
        html += "</button>";
      });
    });
    html += "</div></div>";
    return html;
  }

  function groceryList() {
    return namedList("grocery");
  }

  function renderLists() {
    var html = '<div class="compact-row"><button type="button" class="btn white" data-action="open-notes">Apple Notes</button></div>';
    html += '<div class="columns">';
    state.data.lists.forEach(function (list) {
      var items = state.data.todos.filter(function (t) { return t.listId === list.id; }).sort(function (a, b) {
        return todoRank(a) < todoRank(b) ? -1 : 1;
      });
      html += '<section class="list-col"><div class="col-head"><div class="list-head"><h2>' + esc(list.name) + '</h2><span class="count-badge">' + listOpenCount(list) + '</span>';
      html += '<button type="button" class="icon-btn" data-action="list-menu" data-id="' + esc(list.id) + '" aria-label="List menu">...</button></div>';
      if (state.listMenuId === list.id) {
        html += '<div class="menu-pop"><button type="button" class="btn" data-action="send-notes" data-id="' + esc(list.id) + '">Send to Apple Notes</button>';
        html += '<button type="button" class="btn" data-action="paste-notes" data-id="' + esc(list.id) + '">Paste from Apple Notes</button>';
        html += '<button type="button" class="btn" data-action="copy-list" data-id="' + esc(list.id) + '">Copy</button>';
        html += '<button type="button" class="btn" data-action="clear-completed" data-id="' + esc(list.id) + '">Clear completed</button>';
        html += '<button type="button" class="btn" data-action="add-group" data-id="' + esc(list.id) + '">Add group</button>';
        if (state.data.lists.length > 1) html += '<button type="button" class="btn" data-action="confirm-delete-list" data-id="' + esc(list.id) + '">Delete list</button>';
        html += "</div>";
      }
      html += '</div><form class="list-add" data-action="add-list-item" data-id="' + esc(list.id) + '"><input name="title" type="text" maxlength="140" placeholder="Add item" aria-label="Add item to ' + esc(list.name) + '" value="' + esc(state.listDrafts[list.id] || "") + '"></form><div class="col-body">';
      var grouped = {};
      var ungrouped = [];
      items.forEach(function (todo) {
        if (todo.groupId) {
          grouped[todo.groupId] = grouped[todo.groupId] || [];
          grouped[todo.groupId].push(todo);
        } else ungrouped.push(todo);
      });
      (list.groups || []).forEach(function (group) {
        html += '<div class="group-label">' + esc(group.name) + "</div>";
        (grouped[group.id] || []).forEach(function (todo) { html += listItemHtml(todo, true); });
      });
      if (ungrouped.length && (list.groups || []).length) html += '<div class="group-label">Other</div>';
      ungrouped.forEach(function (todo) { html += listItemHtml(todo, true); });
      if (!items.length) html += '<p class="today-empty">List is clear.</p>';
      html += "</div></section>";
    });
    html += "</div>";
    return html;
  }

  function listItemHtml(todo, checkRight, compact) {
    var html = '<div class="list-item' + (todo.done ? " is-done" : "") + '">';
    if (!checkRight) html += '<button type="button" class="check' + (todo.done ? " is-on" : "") + '" data-action="toggle-todo" data-id="' + esc(todo.id) + '" aria-pressed="' + (todo.done ? "true" : "false") + '"><span class="box"></span></button>';
    html += '<button type="button" class="todo-main" data-action="edit-todo" data-id="' + esc(todo.id) + '"><span class="t">' + esc(todo.title) + "</span>" + (compact ? "" : '<span class="m">' + esc(todoMeta(todo) || "") + "</span>") + "</button>";
    if (checkRight) html += '<button type="button" class="check' + (todo.done ? " is-on" : "") + '" data-action="toggle-todo" data-id="' + esc(todo.id) + '" aria-pressed="' + (todo.done ? "true" : "false") + '"><span class="box"></span></button>';
    html += "</div>";
    return html;
  }

  function renderRecipes() {
    var html = '<div class="compact-row"><button type="button" class="btn white" data-action="add-recipe">Add recipe</button></div><div class="panel-scroll" data-scroll><div class="recipe-grid">';
    if (!state.data.recipes.length) html += '<div class="empty"><h2>No recipes yet</h2><p>Save recipes here, then drop them onto the meal plan.</p></div>';
    state.data.recipes.forEach(function (recipe) {
      html += '<button type="button" class="recipe-card" data-action="open-recipe" data-id="' + esc(recipe.id) + '"><h3>' + esc(recipe.title) + "</h3><p>" + esc(recipe.category || "Recipe") + " · " + ((recipe.ingredients || []).length) + " ingredients</p></button>";
    });
    html += "</div></div>";
    return html;
  }

  function renderPhotos() {
    var html = '<div class="compact-row"><label class="btn white file-label">Add photos<input id="photo-file" class="file-input" type="file" accept="image/*" multiple></label>';
    html += '<button type="button" class="btn" data-action="toggle-idle">' + (prefs().idlePhotos ? "Idle photos on" : "Idle photos off") + "</button></div>";
    html += '<div class="panel-scroll" data-scroll><div class="photo-grid">';
    if (!state.data.photos.length) html += '<div class="empty"><h2>No photos yet</h2><p>Add pictures from this iPad. They stay on the device.</p></div>';
    state.data.photos.forEach(function (photo) {
      html += '<button type="button" class="photo-tile" data-action="open-photo" data-id="' + esc(photo.id) + '"><img data-photo="' + esc(photo.id) + '" alt="' + esc(photo.name || "Photo") + '"><span>' + esc(photo.name || "Photo") + "</span></button>";
    });
    html += "</div></div>";
    return html;
  }

  function renderCalendarView() {
    var view = prefs().view;
    var d, start, i, days;
    if (view === "month") return renderMonth();
    if (view === "agenda") return renderAgenda();
    if (view === "day") return renderDayView();
    start = startOfWeek(anchorDate(), prefs().weekStart);
    days = [];
    for (i = 0; i < 7; i++) days.push(addDays(start, i));
    return renderWeekLike(days);
  }

  function renderSleep() {
    var clock = formatClock(state.now);
    return '<div class="sleep-screen" data-action="wake-sleep"><div class="sleep-clock" id="sleep-clock">' + esc(clock.core.replace(/^0/, "") + " " + clock.ap) + '</div><div class="sleep-date" id="sleep-date">' + esc(DAYS[state.now.getDay()] + ", " + MONTHS[state.now.getMonth()] + " " + state.now.getDate()) + '</div><div class="hint">Tap to wake</div></div>';
  }

  function renderSection() {
    var name = section();
    if (name === "home") return renderHome();
    if (name === "tasks" || name === "chores") return renderChores();
    if (name === "rewards") return renderRewards();
    if (name === "lists") return renderLists();
    if (name === "settings") return renderSettingsPage();
    return '<div class="main" id="main">' + renderCalendarView() + "</div>";
  }

  function renderNav() {
    var html = '<nav class="side-nav" aria-label="Home Board sections">';
    SECTIONS.forEach(function (item) {
      var on = section() === item[0] ? " on" : "";
      html += '<button type="button" class="nav-btn' + on + '" data-action="set-section" data-section="' + item[0] + '" aria-pressed="' + (on ? "true" : "false") + '">' + navIcon(item[0]) + "<span>" + item[1] + "</span></button>";
    });
    return html + "</nav>";
  }

  function renderFab() {
    var name = section();
    if (name === "settings") return "";
    var html = "";
    if (state.fabOpen) {
      html += '<div class="fab-menu"><button type="button" class="btn" data-action="fab-event">Event</button>';
      html += '<button type="button" class="btn" data-action="fab-task">Task</button>';
      html += '<button type="button" class="btn" data-action="fab-list">List item</button></div>';
    }
    html += '<button type="button" class="fab" data-action="toggle-fab" aria-label="Add">+</button>';
    return html;
  }

  function field(name, fallback) {
    var fields = state.sheet && state.sheet.fields;
    if (fields && Object.prototype.hasOwnProperty.call(fields, name)) return fields[name];
    return fallback == null ? "" : fallback;
  }

  function renderPeoplePicks(selected) {
    var html = '<div class="people-picks">';
    if (!state.data.people.length) return "<p>No people yet. Add them in Settings. Events can stay unassigned.</p>";
    state.data.people.forEach(function (p) {
      var on = (selected || []).indexOf(p.id) !== -1;
      html += '<button type="button" class="chip' + (on ? " on" : "") + '" data-action="toggle-person" data-id="' + esc(p.id) + '" aria-pressed="' + (on ? "true" : "false") + '"><i class="swatch" style="background:' + safeColor(p.color) + '"></i>' + esc(p.name) + "</button>";
    });
    return html + "</div>";
  }

  function renderSheet() {
    if (!state.sheet) return "";
    if (state.sheet.type === "confirm") return renderConfirm();
    if (state.sheet.type === "event") return renderEventSheet();
    if (state.sheet.type === "feed") return renderFeedSheet();
    if (state.sheet.type === "todo") return renderTodoSheet();
    if (state.sheet.type === "calendars") return renderCalendars();
    if (state.sheet.type === "chore") return renderChoreSheet();
    if (state.sheet.type === "reward") return renderRewardSheet();
    if (state.sheet.type === "redeemed") return renderRedeemedSheet();
    if (state.sheet.type === "recipe") return renderRecipeSheet();
    if (state.sheet.type === "meal") return renderMealSheet();
    if (state.sheet.type === "photo") return renderPhotoSheet();
    if (state.sheet.type === "notes-import") return renderNotesImport();
    if (state.sheet.type === "apple-notes") return renderAppleNotesSheet();
    if (state.sheet.type === "apple-reminders") return renderAppleRemindersSheet();
    if (state.sheet.type === "group") return renderGroupSheet();
    if (state.sheet.type === "timer") return renderTimerSheet();
    if (state.sheet.type === "customize") return renderCustomizeSheet();
    if (state.sheet.type === "claim") return renderClaimSheet();
    if (state.sheet.type === "quick-list") return renderQuickListSheet();
    return "";
  }

  function renderTimerSheet() {
    var left = state.timer.running ? Math.max(0, Math.round((state.timer.endsAt - Date.now()) / 1000)) : state.timer.left;
    var html = sheetHead("Timer");
    html += '<div class="timer-readout" id="timer-readout">' + esc(formatTimer(left)) + "</div>";
    html += '<div class="preset-row">';
    [60, 180, 300, 600, 900, 1800].forEach(function (sec) {
      html += '<button type="button" class="btn" data-action="timer-preset" data-sec="' + sec + '">' + (sec / 60) + " min</button>";
    });
    html += "</div>";
    html += '<button type="button" class="btn white" data-action="timer-toggle">' + (state.timer.running ? "Pause" : "Start") + "</button>";
    html += '<button type="button" class="btn" data-action="timer-reset">Reset</button></div></div>';
    return html;
  }

  function renderCustomizeSheet() {
    var w = widgets();
    var html = sheetHead("Customize Home");
    html += "<p>Choose which cards show on the Home screen.</p>";
    html += '<label class="checkline"><input type="checkbox" data-action="toggle-widget" data-widget="calendar"' + (w.calendar !== false ? " checked" : "") + "><span>Calendar</span></label>";
    html += '<label class="checkline"><input type="checkbox" data-action="toggle-widget" data-widget="tasks"' + (w.tasks !== false ? " checked" : "") + "><span>Today's tasks</span></label>";
    html += '<label class="checkline"><input type="checkbox" data-action="toggle-widget" data-widget="lists"' + (w.lists !== false ? " checked" : "") + "><span>Lists</span></label>";
    html += '<button type="button" class="btn" data-action="set-section" data-section="settings">Open Settings</button></div></div>';
    return html;
  }

  function renderClaimSheet() {
    var html = sheetHead("Claim task");
    html += "<p>Who is taking this task?</p>";
    state.data.people.forEach(function (p) {
      html += '<button type="button" class="btn" data-action="claim-to" data-id="' + esc(state.sheet.choreId) + '" data-person="' + esc(p.id) + '">' + esc(p.name) + "</button>";
    });
    html += "</div></div>";
    return html;
  }

  function renderQuickListSheet() {
    var html = sheetHead("Add list item");
    html += '<form data-action="quick-list-item"><div class="field"><label class="lbl">List</label>' + selectHtml("", "listId", prefs().activeListId, state.data.lists.map(function (l) { return { value: l.id, label: l.name }; })) + "</div>";
    html += '<div class="field"><label class="lbl">Item</label><input name="title" type="text" maxlength="140"></div>';
    html += '<button class="btn white" type="submit">Add item</button></form></div></div>';
    return html;
  }

  function sheetHead(title) {
    return '<div class="overlay"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><button type="button" class="btn" data-action="close-sheet">Close</button><h2>' + esc(title) + "</h2>";
  }

  function renderConfirm() {
    var sheet = state.sheet;
    return sheetHead(sheet.title) + "<p>" + esc(sheet.body) + '</p><button type="button" class="btn white" data-action="confirm-yes">' + esc(sheet.yes || "Confirm") + "</button></div></div>";
  }

  function renderEventSheet() {
    var existing = state.sheet.eventId ? eventById(state.sheet.eventId) : null;
    var start = existing && existing.start ? existing.start : null;
    var dateFallback = start ? (start.y + "-" + pad(start.m) + "-" + pad(start.d)) : state.anchor;
    var allDayFallback = existing && existing.allDay ? "yes" : "no";
    var startMin = start ? (start.hh || 0) * 60 + (start.mm || 0) : 9 * 60;
    var durMin = existing ? Math.round((existing.durationMs || 3600000) / 60000) : 60;
    var endMin = (startMin + durMin) % 1440;
    var endDateFallback = dateFallback;
    if (existing && existing.allDay) {
      var endD = addDays(parseDate(dateFallback), Math.max(0, (existing.durationDays || 1) - 1));
      endDateFallback = ymd(endD);
    }
    var untilFallback = existing && existing.rrule && existing.rrule.until ? (existing.rrule.until.y + "-" + pad(existing.rrule.until.m) + "-" + pad(existing.rrule.until.d)) : "";
    var allDay = field("allDay", allDayFallback) === "yes";
    var html = sheetHead(existing ? "Edit event" : "New event");
    if (state.sheet.error) html += '<p class="sheet-error">' + esc(state.sheet.error) + "</p>";
    if (state.sheet.wall) html += "<p>This day: " + esc(formatWall(state.sheet.wall)) + "</p>";
    html += '<form id="event-form" data-action="save-event">';
    html += '<div class="field"><label class="lbl" for="ev-title">Title</label><input id="ev-title" name="title" type="text" maxlength="140" value="' + esc(field("title", existing ? existing.summary : "")) + '"></div>';
    html += '<div class="form-row"><div class="field half"><label class="lbl" for="ev-date">Date</label><input id="ev-date" name="date" type="date" value="' + esc(field("date", dateFallback)) + '"></div>';
    html += '<div class="field half"><label class="lbl" for="ev-cal">Calendar</label>' + selectHtml("ev-cal", "calendarId", field("calendarId", existing ? existing.calendarId : defaultCalendarId()), localCalendarOptions()) + "</div></div>";
    html += '<label class="checkline"><input name="allDay" type="checkbox"' + (allDay ? " checked" : "") + "><span>All day</span></label>";
    html += '<div class="form-row' + (allDay ? "" : " is-hidden") + '"><div class="field half"><label class="lbl" for="ev-end-date">Through</label><input id="ev-end-date" name="endDate" type="date" value="' + esc(field("endDate", endDateFallback)) + '"></div></div>';
    html += '<div class="form-row' + (allDay ? " is-hidden" : "") + '"><div class="field half"><label class="lbl" for="ev-start">Start</label><input id="ev-start" name="startTime" type="time" value="' + esc(field("startTime", pad(Math.floor(startMin / 60)) + ":" + pad(startMin % 60))) + '"></div>';
    html += '<div class="field half"><label class="lbl" for="ev-end">End</label><input id="ev-end" name="endTime" type="time" value="' + esc(field("endTime", pad(Math.floor(endMin / 60)) + ":" + pad(endMin % 60))) + '"></div></div>';
    html += '<div class="form-row"><div class="field half"><label class="lbl" for="ev-repeat">Repeat</label>' + selectHtml("ev-repeat", "repeat", field("repeat", existing ? repeatKind(existing.rrule) : "none"), [
      { value: "none", label: "Does not repeat" },
      { value: "daily", label: "Every day" },
      { value: "weekdays", label: "Every weekday" },
      { value: "weekly", label: "Every week" },
      { value: "monthly", label: "Every month" },
      { value: "yearly", label: "Every year" }
    ]) + '</div><div class="field half"><label class="lbl" for="ev-until">Repeat until</label><input id="ev-until" name="until" type="date" value="' + esc(field("until", untilFallback)) + '"></div></div>';
    html += '<div class="field"><span class="lbl">People</span>' + renderPeoplePicks(state.sheet.peopleIds) + "</div>";
    html += '<div class="field"><label class="lbl" for="ev-where">Place</label><input id="ev-where" name="location" type="text" maxlength="140" value="' + esc(field("location", existing ? existing.location : "")) + '"></div>';
    html += '<div class="field"><label class="lbl" for="ev-notes">Notes</label><textarea id="ev-notes" name="notes" maxlength="2000">' + esc(field("notes", existing ? existing.description : "")) + "</textarea></div>";
    if (existing && existing.rrule) html += "<p>Saving changes the whole repeat, not a single day. This copy stays on the iPad.</p>";
    html += '<button class="btn white" type="submit">Save event</button>';
    if (existing) {
      html += '<button type="button" class="btn" data-action="add-to-apple" data-id="' + esc(existing.id) + '">Add to Apple Calendar</button>';
      html += '<button type="button" class="btn" data-action="confirm-delete-event" data-id="' + esc(existing.id) + '">Delete</button>';
    }
    html += "</form></div></div>";
    return html;
  }

  function localCalendarOptions() {
    var opts = [];
    state.data.calendars.forEach(function (c) {
      if (c.source === "local") opts.push({ value: c.id, label: c.name });
    });
    if (!opts.length) opts.push({ value: defaultCalendarId(), label: "This iPad" });
    return opts;
  }

  function renderFeedSheet() {
    var ev = eventById(state.sheet.eventId);
    if (!ev) return "";
    var cal = calendarById(ev.calendarId);
    var html = sheetHead(ev.summary || "Event");
    if (state.sheet.wall) html += "<p>" + esc(formatWall(state.sheet.wall)) + "</p>";
    html += "<p>" + esc(ruleLabel(ev.rrule)) + (cal ? " · " + cal.name : "") + "</p>";
    if (ev.location) html += "<p>" + esc(ev.location) + "</p>";
    if (ev.description) html += '<p style="white-space:pre-wrap">' + esc(ev.description) + "</p>";
    if (ev.tentative) html += "<p>Marked tentative on the feed.</p>";
    if (ev.partialRule) html += "<p>Part of this repeat rule was simplified. Hourly and some less common pieces are not expanded.</p>";
    if (ev.unresolvedTz) html += "<p>This event had no usable timezone, so it uses this iPad's clock.</p>";
    html += "<p>Read-only copy. Home Board does not write this event back to Google or iCloud. Change it there, then refresh. Who the event is for is saved only on this iPad.</p>";
    html += '<div class="field"><span class="lbl">People on this iPad</span>' + renderPeoplePicks(state.sheet.peopleIds) + "</div>";
    html += '<button type="button" class="btn white" data-action="save-feed-people">Save people</button></div></div>';
    return html;
  }

  function groupOptions(listId) {
    var list = listById(listId);
    var opts = [{ value: "", label: "No group" }];
    if (list) (list.groups || []).forEach(function (g) { opts.push({ value: g.id, label: g.name }); });
    return opts;
  }

  function renderTodoSheet() {
    var todo = state.sheet.id ? todoById(state.sheet.id) : null;
    var lists = state.data.lists.map(function (list) { return { value: list.id, label: list.name }; });
    var listId = field("listId", todo ? todo.listId : prefs().activeListId);
    var html = sheetHead(todo ? "Edit item" : "New item");
    if (state.sheet.error) html += '<p class="sheet-error">' + esc(state.sheet.error) + "</p>";
    html += '<form id="todo-form" data-action="save-todo">';
    html += '<div class="field"><label class="lbl" for="td-title">Title</label><input id="td-title" name="title" type="text" maxlength="140" value="' + esc(field("title", todo ? todo.title : "")) + '"></div>';
    html += '<div class="form-row"><div class="field half"><label class="lbl" for="td-list">List</label>' + selectHtml("td-list", "listId", listId, lists) + "</div>";
    html += '<div class="field half"><label class="lbl" for="td-group">Group</label>' + selectHtml("td-group", "groupId", field("groupId", todo ? todo.groupId : ""), groupOptions(listId)) + "</div></div>";
    html += '<div class="form-row"><div class="field half"><label class="lbl" for="td-person">Person</label>' + selectHtml("td-person", "personId", field("personId", todo ? todo.personId : ""), personOptions("Anyone")) + "</div>";
    html += '<div class="field half"><label class="lbl" for="td-due">Due</label><input id="td-due" name="due" type="date" value="' + esc(field("due", todo ? todo.due : "")) + '"></div></div>';
    html += '<div class="field"><label class="lbl" for="td-repeat">Repeat</label>' + selectHtml("td-repeat", "repeat", field("repeat", todo ? todo.repeat : ""), [
      { value: "", label: "Does not repeat" },
      { value: "daily", label: "Daily" },
      { value: "weekly", label: "Weekly" },
      { value: "monthly", label: "Monthly" }
    ]) + "</div>";
    html += '<div class="field"><label class="lbl" for="td-notes">Notes</label><textarea id="td-notes" name="notes" maxlength="2000">' + esc(field("notes", todo ? todo.notes : "")) + "</textarea></div>";
    html += '<button class="btn white" type="submit">Save item</button>';
    if (todo) html += '<button type="button" class="btn" data-action="confirm-delete-todo" data-id="' + esc(todo.id) + '">Delete</button>';
    html += "</form></div></div>";
    return html;
  }

  function renderChoreSheet() {
    var chore = state.sheet.id ? choreById(state.sheet.id) : null;
    var html = sheetHead(chore ? "Edit chore" : "New chore");
    if (state.sheet.error) html += '<p class="sheet-error">' + esc(state.sheet.error) + "</p>";
    html += '<form id="chore-form" data-action="save-chore">';
    html += '<div class="field"><label class="lbl">Title</label><input name="title" type="text" maxlength="140" value="' + esc(field("title", chore ? chore.title : "")) + '"></div>';
    html += '<div class="form-row"><div class="field half"><label class="lbl">Person</label>' + selectHtml("", "personId", field("personId", chore ? chore.personId : (state.sheet.personId || "")), personOptions("Up for Grabs")) + "</div>";
    html += '<div class="field half"><label class="lbl">Stars</label><input name="stars" type="number" min="1" max="20" value="' + esc(field("stars", chore ? chore.stars : 1)) + '"></div></div>';
    html += '<button class="btn white" type="submit">Save chore</button>';
    if (chore) html += '<button type="button" class="btn" data-action="confirm-delete-chore" data-id="' + esc(chore.id) + '">Delete</button>';
    html += "</form></div></div>";
    return html;
  }

  function renderRewardSheet() {
    var reward = state.sheet.id ? rewardById(state.sheet.id) : null;
    var html = sheetHead(reward ? "Edit reward" : "New reward");
    if (state.sheet.error) html += '<p class="sheet-error">' + esc(state.sheet.error) + "</p>";
    html += '<form id="reward-form" data-action="save-reward">';
    html += '<div class="field"><label class="lbl">Title</label><input name="title" type="text" maxlength="140" value="' + esc(field("title", reward ? reward.title : "")) + '"></div>';
    html += '<div class="field"><label class="lbl">Star cost</label><input name="stars" type="number" min="1" max="200" value="' + esc(field("stars", reward ? reward.stars : 10)) + '"></div>';
    html += '<div class="field"><label class="lbl">Icon</label><input name="icon" type="text" maxlength="4" value="' + esc(field("icon", reward ? reward.icon : "⭐")) + '"></div>';
    html += '<button class="btn white" type="submit">Save reward</button>';
    if (reward) html += '<button type="button" class="btn" data-action="confirm-delete-reward" data-id="' + esc(reward.id) + '">Delete</button>';
    html += "</form></div></div>";
    return html;
  }

  function renderRedeemedSheet() {
    var rec = redemptionById(state.sheet.id);
    var person = rec ? personById(rec.personId) : null;
    var html = sheetHead("Reward redeemed");
    if (!rec) return html + "</div></div>";
    html += "<p>" + esc((person ? person.name : "Someone") + " redeemed " + rec.title + " for " + rec.stars + " stars.") + "</p>";
    html += "<p>Stars left: " + (person ? person.stars : 0) + "</p>";
    if (!rec.undone) html += '<button type="button" class="btn white" data-action="unredeem" data-id="' + esc(rec.id) + '">Unredeem</button>';
    else html += "<p>This reward was put back.</p>";
    html += "</div></div>";
    return html;
  }

  function renderRecipeSheet() {
    var recipe = state.sheet.id ? recipeById(state.sheet.id) : null;
    var editing = state.sheet.edit || !recipe;
    var html = sheetHead(recipe ? recipe.title : "New recipe");
    if (!editing && recipe) {
      html += "<p>" + esc(recipe.category || "Recipe") + "</p>";
      html += "<h3>Ingredients</h3><ul class=\"feature-list\">" + (recipe.ingredients || []).map(function (item) { return "<li>" + esc(item) + "</li>"; }).join("") + "</ul>";
      html += "<h3>Directions</h3><p style=\"white-space:pre-wrap\">" + esc(recipe.directions || "") + "</p>";
      html += '<button type="button" class="btn white" data-action="recipe-to-grocery" data-id="' + esc(recipe.id) + '">Send ingredients to grocery</button>';
      html += '<button type="button" class="btn" data-action="edit-recipe" data-id="' + esc(recipe.id) + '">Edit</button>';
      html += '<button type="button" class="btn" data-action="share-recipe" data-id="' + esc(recipe.id) + '">Share</button>';
      html += "</div></div>";
      return html;
    }
    if (state.sheet.error) html += '<p class="sheet-error">' + esc(state.sheet.error) + "</p>";
    html += '<form id="recipe-form" data-action="save-recipe">';
    html += '<div class="field"><label class="lbl">Title</label><input name="title" type="text" maxlength="140" value="' + esc(field("title", recipe ? recipe.title : "")) + '"></div>';
    html += '<div class="field"><label class="lbl">Category</label><input name="category" type="text" maxlength="40" value="' + esc(field("category", recipe ? recipe.category : "")) + '"></div>';
    html += '<div class="field"><label class="lbl">Ingredients, one per line</label><textarea name="ingredients">' + esc(field("ingredients", recipe ? (recipe.ingredients || []).join("\n") : "")) + "</textarea></div>";
    html += '<div class="field"><label class="lbl">Directions</label><textarea name="directions">' + esc(field("directions", recipe ? recipe.directions : "")) + "</textarea></div>";
    html += '<button class="btn white" type="submit">Save recipe</button>';
    if (recipe) html += '<button type="button" class="btn" data-action="confirm-delete-recipe" data-id="' + esc(recipe.id) + '">Delete</button>';
    html += "</form></div></div>";
    return html;
  }

  function renderMealSheet() {
    var meal = state.sheet.id ? mealById(state.sheet.id) : mealFor(state.sheet.date, state.sheet.slot);
    var recipe = meal && meal.recipeId ? recipeById(meal.recipeId) : null;
    var html = sheetHead((MEAL_LABEL[state.sheet.slot] || "Meal") + " · " + shortDate(state.sheet.date));
    if (recipe && !state.sheet.edit) {
      html += "<p><strong>" + esc(recipe.title) + "</strong></p>";
      html += "<p>" + esc(recipe.category || "") + "</p>";
      html += "<h3>Ingredients</h3><ul class=\"feature-list\">" + (recipe.ingredients || []).map(function (item) { return "<li>" + esc(item) + "</li>"; }).join("") + "</ul>";
      html += "<h3>Directions</h3><p style=\"white-space:pre-wrap\">" + esc(recipe.directions || "") + "</p>";
      html += '<button type="button" class="btn white" data-action="recipe-to-grocery" data-id="' + esc(recipe.id) + '">Send ingredients to grocery</button>';
      html += '<button type="button" class="btn" data-action="edit-meal">Change meal</button>';
      html += '<button type="button" class="btn" data-action="clear-meal">Clear</button></div></div>';
      return html;
    }
    if (meal && !recipe && !state.sheet.edit) {
      html += "<p>" + esc(meal.title) + "</p>";
      html += '<button type="button" class="btn" data-action="edit-meal">Change meal</button>';
      html += '<button type="button" class="btn" data-action="clear-meal">Clear</button></div></div>';
      return html;
    }
    var opts = [{ value: "", label: "No recipe, just a name" }];
    state.data.recipes.forEach(function (r) { opts.push({ value: r.id, label: r.title }); });
    html += '<form id="meal-form" data-action="save-meal">';
    html += '<div class="field"><label class="lbl">Recipe</label>' + selectHtml("", "recipeId", field("recipeId", meal ? meal.recipeId : ""), opts) + "</div>";
    html += '<div class="field"><label class="lbl">Or a name</label><input name="title" type="text" maxlength="140" value="' + esc(field("title", meal ? meal.title : "")) + '"></div>';
    html += '<button class="btn white" type="submit">Save meal</button></form></div></div>';
    return html;
  }

  function renderPhotoSheet() {
    var photo = photoById(state.sheet.id);
    var html = sheetHead(photo ? (photo.name || "Photo") : "Photo");
    if (photo) html += '<img data-photo="' + esc(photo.id) + '" alt="" style="width:100%;border-radius:12px">';
    html += '<button type="button" class="btn" data-action="confirm-delete-photo" data-id="' + esc(state.sheet.id) + '">Delete photo</button></div></div>';
    return html;
  }

  function importBaseUrl() {
    return location.origin + location.pathname;
  }

  function notesTemplate() {
    return importBaseUrl() + "#import-note?list=grocery&text=";
  }

  function remindersTemplate() {
    return importBaseUrl() + "#import-reminders?assignee=&text=";
  }

  function renderNotesImport() {
    return renderAppleNotesSheet();
  }

  function renderAppleNotesSheet() {
    var listId = (state.sheet && state.sheet.listId) || prefs().activeListId;
    var html = sheetHead("Apple Notes");
    html += "<p>Safari cannot open Apple Notes directly, and Home Board cannot keep a live two-way sync. Use the iPad Share Sheet, paste a note, or run a Shortcut.</p>";
    html += '<div class="field"><label class="lbl">List</label>' + selectHtml("", "notesList", listId, state.data.lists.map(function (l) { return { value: l.id, label: l.name }; }), "", 'id="notes-list"') + "</div>";
    html += '<button type="button" class="btn white" data-action="send-notes">Send to Apple Notes</button>';
    html += '<form id="notes-form" data-action="save-notes-import">';
    html += '<div class="field"><label class="lbl">Paste from Apple Notes</label><textarea name="text" maxlength="8000" placeholder="- [ ] Milk"></textarea></div>';
    html += '<input type="hidden" name="listId" value="' + esc(listId) + '">';
    html += '<button class="btn white" type="submit">Add pasted items</button></form>';
    html += "<h3>Set up iPad Shortcut</h3><ol class=\"steps\">";
    html += '<li><span class="n">1</span>Open Shortcuts and create a shortcut named Send to Home Board.</li>';
    html += '<li><span class="n">2</span>Add Ask for Input, then Open URLs with the template below and the note text after text=.</li>';
    html += '<li><span class="n">3</span>Run the shortcut. Home Board imports the checklist and clears the address so a refresh does not add the items again.</li></ol>';
    html += '<div class="field"><label class="lbl">Shortcut URL template</label><textarea id="notes-template" readonly>' + esc(notesTemplate()) + "</textarea></div>";
    html += '<button type="button" class="btn" data-action="copy-notes-template">Copy URL template</button>';
    html += "</div></div>";
    return html;
  }

  function renderAppleRemindersSheet() {
    var html = sheetHead("Apple Reminders");
    html += "<p>Safari cannot open Apple Reminders directly. Automatic two-way sync would require a native iPad app. Home Board can share tasks, export a Reminders file, paste a list, or import from a Shortcut.</p>";
    html += '<div class="field"><label class="lbl">Assign imported tasks to</label>' + selectHtml("", "reminderPerson", (state.sheet && state.sheet.personId) || "", personOptions("Up for Grabs"), "", 'id="reminder-person"') + "</div>";
    html += '<button type="button" class="btn white" data-action="send-reminders">Send to Apple Reminders</button>';
    html += '<button type="button" class="btn" data-action="export-vtodo">Export .ics (VTODO)</button>';
    html += '<form id="reminders-form" data-action="save-reminders-import">';
    html += '<div class="field"><label class="lbl">Paste from Apple Reminders</label><textarea name="text" maxlength="8000" placeholder="- [ ] Pack lunch"></textarea></div>';
    html += '<button class="btn white" type="submit">Add pasted tasks</button></form>';
    html += "<h3>Set up iPad Shortcut</h3><ol class=\"steps\">";
    html += '<li><span class="n">1</span>Open Shortcuts and create a shortcut named Import Reminders.</li>';
    html += '<li><span class="n">2</span>Add Find All Reminders, then Combine Text.</li>';
    html += '<li><span class="n">3</span>Add Open URLs with the template below. Put a person name or Up for Grabs after assignee=, and the combined text after text=. Home Board imports the tasks and clears the address so a refresh does not add them again.</li></ol>';
    html += '<div class="field"><label class="lbl">Shortcut URL template</label><textarea id="reminders-template" readonly>' + esc(remindersTemplate()) + "</textarea></div>";
    html += '<button type="button" class="btn" data-action="copy-reminders-template">Copy URL template</button>';
    html += "</div></div>";
    return html;
  }

  function renderGroupSheet() {
    var html = sheetHead("New group");
    html += '<form data-action="save-group" data-id="' + esc(state.sheet.listId) + '"><div class="field"><label class="lbl">Group name</label><input name="name" type="text" maxlength="40"></div><button class="btn white" type="submit">Add group</button></form></div></div>';
    return html;
  }

  function redactUrl(url) {
    var normalized = window.HomeBoardICS.normalizeFeedUrl(url || "");
    try {
      var u = new URL(normalized);
      var path = u.pathname.split("/").map(function (part) {
        if (part.length > 18) return part.slice(0, 4) + "…" + part.slice(-2);
        return part;
      }).join("/");
      return u.host + path;
    } catch (err) {
      return normalized ? "Saved link" : "No address yet";
    }
  }

  function renderCalError(cal) {
    if (cal.lastError === "cors") {
      return '<div class="error-block"><h3>Browser blocked this feed</h3><p>Google Calendar and iCloud do not let a web page read their calendar links. Safari sends the request, then hides the answer. That block is called CORS. Home Board cannot turn it into a live sync by itself, and this screen will not pretend it did.</p><p><strong>Import the file.</strong> On a computer, open the secret link, save the .ics file, then use Import file on this card. Do that again whenever you want newer events. The file stays on this iPad.</p><p><strong>Or run your own proxy.</strong> Put its address in Settings. This iPad will ask that proxy for the feed. Do not send a secret link through a proxy you do not control. A public CORS proxy would be handing out the calendar password.</p><p>Events from a feed stay read-only. Add iPad-only events on This iPad, or change the source calendar and refresh.</p></div>';
    }
    if (cal.lastError === "offline") return '<div class="error-block"><h3>Offline</h3><p>This iPad is not on the network, so the feed was not refreshed. The last saved copy is still here.</p></div>';
    if (cal.lastError === "proxy") return '<div class="error-block"><h3>Proxy did not fetch the feed</h3><p>' + esc(cal.lastErrorDetail || "The proxy request failed.") + " A direct browser fetch of Google or iCloud is still blocked.</p></div>";
    if (cal.lastError) return '<div class="error-block"><p>' + esc(cal.lastError) + "</p></div>";
    return "";
  }

  function renderCalendars() {
    var html = sheetHead("Calendars");
    html += "<p>Feeds are read-only copies. Home Board keeps them on this iPad and does not change Google Calendar or iCloud.</p>";
    state.data.calendars.forEach(function (cal) {
      html += '<article class="cal-card' + (cal.enabled === false ? " is-off" : "") + '" data-cal="' + esc(cal.id) + '"><h3>' + esc(cal.name) + (cal.isDemo ? " · Sample" : "") + "</h3>";
      html += "<p>" + esc(cal.source === "local" ? "Events added on this iPad." : cal.source === "file" ? "Imported from a file. It does not update on its own." : cal.source === "google-api" ? "Copied from Google Calendar with a short-lived browser sign-in." : "Address saved on this iPad.") + "</p>";
      if (cal.url) html += "<p>" + esc(redactUrl(cal.url)) + "</p>";
      if (cal.lastStatus) html += "<p>" + esc(cal.lastStatus) + "</p>";
      if (cal.lastFetched) html += '<p class="today-empty">Updated ' + esc(formatTime(new Date(cal.lastFetched))) + " · " + esc(shortDate(ymd(new Date(cal.lastFetched)))) + "</p>";
      html += renderCalError(cal);
      html += '<div class="field"><label class="lbl">Person</label>' + selectHtml("", "person", cal.personId, personOptions("Unassigned"), "", 'data-action="cal-person" data-id="' + esc(cal.id) + '"') + "</div>";
      html += '<button type="button" class="btn" data-action="refresh-cal" data-id="' + esc(cal.id) + '">Refresh</button>';
      html += '<label class="btn file-label">Import file<input class="file-input" type="file" accept=".ics,text/calendar,text/plain" data-action="import-file" data-id="' + esc(cal.id) + '"></label>';
      html += '<button type="button" class="btn" data-action="toggle-cal" data-id="' + esc(cal.id) + '">' + (cal.enabled === false ? "Show" : "Hide") + "</button>";
      if (cal.source !== "local" || cal.isDemo) html += '<button type="button" class="btn" data-action="confirm-delete-cal" data-id="' + esc(cal.id) + '">Remove</button>';
      if (state.editUrlId === cal.id) {
        html += '<form data-action="save-cal-url" data-id="' + esc(cal.id) + '"><div class="field"><label class="lbl">Replace address</label><input name="url" type="url" autocomplete="off" spellcheck="false" value="' + esc(cal.url) + '"></div><button class="btn white" type="submit">Save address</button></form>';
      } else if (cal.source !== "local" && cal.source !== "google-api") {
        html += '<button type="button" class="btn" data-action="edit-url" data-id="' + esc(cal.id) + '">Replace link</button>';
      }
      html += "</article>";
    });
    html += "<h3>Add a calendar</h3>";
    html += '<form id="add-cal" data-action="add-calendar"><div class="field"><label class="lbl" for="cal-name">Name</label><input id="cal-name" name="name" type="text" maxlength="60" value="' + esc(state.addCal.name) + '"></div>';
    html += '<div class="field"><label class="lbl" for="cal-person">Person</label>' + selectHtml("cal-person", "personId", state.addCal.personId, personOptions("Unassigned")) + "</div>";
    html += '<div class="field"><label class="lbl" for="cal-url">Secret or public feed address</label><input id="cal-url" name="url" type="url" autocomplete="off" spellcheck="false" placeholder="https:// or webcal://" value="' + esc(state.addCal.url) + '"></div>';
    html += '<button class="btn white" type="submit">Add calendar</button></form>';
    html += '<button type="button" class="btn" data-action="load-sample">Load bundled sample file</button>';
    html += '<button type="button" class="btn" data-action="refresh-due">Refresh feeds</button>';
    html += renderSetup();
    html += "</div></div>";
    return html;
  }

  function renderSetup() {
    return '<h3>Google Calendar</h3><ol class="steps">' +
      '<li><span class="n">1</span>Safari cannot read a Google calendar link directly. The calendar host sends no CORS header.</li>' +
      '<li><span class="n">2</span>On a computer, open calendar.google.com, Settings, then the calendar.</li>' +
      '<li><span class="n">3</span>Copy Secret address in iCal format. It contains /private- and ends in .ics.</li>' +
      '<li><span class="n">4</span>Paste it above, or import the downloaded .ics file. Treat the address like a password.</li>' +
      '<li><span class="n">5</span>A Google sign-in can copy events for about an hour if you add a Client ID in Settings. That is not the Calendar app on this iPad, and the sign-in expires.</li></ol>' +
      '<h3>Apple Calendar (iCloud)</h3><ol class="steps">' +
      '<li><span class="n">1</span>Apple Calendar has no public web API. Private iCloud calendars use CalDAV, which Safari cannot call.</li>' +
      '<li><span class="n">2</span>A public calendar can be subscribed to: turn on Public Calendar and paste the webcal link.</li>' +
      '<li><span class="n">3</span>Home Board can also export its own events as an .ics file that the Calendar app can open. That is a one-way copy, not a live sync.</li></ol>' +
      "<h3>If the fetch is blocked</h3><p>That is the normal result in Safari. Use Import file, or a proxy you run at home (Settings). The README next to this app explains HTTPS hosting and the optional proxy.</p>";
  }

  function renderSettingsPage() {
    var draft = state.settingsDraft || settingsDraftFromPrefs();
    var html = '<div class="settings-page panel-scroll" data-scroll><h2>Settings</h2>';
    html += "<h3>Family</h3>";
    html += '<div class="field"><label class="lbl" for="family-name">Family name</label><input id="family-name" form="settings-form" name="familyName" type="text" maxlength="40" value="' + esc(draft.familyName || "") + '"></div>';
    html += "<h3>Weather</h3><p>Weather comes from Open-Meteo, which a static page can read without a secret key. If the iPad is offline, the last reading stays, or the weather hides.</p>";
    html += '<div class="form-row"><div class="field half"><label class="lbl" for="weather-place">Town or city</label><input id="weather-place" form="settings-form" name="weatherPlace" type="text" maxlength="80" value="' + esc(draft.weatherPlace || "") + '"></div>';
    html += '<div class="field half"><label class="lbl">Units</label>' + selectHtml("", "weatherUnit", draft.weatherUnit, [{ value: "fahrenheit", label: "Fahrenheit" }, { value: "celsius", label: "Celsius" }], "", 'form="settings-form"') + "</div></div>";
    html += '<h3>People</h3><p>Colors mark whose event, task, or reward column it is. The rest of the board stays cream and warm charcoal.</p>';
    state.data.people.forEach(function (p) {
      html += '<div class="person-row"><i class="swatch" style="background:' + safeColor(p.color) + '"></i><span>' + esc(p.name) + (p.isDemo ? " · Sample" : "") + " · " + (p.stars || 0) + ' stars</span><button type="button" class="btn" data-action="confirm-delete-person" data-id="' + esc(p.id) + '">Remove</button></div><div class="people-picks">';
      PALETTE.forEach(function (color) {
        html += '<button type="button" class="chip' + (safeColor(p.color).toLowerCase() === color.toLowerCase() ? " on" : "") + '" data-action="person-color" data-id="' + esc(p.id) + '" data-color="' + color + '" aria-label="' + esc(p.name + " color " + color) + '"><i class="swatch" style="background:' + color + '"></i></button>';
      });
      html += "</div>";
    });
    html += '<form id="person-form" class="inline-form" data-action="add-person"><input name="name" type="text" maxlength="40" placeholder="Name" aria-label="Person name" value="' + esc(state.newPersonName) + '">';
    PALETTE.forEach(function (color) {
      html += '<button type="button" class="chip' + (state.newPersonColor === color ? " on" : "") + '" data-action="pick-color" data-color="' + color + '" aria-label="Color ' + color + '"><i class="swatch" style="background:' + color + '"></i></button>';
    });
    html += '<button class="btn white" type="submit">Add person</button></form>';
    html += '<form id="settings-form" data-action="save-settings"><h3>Display</h3><div class="form-row">';
    html += '<div class="field half"><label class="lbl">Week starts</label>' + selectHtml("", "weekStart", draft.weekStart, [{ value: "0", label: "Sunday" }, { value: "1", label: "Monday" }]) + "</div>";
    html += '<div class="field half"><label class="lbl">Feed refresh</label>' + selectHtml("", "refreshMinutes", draft.refreshMinutes, [{ value: "15", label: "Every 15 minutes" }, { value: "30", label: "Every 30 minutes" }, { value: "60", label: "Every hour" }]) + "</div></div>";
    html += '<div class="form-row"><div class="field half"><label class="lbl">Clock seconds</label>' + selectHtml("", "showSeconds", draft.showSeconds, [{ value: "yes", label: "Show seconds" }, { value: "no", label: "Hide seconds" }]) + "</div></div>";
    html += '<h3>Optional proxy</h3><p>Leave this empty unless you run the proxy in tools/serve.py. If set, a blocked feed is requested again as this prefix plus the feed address. Example: http://192.168.1.20:8080/fetch?token=YOUR-TOKEN&amp;url=</p>';
    html += '<div class="field"><label class="lbl" for="proxy">Proxy prefix</label><input id="proxy" name="proxyPrefix" type="text" autocomplete="off" spellcheck="false" value="' + esc(draft.proxyPrefix || "") + '"></div>';
    html += "<h3>Google Calendar sign-in</h3><p>This is optional. A static page cannot keep a Google login. If you create an OAuth client ID, Home Board can copy events while the short-lived token lasts. The token is kept in memory only. Leave this empty to keep using the secret iCal address or an imported file.</p>";
    html += '<div class="field"><label class="lbl" for="google-client">Google OAuth client ID</label><input id="google-client" name="googleClientId" type="text" autocomplete="off" spellcheck="false" value="' + esc(draft.googleClientId || "") + '"></div>';
    html += '<button class="btn white" type="submit">Save settings</button></form>';
    html += '<button type="button" class="btn" data-action="google-connect">Connect Google Calendar</button>';
    if (state.googleStatus) html += "<p>" + esc(state.googleStatus) + "</p>";
    html += "<h3>Apple Calendar</h3><p>Home Board cannot open the Calendar app's private store. You can export this iPad's events as a file the Calendar app can import, or subscribe with a public or secret iCal link.</p>";
    html += '<button type="button" class="btn" data-action="export-ics">Export events for Calendar</button>';
    html += '<button type="button" class="btn" data-action="open-calendars">Manage calendar feeds</button>';
    html += "<h3>Apple Notes</h3><p>Apple Notes has no public API. Home Board can send a checklist through the iPad Share Sheet, paste a note, or import from a Shortcut. It cannot sync with Notes.</p>";
    html += '<button type="button" class="btn" data-action="open-notes">Apple Notes</button>';
    html += "<h3>Apple Reminders</h3><p>Apple Reminders has no public web API. Automatic two-way sync would require a native iPad app. Home Board can share tasks, export a VTODO file, paste reminders, or import from a Shortcut.</p>";
    html += '<button type="button" class="btn" data-action="open-reminders">Apple Reminders</button>';
    html += renderIftttSettings();
    html += "<h3>On the counter</h3><p>Add to Home Screen from Safari's share menu, then open that icon. Set Auto-Lock to Never if the iPad should stay awake. Wake Lock, when this browser has it, is only a hint and drops when you leave the page.</p>";
    html += '<button type="button" class="btn" data-action="wake">Keep display on</button>';
    if (state.wakeMessage) html += "<p>" + esc(state.wakeMessage) + "</p>";
    html += "<h3>Backup</h3><p>The backup is a JSON file of this iPad's board. It includes calendar links, which work like passwords. Store the file privately. On an iPad, the download may open in a new tab; use the share sheet to save it.</p>";
    html += '<button type="button" class="btn" data-action="export-backup">Download backup</button>';
    html += '<label class="btn file-label">Restore backup<input id="backup-file" class="file-input" type="file" accept="application/json,.json"></label>';
    if (hasDemo()) html += '<h3>Sample</h3><button type="button" class="btn" data-action="confirm-clear-demo">Clear sample data</button>';
    html += "<h3>This browser</h3><ul class=\"feature-list\">" + featureLines().map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("") + "</ul></div>";
    return html;
  }

  function settingsDraftFromPrefs() {
    return {
      weekStart: String(prefs().weekStart),
      refreshMinutes: String(prefs().refreshMinutes),
      showSeconds: prefs().showSeconds ? "yes" : "no",
      proxyPrefix: prefs().proxyPrefix || "",
      familyName: prefs().familyName || "Home Board",
      weatherPlace: prefs().weatherPlace || "",
      weatherUnit: prefs().weatherUnit || "fahrenheit",
      idlePhotos: prefs().idlePhotos ? "yes" : "no",
      idleMinutes: String(prefs().idleMinutes || 5),
      googleClientId: prefs().googleClientId || "",
      iftttMakerKey: prefs().iftttMakerKey || ""
    };
  }

  function featureLines() {
    var lines = [window.HomeBoardSync && HomeBoardSync.enabled() ? "Shared board sync is on. Edits appear on the other signed-in devices within a few seconds." : ("Saved with " + window.HomeBoardDB.driver() + " on this device.")];
    if (window.isSecureContext === false) lines.push("This address is not HTTPS, so the offline app shell may not install. Events can still be saved.");
    else if (!("serviceWorker" in navigator)) lines.push("This browser has no service worker, so the shell will not cache for offline use.");
    else lines.push("Offline caching is available. The shell can open without a network after it has loaded once.");
    if (!("wakeLock" in navigator)) lines.push("This browser cannot keep the screen awake. Use the iPad Auto-Lock setting.");
    else lines.push("Display lock is available after you tap Keep display on.");
    lines.push("There is no account. Anyone who can open this iPad can see the board.");
    lines.push("Google and iCloud calendar links stay blocked in Safari unless you import a file or use your own proxy.");
    return lines;
  }

  function renderIdle() {
    return "";
  }

  function renderApp() {
    var body = '<div class="board" id="main">' + renderSection() + "</div>";
    return renderNav() + '<div class="workspace">' + renderNotes() + renderHeader() + '<div class="stage">' + body + "</div>" + renderFab() + "</div>" + renderSheet();
  }

  function readForm(form) {
    var data = {};
    var i, el;
    if (!form || !form.elements) return data;
    for (i = 0; i < form.elements.length; i++) {
      el = form.elements[i];
      if (!el.name || el.type === "submit" || el.type === "file") continue;
      data[el.name] = el.type === "checkbox" ? (el.checked ? "yes" : "no") : el.value;
    }
    return data;
  }

  function captureAll() {
    var eventForm = document.getElementById("event-form");
    var todoForm = document.getElementById("todo-form");
    var addForm = document.getElementById("add-cal");
    var settingsForm = document.getElementById("settings-form");
    var personForm = document.getElementById("person-form");
    var choreForm = document.getElementById("chore-form");
    var rewardForm = document.getElementById("reward-form");
    var recipeForm = document.getElementById("recipe-form");
    var mealForm = document.getElementById("meal-form");
    if (eventForm && state.sheet && state.sheet.type === "event") state.sheet.fields = readForm(eventForm);
    if (todoForm && state.sheet && state.sheet.type === "todo") state.sheet.fields = readForm(todoForm);
    if (choreForm && state.sheet && state.sheet.type === "chore") state.sheet.fields = readForm(choreForm);
    if (rewardForm && state.sheet && state.sheet.type === "reward") state.sheet.fields = readForm(rewardForm);
    if (recipeForm && state.sheet && state.sheet.type === "recipe") state.sheet.fields = readForm(recipeForm);
    if (mealForm && state.sheet && state.sheet.type === "meal") state.sheet.fields = readForm(mealForm);
    if (addForm) state.addCal = readForm(addForm);
    if (state.settingsDraft) {
      var next = {};
      var key;
      if (settingsForm) {
        next = readForm(settingsForm);
        for (key in next) if (Object.prototype.hasOwnProperty.call(next, key)) state.settingsDraft[key] = next[key];
      }
      var family = document.getElementById("family-name");
      var place = document.getElementById("weather-place");
      var unit = document.querySelector('select[name="weatherUnit"]');
      if (family) state.settingsDraft.familyName = family.value;
      if (place) state.settingsDraft.weatherPlace = place.value;
      if (unit) state.settingsDraft.weatherUnit = unit.value;
    }
    if (personForm && personForm.elements.name) state.newPersonName = personForm.elements.name.value;
    var drafts = document.querySelectorAll("form[data-action='add-list-item']");
    var i;
    for (i = 0; i < drafts.length; i++) {
      if (drafts[i].elements.title) state.listDrafts[drafts[i].getAttribute("data-id")] = drafts[i].elements.title.value;
    }
  }

  function fillPhotos() {
    var imgs = document.querySelectorAll("img[data-photo]");
    var i;
    for (i = 0; i < imgs.length; i++) {
      (function (img) {
        var id = img.getAttribute("data-photo");
        if (state.photoUrls[id]) {
          img.src = state.photoUrls[id];
          return;
        }
        window.HomeBoardDB.photoGet(id).then(function (blob) {
          if (!blob) return;
          state.photoUrls[id] = URL.createObjectURL(blob);
          img.src = state.photoUrls[id];
        });
      })(imgs[i]);
    }
  }

  function paint() {
    var view, key, prev, restore, next, boot, overlayEl, overlayTop, nextOverlay, reveal;
    if (!state.data) return;
    captureAll();
    view = section() + "|" + prefs().view;
    key = view + "|" + state.anchor;
    prev = document.querySelector("[data-scroll]");
    restore = prev && state.paintKey === key ? prev.scrollTop : null;
    overlayEl = document.querySelector(".overlay");
    overlayTop = overlayEl ? overlayEl.scrollTop : 0;
    state.paintKey = key;
    root.innerHTML = renderApp();
    root.setAttribute("data-view", prefs().view);
    root.setAttribute("data-section", section());
    next = document.querySelector("[data-scroll]");
    if (next) {
      if (restore === null && section() === "calendar" && prefs().view === "week") next.scrollTop = 7 * HOUR;
      else if (restore !== null) next.scrollTop = restore;
    }
    nextOverlay = document.querySelector(".overlay");
    if (nextOverlay && overlayTop) nextOverlay.scrollTop = overlayTop;
    if (state.revealId) {
      reveal = document.querySelector('[data-cal="' + state.revealId + '"]');
      if (reveal && reveal.scrollIntoView) reveal.scrollIntoView();
      state.revealId = "";
    }
    boot = document.getElementById("boot-error");
    if (boot) boot.hidden = true;
    if (state.focusSheet) {
      var first = document.querySelector("#event-form input, #todo-form input, #chore-form input, #recipe-form input");
      if (first) first.focus();
      state.focusSheet = false;
    }
    fillPhotos();
  }

  function requestPaint() {
    if (state.sheet) {
      state.pendingPaint = true;
      return;
    }
    paint();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      window.HomeBoardDB.save(state.data);
      if (window.HomeBoardSync) {
        HomeBoardSync.push(state.data, {
          onStatus: function (info) { state.syncStatus = info; }
        });
      }
    }, 200);
  }

  function applyRemoteBoard(remote, meta) {
    var next;
    if (!remote) return;
    next = Model.normalizeData(remote);
    if (state.data) next = HomeBoardSync.keepLocalUi(state.data, next);
    state.data = next;
    window.HomeBoardDB.save(state.data);
    if (window.HomeBoardSync) HomeBoardSync.markClean();
    if (!state.sheet) paint();
  }

  function startSharedSync() {
    if (!window.HomeBoardSync) return;
    HomeBoardSync.start({
      onRemote: applyRemoteBoard,
      onStatus: function (info) { state.syncStatus = info; }
    });
  }

  function renderIftttSettings() {
    var status = state.syncStatus || {};
    var origin = "";
    var html = "<h3>IFTTT Webhooks</h3>";
    try { origin = location.origin; } catch (err) { origin = ""; }
    html += "<p>IFTTT can add reminders, list items, and calendar events to the shared board. Each request needs the webhook token from the app Secrets card. Safari still cannot sync Apple Reminders by itself.</p>";
    if (!window.HomeBoardSync || !HomeBoardSync.enabled()) {
      html += "<p>Shared sync is off. Open Home Board from the Node server or the published app to use webhooks.</p>";
    } else if (status.webhookConfigured) {
      html += "<p>Webhook token is configured. IFTTT can call the endpoints below.</p>";
    } else {
      html += "<p>Webhook token is not configured yet. Copy IFTTT_WEBHOOK_TOKEN from the Secrets card after publish, or set it on the Node server.</p>";
    }
    html += "<p>POST <code>" + esc(origin + "/api/webhooks/ifttt/reminders") + "</code></p>";
    html += "<pre class=\"payload\">{ \"title\": \"Milk\", \"list\": \"Grocery\", \"completed\": false, \"assignee\": \"Paul\", \"notes\": \"\", \"dueDate\": \"\" }</pre>";
    html += "<p>POST <code>" + esc(origin + "/api/webhooks/ifttt/calendar") + "</code></p>";
    html += "<pre class=\"payload\">{ \"title\": \"Dentist\", \"start\": \"2026-12-26T14:00:00\", \"end\": \"2026-12-26T15:00:00\", \"allDay\": false, \"calendar\": \"Family\", \"member\": \"Jordan\", \"location\": \"Clinic\" }</pre>";
    html += "<p>POST <code>" + esc(origin + "/api/webhooks/ifttt/lists") + "</code></p>";
    html += "<pre class=\"payload\">{ \"list\": \"Grocery List\", \"item\": \"Milk\", \"checked\": false }</pre>";
    html += "<p>Send the token as <code>?token=</code>, <code>X-Webhook-Token</code>, or <code>Authorization: Bearer</code>.</p>";
    html += '<div class="field"><label class="lbl" for="ifttt-maker">Optional IFTTT Maker Webhooks key</label><input id="ifttt-maker" name="iftttMakerKey" type="password" autocomplete="off" spellcheck="false" value="' + esc((state.settingsDraft && state.settingsDraft.iftttMakerKey) || prefs().iftttMakerKey || "") + '"></div>';
    html += "<p>Leave the Maker key empty unless Home Board should later trigger IFTTT. Get it from the IFTTT Webhooks service documentation page.</p>";
    return html;
  }

  function refreshSyncStatus() {
    var req;
    if (!window.XMLHttpRequest) return;
    req = new XMLHttpRequest();
    req.open("GET", "/api/sync-status", true);
    req.onreadystatechange = function () {
      var payload;
      if (req.readyState !== 4 || req.status !== 200) return;
      try { payload = JSON.parse(req.responseText); } catch (err) { return; }
      state.syncStatus = payload;
      if (section() === "settings" && !state.sheet) paint();
    };
    req.send(null);
  }

  function setFlash(text) {
    var token;
    state.flash = text;
    flashToken += 1;
    token = flashToken;
    setTimeout(function () {
      var el;
      if (token !== flashToken) return;
      state.flash = "";
      el = document.querySelector(".flash");
      if (el) el.textContent = "";
    }, 5000);
  }

  function updateClock() {
    var clock, timeEl, suffixEl, dateEl;
    if (!state.data) return;
    clock = formatClock(state.now);
    timeEl = document.getElementById("clock-time");
    suffixEl = document.getElementById("clock-suffix");
    dateEl = document.getElementById("clock-date");
    if (timeEl) timeEl.textContent = clock.core.replace(/^0/, "") + " " + clock.ap;
    if (suffixEl) suffixEl.textContent = clock.ap;
    if (dateEl) dateEl.textContent = DAYS[state.now.getDay()] + " " + state.now.getDate() + " " + MONTHS[state.now.getMonth()];
    timeEl = document.getElementById("sleep-clock");
    dateEl = document.getElementById("sleep-date");
    if (timeEl) timeEl.textContent = clock.core.replace(/^0/, "") + " " + clock.ap;
    if (dateEl) dateEl.textContent = DAYS[state.now.getDay()] + ", " + MONTHS[state.now.getMonth()] + " " + state.now.getDate();
    timeEl = document.getElementById("timer-readout");
    if (timeEl) {
      var left = state.timer.running ? Math.max(0, Math.round((state.timer.endsAt - Date.now()) / 1000)) : state.timer.left;
      timeEl.textContent = formatTimer(left);
    }
  }

  function updateNowLine() {
    var line = document.querySelector(".now-line");
    if (!line) return;
    line.style.top = ((state.now.getHours() + state.now.getMinutes() / 60 + state.now.getSeconds() / 3600) * HOUR) + "px";
  }

  function showBoot(msg) {
    var el = document.getElementById("boot-error");
    if (!el) return;
    el.hidden = false;
    el.textContent = msg;
  }

  function hashSection() {
    var v = String(location.hash || "").replace("#", "");
    if (v === "chores") return "tasks";
    if (v === "meals" || v === "recipes" || v === "photos" || v === "sleep") return "home";
    if (Model.CAL_VIEWS[v]) return "calendar";
    return Model.SECTIONS[v] ? v : "";
  }

  function setSection(name) {
    if (name === "chores") name = "tasks";
    if (name === "meals" || name === "recipes" || name === "photos" || name === "sleep") name = "home";
    if (!Model.SECTIONS[name]) name = "home";
    prefs().section = name;
    state.fabOpen = false;
    state.listMenuId = "";
    if (name === "settings") {
      state.settingsDraft = settingsDraftFromPrefs();
      refreshSyncStatus();
    }
    scheduleSave();
    if (location.hash !== "#" + name) location.hash = name;
    paint();
  }

  function setView(v) {
    prefs().view = v;
    prefs().section = "calendar";
    scheduleSave();
    paint();
  }

  function step(dir) {
    var view = section() === "home" || (section() === "tasks" && prefs().taskView === "week") ? "week" : prefs().view;
    var d = anchorDate();
    if (section() === "tasks" && prefs().taskView !== "week") view = "day";
    if (view === "month") setAnchor(addMonths(d, dir));
    else if (view === "week" || view === "agenda" || section() === "home") setAnchor(addDays(d, 7 * dir));
    else setAnchor(addDays(d, dir));
    paint();
  }

  function openEventForm(eventId, extras) {
    var ev = eventId ? eventById(eventId) : null;
    var people = [];
    if (ev && ev.source !== "local") {
      state.sheet = { type: "feed", eventId: ev.id, peopleIds: peopleOf(ev).slice(), wall: extras && extras.wall || "" };
      state.focusSheet = false;
      paint();
      return;
    }
    if (ev) people = (ev.peopleIds || []).slice();
    else if (prefs().personFilter !== "all") people = [prefs().personFilter];
    state.sheet = {
      type: "event",
      eventId: ev ? ev.id : "",
      peopleIds: people,
      fields: null,
      wall: extras && extras.wall || "",
      error: ""
    };
    if (extras && extras.date) state.sheet.fields = { date: extras.date, startTime: pad(extras.hour) + ":00", endTime: pad(Math.min(23, extras.hour + 1)) + ":00", allDay: "no" };
    state.focusSheet = true;
    paint();
  }

  function parseHM(value) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(value || "");
    if (!m) return null;
    var h = +m[1];
    var min = +m[2];
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }

  function buildRule(kind, start, untilValue) {
    var until = null;
    var p, wd, rule;
    if (!kind || kind === "none") return null;
    if (untilValue) {
      p = parseYMD(untilValue);
      if (p) until = { y: p.y, m: p.m, d: p.d, hh: 0, mm: 0, ss: 0, allDay: true, utc: false, tzid: null };
    }
    wd = new Date(start.y, start.m - 1, start.d).getDay();
    rule = { freq: "WEEKLY", interval: 1, count: null, until: until, byday: [], bymonth: [], bymonthday: [], bysetpos: [], wkst: 1, partial: false };
    if (kind === "daily") rule.freq = "DAILY";
    else if (kind === "weekdays") rule.byday = [1, 2, 3, 4, 5].map(function (day) { return { n: 0, day: day }; });
    else if (kind === "weekly") rule.byday = [{ n: 0, day: wd }];
    else if (kind === "monthly") { rule.freq = "MONTHLY"; rule.bymonthday = [start.d]; }
    else if (kind === "yearly") rule.freq = "YEARLY";
    return rule;
  }

  function saveEventForm() {
    var f = state.sheet.fields || {};
    var title = String(f.title || "").replace(/^\s+|\s+$/g, "");
    var date = parseYMD(f.date);
    var existing = state.sheet.eventId ? eventById(state.sheet.eventId) : null;
    var allDay = f.allDay === "yes";
    var startMin, endMin, durationMs, durationDays, endDate, startParts, ev;
    if (!title) { state.sheet.error = "Add a title."; paint(); return; }
    if (!date) { state.sheet.error = "Choose a date."; paint(); return; }
    if (allDay) {
      endDate = parseYMD(f.endDate || f.date);
      if (!endDate) endDate = date;
      durationDays = daysBetween(date, endDate) + 1;
      if (durationDays < 1) { state.sheet.error = "The end date is before the start."; paint(); return; }
      durationMs = 0;
      startParts = { y: date.y, m: date.m, d: date.d, hh: 0, mm: 0, ss: 0, allDay: true, utc: false, tzid: null };
    } else {
      startMin = parseHM(f.startTime);
      endMin = parseHM(f.endTime);
      if (startMin === null || endMin === null) { state.sheet.error = "Set a start and end time."; paint(); return; }
      if (endMin === startMin) { state.sheet.error = "The end time has to be after the start. An earlier end means the next morning."; paint(); return; }
      durationMs = (endMin > startMin ? endMin - startMin : endMin + 1440 - startMin) * 60000;
      durationDays = 1;
      startParts = { y: date.y, m: date.m, d: date.d, hh: Math.floor(startMin / 60), mm: startMin % 60, ss: 0, allDay: false, utc: false, tzid: null };
    }
    if (f.until && f.repeat && f.repeat !== "none" && f.until < f.date) {
      state.sheet.error = "The repeat end is before the start.";
      paint();
      return;
    }
    ev = existing || {
      id: uid("event"),
      uid: uid("event") + "@homeboard",
      source: "local",
      isDemo: false,
      status: "CONFIRMED",
      utc: false,
      tzid: null,
      exdates: [],
      rdates: [],
      recurrenceId: null,
      overrides: [],
      partialRule: false,
      unresolvedTz: false,
      explicitDuration: false
    };
    ev.summary = title;
    ev.description = f.notes || "";
    ev.location = f.location || "";
    ev.calendarId = f.calendarId || defaultCalendarId();
    ev.allDay = allDay;
    ev.start = startParts;
    ev.durationMs = durationMs;
    ev.durationDays = allDay ? durationDays : 1;
    ev.rrule = buildRule(f.repeat, startParts, f.until);
    ev.peopleIds = (state.sheet.peopleIds || []).slice();
    ev.end = null;
    if (!existing) state.data.events.push(ev);
    state.sheet = null;
    setFlash(existing ? "Event saved on this iPad." : "Event added on this iPad.");
    scheduleSave();
    paint();
  }

  function saveTodoForm() {
    var f = state.sheet.fields || {};
    var title = String(f.title || "").replace(/^\s+|\s+$/g, "");
    var existing = state.sheet.id ? todoById(state.sheet.id) : null;
    var todo;
    if (!title) { state.sheet.error = "Add a title."; paint(); return; }
    todo = existing || { id: uid("todo"), done: false, isDemo: false };
    todo.title = title;
    todo.notes = f.notes || "";
    todo.listId = f.listId || prefs().activeListId;
    todo.groupId = f.groupId || "";
    todo.personId = f.personId || "";
    todo.due = f.due || "";
    todo.repeat = f.repeat || "";
    if (todo.repeat && !todo.due) todo.due = ymd(state.now);
    if (!existing) state.data.todos.push(todo);
    state.sheet = null;
    setFlash("Saved.");
    scheduleSave();
    paint();
  }

  function advanceDue(value, repeat) {
    var p = parseYMD(value);
    var dt, monthIndex, year, month, dim, day;
    if (!p) return value;
    if (repeat === "weekly") return ymd(addDays(new Date(p.y, p.m - 1, p.d), 7));
    if (repeat === "monthly") {
      monthIndex = p.m;
      year = p.y + Math.floor(monthIndex / 12);
      month = monthIndex % 12;
      dim = new Date(year, month + 1, 0).getDate();
      day = Math.min(p.d, dim);
      return ymd(new Date(year, month, day));
    }
    dt = addDays(new Date(p.y, p.m - 1, p.d), 1);
    return ymd(dt);
  }

  function nextDue(value, repeat) {
    var today = ymd(state.now);
    var cursor = advanceDue(value || today, repeat);
    var guard = 0;
    while (cursor <= today && guard < 400) {
      cursor = advanceDue(cursor, repeat);
      guard += 1;
    }
    return cursor;
  }

  function toggleTodo(id) {
    var todo = todoById(id);
    if (!todo) return;
    if (todo.repeat) {
      todo.due = nextDue(todo.due || ymd(state.now), todo.repeat);
      todo.done = false;
      setFlash("Checked. Next due " + shortDate(todo.due) + ".");
    } else {
      todo.done = !todo.done;
      setFlash(todo.done ? "Checked." : "Reopened.");
    }
    scheduleSave();
    paint();
  }

  function toggleChoreDay(id, date) {
    var chore = choreById(id);
    var person, key, on;
    if (!chore) return;
    key = date || ymd(state.now);
    if ((chore.days || []).indexOf(parseDate(key).getDay()) === -1) return;
    on = !chore.completions[key];
    if (on) chore.completions[key] = true;
    else delete chore.completions[key];
    person = personById(chore.personId);
    if (person) {
      person.stars = Math.max(0, (person.stars || 0) + (on ? (chore.stars || 1) : -(chore.stars || 1)));
      setFlash(on ? "Checked. Stars added." : "Unchecked. Stars removed.");
    } else setFlash(on ? "Checked." : "Unchecked.");
    scheduleSave();
    paint();
  }

  function redeemReward(rewardId, personId) {
    var reward = rewardById(rewardId);
    var person = personById(personId);
    var rec;
    if (!reward || !person) return;
    if ((person.stars || 0) < (reward.stars || 0)) {
      setFlash(person.name + " needs " + reward.stars + " stars for " + reward.title + ".");
      paint();
      return;
    }
    person.stars -= reward.stars;
    rec = { id: uid("redeem"), personId: person.id, rewardId: reward.id, title: reward.title, stars: reward.stars, at: Date.now(), undone: false };
    state.data.redemptions.push(rec);
    state.sheet = { type: "redeemed", id: rec.id };
    scheduleSave();
    paint();
  }

  function unredeem(id) {
    var rec = redemptionById(id);
    var person;
    if (!rec || rec.undone) return;
    person = personById(rec.personId);
    if (person) person.stars = (person.stars || 0) + rec.stars;
    rec.undone = true;
    setFlash("Reward put back. Stars restored.");
    scheduleSave();
    paint();
  }

  function groceryTarget() {
    var list = groceryList();
    if (list) return list;
    list = makeList("Grocery", false);
    state.data.lists.unshift(list);
    return list;
  }

  function sendRecipeToGrocery(id) {
    var recipe = recipeById(id);
    var list = groceryTarget();
    var added = 0;
    if (!recipe) return;
    (recipe.ingredients || []).forEach(function (line) {
      var title = String(line || "").replace(/^\s+|\s+$/g, "");
      if (!title) return;
      state.data.todos.push({
        id: uid("todo"),
        listId: list.id,
        title: title,
        notes: recipe.title,
        done: false,
        personId: "",
        due: "",
        repeat: "",
        groupId: "",
        isDemo: false
      });
      added++;
    });
    setFlash(added ? "Added " + added + " ingredients to " + list.name + "." : "That recipe has no ingredients.");
    scheduleSave();
    paint();
  }

  function listText(list) {
    var items = state.data.todos.filter(function (t) { return t.listId === list.id; }).map(function (t) {
      return { title: t.title, done: !!t.done };
    });
    return Model.formatChecklist(list.name, items);
  }

  function reminderText(personId) {
    var person = personById(personId);
    var title = person ? person.name + " tasks" : "Up for Grabs";
    var today = ymd(state.now);
    var items = state.data.chores.filter(function (c) {
      return String(c.personId || "") === String(personId || "");
    }).map(function (c) {
      return { title: c.title, done: Model.choreDoneOn(c, today) };
    });
    return Model.formatChecklist(title, items);
  }

  function selectedNotesListId() {
    var sel = document.getElementById("notes-list");
    if (sel && sel.value) return sel.value;
    if (state.sheet && state.sheet.listId) return state.sheet.listId;
    return prefs().activeListId;
  }

  function selectedReminderPersonId() {
    var sel = document.getElementById("reminder-person");
    if (sel) return sel.value || "";
    if (state.sheet && state.sheet.personId) return state.sheet.personId;
    return "";
  }

  function importNoteItems(listKey, text) {
    var list = Model.findList(state.data.lists, listKey);
    var items = Model.parseChecklist(text);
    var added = 0;
    var skipped = 0;
    if (!list) return { added: 0, skipped: 0, list: null };
    items.forEach(function (item) {
      var exists = state.data.todos.some(function (todo) {
        return todo.listId === list.id && Model.sameTitle(todo.title, item.title);
      });
      if (exists) {
        skipped += 1;
        return;
      }
      state.data.todos.push({
        id: uid("todo"),
        listId: list.id,
        title: item.title,
        notes: "",
        done: !!item.done,
        personId: "",
        due: "",
        repeat: "",
        groupId: "",
        isDemo: false
      });
      added += 1;
    });
    prefs().activeListId = list.id;
    return { added: added, skipped: skipped, list: list };
  }

  function importReminderItems(assignee, text) {
    var personId = Model.findPersonId(state.data.people, assignee);
    var items = Model.parseChecklist(text);
    var added = 0;
    var skipped = 0;
    var today = ymd(state.now);
    items.forEach(function (item) {
      var exists = state.data.chores.some(function (chore) {
        return String(chore.personId || "") === String(personId || "") && Model.sameTitle(chore.title, item.title);
      });
      var chore;
      if (exists) {
        skipped += 1;
        return;
      }
      chore = {
        id: uid("chore"),
        title: item.title,
        personId: personId,
        stars: 1,
        days: [0, 1, 2, 3, 4, 5, 6],
        completions: {},
        isDemo: false
      };
      if (item.done) chore.completions[today] = true;
      state.data.chores.push(chore);
      added += 1;
    });
    return { added: added, skipped: skipped, personId: personId };
  }

  function cleanImportUrl(sectionName) {
    var next = location.pathname + "#" + sectionName;
    if (window.history && history.replaceState) history.replaceState(null, "", next);
    else location.hash = sectionName;
  }

  function handleImportRoute() {
    var route = Model.parseImportRoute(location.hash, location.search);
    var result;
    if (!route) return false;
    if (route.kind === "note") {
      result = importNoteItems(route.list, route.text);
      prefs().section = "lists";
      cleanImportUrl("lists");
      setFlash(result.added ? "Imported " + result.added + " item" + (result.added === 1 ? "" : "s") + " from the Shortcut." : (result.skipped ? "Those list items were already here." : "The Shortcut did not include any list items."));
    } else {
      result = importReminderItems(route.assignee, route.text);
      prefs().section = "tasks";
      cleanImportUrl("tasks");
      setFlash(result.added ? "Imported " + result.added + " task" + (result.added === 1 ? "" : "s") + " from the Shortcut." : (result.skipped ? "Those tasks were already here." : "The Shortcut did not include any tasks."));
    }
    scheduleSave();
    return true;
  }

  function copyPlain(text, okMessage) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        setFlash(okMessage || "Copied.");
        paint();
      }).catch(function () {
        copyPlainFallback(text, okMessage);
      });
      return;
    }
    copyPlainFallback(text, okMessage);
  }

  function copyPlainFallback(text, okMessage) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "readonly");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    try {
      if (document.execCommand("copy")) setFlash(okMessage || "Copied.");
      else setFlash("This browser cannot copy that text.");
    } catch (err) {
      setFlash("This browser cannot copy that text.");
    }
    document.body.removeChild(area);
    paint();
  }

  function exportVtodo() {
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Home Board//EN", "CALSCALE:GREGORIAN"];
    var today = ymd(state.now);
    var stamp = new Date();
    var dtstamp = stamp.getUTCFullYear() + pad(stamp.getUTCMonth() + 1) + pad(stamp.getUTCDate()) + "T" + pad(stamp.getUTCHours()) + pad(stamp.getUTCMinutes()) + pad(stamp.getUTCSeconds()) + "Z";
    state.data.chores.forEach(function (chore) {
      var person = personById(chore.personId);
      lines.push("BEGIN:VTODO");
      lines.push("UID:" + (chore.id || uid("chore")) + "@homeboard");
      lines.push("DTSTAMP:" + dtstamp);
      lines.push("SUMMARY:" + icsEscape(chore.title));
      lines.push("STATUS:" + (Model.choreDoneOn(chore, today) ? "COMPLETED" : "NEEDS-ACTION"));
      if (person) lines.push("DESCRIPTION:" + icsEscape("Assigned to " + person.name));
      lines.push("END:VTODO");
    });
    lines.push("END:VCALENDAR");
    downloadBlob(new Blob([lines.join("\r\n")], { type: "text/calendar" }), "home-board-tasks.ics");
    setFlash("Tasks file ready. Open it to copy tasks into Reminders or Calendar. This does not keep the two in sync.");
    paint();
  }

  function shareText(title, text) {
    if (navigator.share) {
      navigator.share({ title: title, text: text }).catch(function (err) {
        if (err && err.name === "AbortError") return;
        copyPlain(text, "Copied. Paste it where you want.");
      });
      return;
    }
    copyPlain(text, "Copied. Paste it where you want.");
  }

  function downloadBlob(blob, name) {
    var a = document.createElement("a");
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function icsEscape(s) {
    return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  }

  function eventToIcs(ev) {
    var start = ev.start;
    var lines = ["BEGIN:VEVENT", "UID:" + (ev.uid || ev.id), "SUMMARY:" + icsEscape(ev.summary)];
    if (!start) return "";
    if (ev.allDay) {
      lines.push("DTSTART;VALUE=DATE:" + start.y + pad(start.m) + pad(start.d));
      var end = addDays(new Date(start.y, start.m - 1, start.d), ev.durationDays || 1);
      lines.push("DTEND;VALUE=DATE:" + end.getFullYear() + pad(end.getMonth() + 1) + pad(end.getDate()));
    } else {
      lines.push("DTSTART:" + start.y + pad(start.m) + pad(start.d) + "T" + pad(start.hh || 0) + pad(start.mm || 0) + "00");
      var endMs = new Date(start.y, start.m - 1, start.d, start.hh || 0, start.mm || 0).getTime() + (ev.durationMs || 3600000);
      var endD = new Date(endMs);
      lines.push("DTEND:" + endD.getFullYear() + pad(endD.getMonth() + 1) + pad(endD.getDate()) + "T" + pad(endD.getHours()) + pad(endD.getMinutes()) + "00");
    }
    if (ev.location) lines.push("LOCATION:" + icsEscape(ev.location));
    if (ev.description) lines.push("DESCRIPTION:" + icsEscape(ev.description));
    lines.push("END:VEVENT");
    return lines.join("\r\n");
  }

  function exportIcs(one) {
    var events = one ? [one] : state.data.events.filter(function (ev) { return ev.source === "local"; });
    var body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Home Board//EN", "CALSCALE:GREGORIAN"];
    events.forEach(function (ev) {
      var piece = eventToIcs(ev);
      if (piece) body.push(piece);
    });
    body.push("END:VCALENDAR");
    downloadBlob(new Blob([body.join("\r\n")], { type: "text/calendar" }), one ? "home-board-event.ics" : "home-board.ics");
    setFlash("Calendar file ready. Open it to add a copy to Apple Calendar. This does not keep the two in sync.");
    paint();
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1600;
        var w = img.width;
        var h = img.height;
        var scale = Math.min(1, max / Math.max(w, h));
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        if (canvas.toBlob) {
          canvas.toBlob(function (blob) { resolve(blob || file); }, "image/jpeg", 0.82);
        } else resolve(file);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("image"));
      };
      img.src = url;
    });
  }

  function addPhotos(input) {
    var files = input.files;
    var i, jobs = [];
    if (!files || !files.length) return;
    for (i = 0; i < files.length; i++) {
      (function (file) {
        jobs.push(compressImage(file).then(function (blob) {
          var photo = { id: uid("photo"), name: file.name || "Photo", addedAt: Date.now() };
          return window.HomeBoardDB.photoPut(photo.id, blob).then(function () {
            state.data.photos.push(photo);
          });
        }));
      })(files[i]);
    }
    Promise.all(jobs).then(function () {
      setFlash("Photos saved on this iPad.");
      scheduleSave();
      paint();
    }).catch(function () {
      setFlash("A photo could not be saved.");
      paint();
    });
  }

  function lookupWeather() {
    var place = String(prefs().weatherPlace || "").replace(/^\s+|\s+$/g, "");
    var unit = prefs().weatherUnit === "celsius" ? "celsius" : "fahrenheit";
    if (!place && (prefs().weatherLat == null || prefs().weatherLon == null)) {
      state.weather = null;
      return Promise.resolve();
    }
    if (navigator.onLine === false) {
      state.weather = prefs().weatherCache || null;
      return Promise.resolve();
    }
    var geo = Promise.resolve({ lat: prefs().weatherLat, lon: prefs().weatherLon, name: place });
    if (place) {
      geo = fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(place) + "&count=1", { cache: "no-store" }).then(function (res) {
        if (!res.ok) throw new Error("geo");
        return res.json();
      }).then(function (data) {
        var hit = data && data.results && data.results[0];
        if (!hit) throw new Error("nogeo");
        prefs().weatherLat = hit.latitude;
        prefs().weatherLon = hit.longitude;
        return { lat: hit.latitude, lon: hit.longitude, name: hit.name };
      });
    }
    return geo.then(function (loc) {
      return fetch("https://api.open-meteo.com/v1/forecast?latitude=" + loc.lat + "&longitude=" + loc.lon + "&current=temperature_2m,weather_code&temperature_unit=" + unit, { cache: "no-store" }).then(function (res) {
        if (!res.ok) throw new Error("wx");
        return res.json();
      }).then(function (data) {
        var cur = data && data.current;
        var info;
        if (!cur) throw new Error("wx");
        info = Model.weatherLabel(cur.weather_code);
        state.weather = { temp: cur.temperature_2m, code: cur.weather_code, icon: info.icon, label: info.label, at: Date.now() };
        prefs().weatherCache = state.weather;
        scheduleSave();
      });
    }).catch(function () {
      state.weather = prefs().weatherCache || null;
    });
  }

  function loadGis() {
    return new Promise(function (resolve, reject) {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        resolve();
        return;
      }
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("gis")); };
      document.head.appendChild(s);
    });
  }

  function googleFetch(path) {
    return fetch("https://www.googleapis.com/calendar/v3" + path, {
      headers: { Authorization: "Bearer " + state.googleToken }
    }).then(function (res) {
      if (res.status === 401) {
        state.googleToken = "";
        throw new Error("Google sign-in expired. Connect again.");
      }
      if (!res.ok) throw new Error("Google Calendar returned " + res.status + ".");
      return res.json();
    });
  }

  function googleEventToLocal(item, calId) {
    var start = item.start || {};
    var end = item.end || {};
    var allDay = !!start.date;
    var startDate = allDay ? parseYMD(start.date) : null;
    var startDt = !allDay && start.dateTime ? new Date(start.dateTime) : null;
    var endDt = !allDay && end.dateTime ? new Date(end.dateTime) : null;
    var ev = {
      id: uid("event"),
      uid: item.iCalUID || item.id,
      summary: item.summary || "(No title)",
      description: item.description || "",
      location: item.location || "",
      status: String(item.status || "confirmed").toUpperCase(),
      allDay: allDay,
      utc: false,
      tzid: null,
      start: allDay
        ? { y: startDate.y, m: startDate.m, d: startDate.d, hh: 0, mm: 0, ss: 0, allDay: true, utc: false, tzid: null }
        : { y: startDt.getFullYear(), m: startDt.getMonth() + 1, d: startDt.getDate(), hh: startDt.getHours(), mm: startDt.getMinutes(), ss: 0, allDay: false, utc: false, tzid: null },
      durationMs: allDay ? 0 : Math.max(0, (endDt && startDt ? endDt.getTime() - startDt.getTime() : 3600000)),
      durationDays: 1,
      rrule: null,
      exdates: [],
      rdates: [],
      recurrenceId: null,
      overrides: [],
      calendarId: calId,
      source: "feed",
      isDemo: false,
      peopleIds: [],
      partialRule: false,
      unresolvedTz: false
    };
    if (allDay && end.date) {
      var endP = parseYMD(end.date);
      if (endP && startDate) ev.durationDays = Math.max(1, daysBetween(startDate, endP));
    }
    return ev;
  }

  function pullGoogleCalendars() {
    var timeMin = new Date(Date.now() - 7 * 86400000).toISOString();
    var timeMax = new Date(Date.now() + 60 * 86400000).toISOString();
    return googleFetch("/users/me/calendarList").then(function (list) {
      var cals = (list.items || []).filter(function (c) { return c.selected !== false; }).slice(0, 8);
      var jobs = cals.map(function (remote) {
        var local = null;
        state.data.calendars.forEach(function (c) {
          if (c.source === "google-api" && c.remoteId === remote.id) local = c;
        });
        if (!local) {
          local = makeCalendar(remote.summary || "Google calendar", "google-api", false);
          local.remoteId = remote.id;
          state.data.calendars.push(local);
        }
        local.name = remote.summary || local.name;
        return googleFetch("/calendars/" + encodeURIComponent(remote.id) + "/events?singleEvents=true&orderBy=startTime&timeMin=" + encodeURIComponent(timeMin) + "&timeMax=" + encodeURIComponent(timeMax) + "&maxResults=250").then(function (payload) {
          state.data.events = state.data.events.filter(function (ev) { return ev.calendarId !== local.id; });
          (payload.items || []).forEach(function (item) {
            if (item.status === "cancelled") return;
            if (!(item.start && (item.start.date || item.start.dateTime))) return;
            state.data.events.push(googleEventToLocal(item, local.id));
          });
          local.eventCount = (payload.items || []).length;
          local.lastFetched = Date.now();
          local.lastError = "";
          local.lastStatus = "Copied " + local.eventCount + " events from Google Calendar. This sign-in lasts about an hour and is not the Calendar app on this iPad. Nothing is written back.";
        });
      });
      return Promise.all(jobs);
    });
  }

  function connectGoogle() {
    var clientId = String(prefs().googleClientId || "").replace(/^\s+|\s+$/g, "");
    if (!clientId) {
      state.googleStatus = "Add a Google OAuth client ID in Settings first. Without it, use the secret iCal address or import a file. Home Board will not pretend a Google login is connected.";
      paint();
      return;
    }
    state.googleStatus = "Opening Google sign-in.";
    paint();
    loadGis().then(function () {
      var client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/calendar.readonly",
        callback: function (resp) {
          if (!resp || !resp.access_token) {
            state.googleStatus = "Google did not return a token. Nothing was connected.";
            paint();
            return;
          }
          state.googleToken = resp.access_token;
          state.googleTokenExp = Date.now() + ((resp.expires_in || 3600) * 1000);
          pullGoogleCalendars().then(function () {
            state.googleStatus = "Google Calendar copied to this iPad. The token stays in memory and expires in about an hour. This is not a live sync with the Calendar app.";
            scheduleSave();
            paint();
          }).catch(function (err) {
            state.googleStatus = err.message || "Google Calendar could not be read.";
            paint();
          });
        }
      });
      client.requestAccessToken();
    }).catch(function () {
      state.googleStatus = "Google sign-in script could not load. Use the secret iCal address or import a file.";
      paint();
    });
  }

  function clearDemo() {
    var demoCal = {};
    var localId;
    state.data.calendars.forEach(function (c) { if (c.isDemo) demoCal[c.id] = true; });
    state.data.calendars = state.data.calendars.filter(function (c) { return !c.isDemo; });
    localId = Model.ensureLocal(state.data);
    state.data.events.forEach(function (ev) {
      if (!ev.isDemo && demoCal[ev.calendarId]) ev.calendarId = localId;
    });
    state.data.events = state.data.events.filter(function (ev) { return !ev.isDemo; });
    state.data.people = state.data.people.filter(function (p) { return !p.isDemo; });
    state.data.todos = state.data.todos.filter(function (t) { return !t.isDemo; });
    state.data.lists = state.data.lists.filter(function (l) { return !l.isDemo; });
    state.data.chores = state.data.chores.filter(function (c) { return !c.isDemo; });
    state.data.rewards = state.data.rewards.filter(function (r) { return !r.isDemo; });
    state.data.meals = state.data.meals.filter(function (m) { return !m.isDemo; });
    state.data.recipes = state.data.recipes.filter(function (r) { return !r.isDemo; });
    if (!state.data.lists.length) {
      state.data.lists.push(makeList("Grocery List", false), makeList("To-Do List", false));
    }
    state.data.todos.forEach(function (todo) {
      if (!listById(todo.listId)) todo.listId = state.data.lists[0].id;
      if (todo.personId && !personById(todo.personId)) todo.personId = "";
    });
    state.data.chores.forEach(function (chore) {
      if (chore.personId && !personById(chore.personId)) chore.personId = "";
    });
    state.data.events.forEach(function (ev) {
      if (ev.peopleIds) ev.peopleIds = ev.peopleIds.filter(function (id) { return personById(id); });
    });
    state.data.calendars.forEach(function (cal) {
      if (cal.personId && !personById(cal.personId)) cal.personId = "";
    });
    Object.keys(state.data.overlays).forEach(function (key) {
      state.data.overlays[key] = (state.data.overlays[key] || []).filter(function (id) { return personById(id); });
    });
    prefs().activeListId = state.data.lists[0].id;
    prefs().sampleDismissed = true;
    if (prefs().personFilter !== "all" && !personById(prefs().personFilter)) prefs().personFilter = "all";
    state.sheet = null;
    setFlash("Sample data cleared. Calendars you added are still here.");
    scheduleSave();
    paint();
  }

  function dropPerson(id) {
    state.data.people = state.data.people.filter(function (p) { return p.id !== id; });
    state.data.events.forEach(function (ev) {
      if (ev.peopleIds) ev.peopleIds = ev.peopleIds.filter(function (pid) { return pid !== id; });
    });
    state.data.todos.forEach(function (todo) { if (todo.personId === id) todo.personId = ""; });
    state.data.chores.forEach(function (chore) { if (chore.personId === id) chore.personId = ""; });
    state.data.calendars.forEach(function (cal) { if (cal.personId === id) cal.personId = ""; });
    var key;
    for (key in state.data.overlays) {
      if (!Object.prototype.hasOwnProperty.call(state.data.overlays, key)) continue;
      state.data.overlays[key] = state.data.overlays[key].filter(function (pid) { return pid !== id; });
    }
    if (prefs().personFilter === id) prefs().personFilter = "all";
  }

  function applyProxy(prefix, url) {
    var p = String(prefix || "").replace(/^\s+|\s+$/g, "");
    if (!p) return url;
    if (p.indexOf("{url}") !== -1) return p.split("{url}").join(encodeURIComponent(url));
    if (/[=?&]$/.test(p)) return p + encodeURIComponent(url);
    if (p.indexOf("?") === -1) return p + "?url=" + encodeURIComponent(url);
    return p + "&url=" + encodeURIComponent(url);
  }

  function fetchText(url) {
    return fetch(url, { method: "GET", credentials: "omit", cache: "no-store" }).then(function (res) {
      if (!res.ok) {
        var error = new Error("The server returned " + res.status + (res.statusText ? " (" + res.statusText + ")" : "") + ".");
        error.status = res.status;
        throw error;
      }
      return res.text();
    });
  }

  function blocked(err) {
    return !err || !err.status;
  }

  function ingest(cal, text) {
    var parsed = window.HomeBoardICS.parseICS(text);
    if (!parsed.events.length) throw new Error(parsed.errors[0] || "No events were found in that file.");
    var zone;
    state.data.events = state.data.events.filter(function (ev) {
      return !(ev.calendarId === cal.id && ev.source === "feed");
    });
    for (zone in parsed.zones) {
      if (Object.prototype.hasOwnProperty.call(parsed.zones, zone)) state.data.zones[zone] = parsed.zones[zone];
    }
    parsed.events.forEach(function (ev) {
      ev.id = uid("event");
      ev.calendarId = cal.id;
      ev.source = "feed";
      ev.isDemo = !!cal.isDemo;
      ev.peopleIds = [];
      state.data.events.push(ev);
    });
    cal.eventCount = parsed.events.length;
    cal.unresolvedTz = parsed.events.some(function (ev) { return ev.unresolvedTz; });
    cal.partialRule = parsed.events.some(function (ev) { return ev.partialRule; });
    if ((!cal.name || cal.name === "New calendar") && parsed.calendarName) cal.name = parsed.calendarName;
    return parsed;
  }

  function describeIngest(parsed, via) {
    var sentence = (via === "file" ? "Imported " : "Fetched ") + parsed.events.length + " event" + (parsed.events.length === 1 ? "" : "s");
    sentence += via === "file"
      ? " from a file. This copy is on this iPad and does not update by itself. Import the file again to refresh."
      : via === "proxy"
        ? " through the proxy you configured. The copy is on this iPad and is read-only."
        : " directly from the address. The copy is on this iPad and is read-only.";
    sentence += " Nothing is written back to Google or iCloud.";
    if (parsed.events.some(function (ev) { return ev.unresolvedTz; })) sentence += " Some events had no timezone data and use this iPad's clock.";
    if (parsed.events.some(function (ev) { return ev.partialRule; })) sentence += " Some repeat rules were simplified.";
    return sentence;
  }

  function acceptFeed(cal, text, via) {
    var parsed = ingest(cal, text);
    cal.lastError = "";
    cal.lastErrorDetail = "";
    cal.lastStatus = describeIngest(parsed, via);
    cal.lastFetched = Date.now();
    cal.source = via === "file" ? "file" : "url";
  }

  function refreshCalendar(cal) {
    var url;
    if (!cal || cal.source === "local") return Promise.resolve();
    if (cal.source === "google-api") {
      if (!state.googleToken || Date.now() > state.googleTokenExp) {
        cal.lastError = "Google sign-in expired. Connect again from Settings. The last copied events are still here.";
        return Promise.resolve();
      }
      return pullGoogleCalendars();
    }
    url = window.HomeBoardICS.normalizeFeedUrl(cal.url || "");
    if (!url) {
      cal.lastError = cal.source === "file"
        ? "This copy came from a file. Import the .ics again to update it."
        : "Add a calendar address, or import an .ics file.";
      return Promise.resolve();
    }
    if (url.indexOf("https://") !== 0 && url.indexOf("http://") !== 0) {
      cal.lastError = "Use an https link. A webcal link is converted to https when you save it.";
      return Promise.resolve();
    }
    if (navigator.onLine === false) {
      cal.lastError = "offline";
      return Promise.resolve();
    }
    cal.lastStatus = "Refreshing.";
    return fetchText(url).then(function (text) {
      return finishFeed(cal, text, "direct");
    }).catch(function (err) {
      if (!blocked(err)) {
        cal.lastError = err.message || "The calendar server rejected the request.";
        cal.lastStatus = "";
        return;
      }
      if (!prefs().proxyPrefix) {
        cal.lastError = "cors";
        cal.lastStatus = "";
        return;
      }
      return fetchText(applyProxy(prefs().proxyPrefix, url)).then(function (text) {
        return finishFeed(cal, text, "proxy");
      }).catch(function (err2) {
        cal.lastStatus = "";
        if (blocked(err2)) {
          cal.lastError = "proxy";
          cal.lastErrorDetail = "The proxy could not be reached, or the browser blocked that request too.";
        } else cal.lastError = err2.message || "The proxy request failed.";
      });
    });
  }

  function finishFeed(cal, text, via) {
    if (text.indexOf("BEGIN:VCALENDAR") === -1 && text.indexOf("BEGIN:VEVENT") === -1) {
      cal.lastError = "The response was not an iCalendar file. The address may be a web page rather than a secret .ics link.";
      cal.lastStatus = "";
      return;
    }
    try {
      acceptFeed(cal, text, via);
    } catch (err) {
      cal.lastError = err.message || "The calendar file could not be read.";
      cal.lastStatus = "";
    }
  }

  function refreshDue() {
    var jobs = [];
    var now = Date.now();
    var minutes = prefs().refreshMinutes || 15;
    state.data.calendars.forEach(function (cal) {
      if (cal.enabled === false) return;
      if (cal.source === "url" && cal.url && (!cal.lastFetched || now - cal.lastFetched > minutes * 60000)) jobs.push(refreshCalendar(cal));
    });
    if (!jobs.length) return Promise.resolve();
    return Promise.all(jobs).then(function () {
      scheduleSave();
      requestPaint();
    });
  }

  function importFile(input) {
    var id = input.getAttribute("data-id");
    var file = input.files && input.files[0];
    var cal = calendarById(id);
    if (!file || !cal) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        acceptFeed(cal, String(reader.result || ""), "file");
        setFlash("Imported " + cal.eventCount + " events from the file.");
      } catch (err) {
        cal.lastError = err.message || "That file could not be read.";
        cal.lastStatus = "";
        setFlash(cal.lastError);
      }
      scheduleSave();
      paint();
    };
    reader.onerror = function () {
      cal.lastError = "The file could not be read on this iPad.";
      paint();
    };
    reader.readAsText(file);
  }

  function loadBundled() {
    fetch("samples/family-sample.ics", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("The bundled sample was not on this server (" + res.status + ").");
      return res.text();
    }).then(function (text) {
      var cal = makeCalendar("Bundled sample", "file", false);
      state.data.calendars.push(cal);
      acceptFeed(cal, text, "file");
      cal.lastStatus = "Loaded the sample file shipped with Home Board. This is not your Google or iCloud calendar. Remove it when you are done looking.";
      setFlash("Bundled sample loaded. It is a file on this server, not a live feed.");
      scheduleSave();
      paint();
    }).catch(function (err) {
      setFlash(err.message || "Could not load the bundled sample.");
      paint();
    });
  }

  function exportBackup() {
    var blob = new Blob([JSON.stringify(state.data)], { type: "application/json" });
    downloadBlob(blob, "home-board-backup.json");
    setFlash("Backup ready. It contains any secret calendar links stored on this iPad.");
    paint();
  }

  function importBackup(input) {
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try {
        data = JSON.parse(String(reader.result || ""));
      } catch (err) {
        setFlash("That file is not a Home Board backup.");
        paint();
        return;
      }
      if (!data || !data.people || !data.calendars || !data.events || !data.todos || !data.lists) {
        setFlash("That backup is missing the calendar or lists.");
        paint();
        return;
      }
      state.data = Model.normalizeData(data);
      state.sheet = null;
      setFlash("Backup restored on this iPad.");
      scheduleSave();
      paint();
    };
    reader.readAsText(file);
  }

  function requestWake() {
    if (!("wakeLock" in navigator) || !navigator.wakeLock.request) {
      state.wakeMessage = "This browser cannot keep the screen on. On the iPad, set Settings → Display & Brightness → Auto-Lock to Never.";
      paint();
      return;
    }
    navigator.wakeLock.request("screen").then(function (lock) {
      state.wakeLock = lock;
      state.wakeMessage = "Display lock is on. It turns off if you leave this page.";
      if (lock.addEventListener) {
        lock.addEventListener("release", function () {
          state.wakeMessage = "Display lock turned off.";
          state.wakeLock = null;
          requestPaint();
        });
      }
      paint();
    }).catch(function () {
      state.wakeMessage = "The display lock was denied. Set Auto-Lock to Never on the iPad.";
      paint();
    });
  }

  function runConfirm(kind, id) {
    if (kind === "clear-demo") { clearDemo(); return; }
    if (kind === "delete-event") {
      state.data.events = state.data.events.filter(function (ev) { return ev.id !== id; });
      setFlash("Event deleted from this iPad.");
    } else if (kind === "delete-todo") {
      state.data.todos = state.data.todos.filter(function (t) { return t.id !== id; });
      setFlash("Item deleted.");
    } else if (kind === "delete-cal") {
      state.data.events = state.data.events.filter(function (ev) { return ev.calendarId !== id; });
      state.data.calendars = state.data.calendars.filter(function (c) { return c.id !== id; });
      Model.ensureLocal(state.data);
      setFlash("Calendar removed from this iPad. The source calendar was not changed.");
    } else if (kind === "delete-person") {
      dropPerson(id);
      setFlash("Person removed.");
    } else if (kind === "delete-list") {
      var list = listById(id);
      state.data.todos = state.data.todos.filter(function (t) { return t.listId !== id; });
      state.data.lists = state.data.lists.filter(function (l) { return l.id !== id; });
      if (!state.data.lists.length) state.data.lists.push(makeList("List", false));
      if (prefs().activeListId === id) prefs().activeListId = state.data.lists[0].id;
      setFlash((list ? list.name : "List") + " deleted.");
    } else if (kind === "delete-chore") {
      state.data.chores = state.data.chores.filter(function (c) { return c.id !== id; });
      setFlash("Chore deleted.");
    } else if (kind === "delete-reward") {
      state.data.rewards = state.data.rewards.filter(function (r) { return r.id !== id; });
      setFlash("Reward deleted.");
    } else if (kind === "delete-recipe") {
      state.data.recipes = state.data.recipes.filter(function (r) { return r.id !== id; });
      setFlash("Recipe deleted.");
    } else if (kind === "delete-photo") {
      state.data.photos = state.data.photos.filter(function (p) { return p.id !== id; });
      window.HomeBoardDB.photoDelete(id);
      if (state.photoUrls[id]) {
        URL.revokeObjectURL(state.photoUrls[id]);
        delete state.photoUrls[id];
      }
      setFlash("Photo deleted from this iPad.");
    }
    state.sheet = null;
    scheduleSave();
    paint();
  }

  function markActive() {
    state.lastActive = Date.now();
    if (state.idleOn) {
      state.idleOn = false;
      paint();
    }
  }

  function maybeIdle() {
    return;
  }

  function onAction(action, el) {
    var id = el.getAttribute("data-id") || "";
    var view = el.getAttribute("data-view") || "";
    markActive();
    if (action === "set-section") { setSection(el.getAttribute("data-section") || "home"); return; }
    if (action === "open-timer") { state.sheet = { type: "timer" }; paint(); return; }
    if (action === "open-customize") { state.sheet = { type: "customize" }; paint(); return; }
    if (action === "toggle-filter") { state.filterOpen = !state.filterOpen; paint(); return; }
    if (action === "set-task-view") { prefs().taskView = view === "week" ? "week" : "day"; scheduleSave(); paint(); return; }
    if (action === "toggle-fab") { state.fabOpen = !state.fabOpen; state.listMenuId = ""; paint(); return; }
    if (action === "fab-event") { state.fabOpen = false; openEventForm(null, null); return; }
    if (action === "fab-task") { state.fabOpen = false; state.sheet = { type: "chore", id: "", fields: null, error: "", personId: "" }; paint(); return; }
    if (action === "fab-list") { state.fabOpen = false; state.sheet = { type: "quick-list" }; paint(); return; }
    if (action === "pick-day") { state.anchor = el.getAttribute("data-date") || state.anchor; prefs().section = "calendar"; prefs().view = "day"; scheduleSave(); paint(); return; }
    if (action === "task-page") {
      state.taskPage = Math.max(0, state.taskPage + (parseInt(el.getAttribute("data-dir"), 10) || 0));
      paint();
      return;
    }
    if (action === "list-menu") { state.listMenuId = state.listMenuId === id ? "" : id; paint(); return; }
    if (action === "copy-list") {
      var copyList = listById(id);
      if (copyList) shareText(copyList.name, listText(copyList));
      state.listMenuId = "";
      return;
    }
    if (action === "clear-completed") {
      state.data.todos = state.data.todos.filter(function (t) { return !(t.listId === id && t.done); });
      state.listMenuId = "";
      scheduleSave();
      paint();
      return;
    }
    if (action === "claim-chore") { state.sheet = { type: "claim", choreId: id }; paint(); return; }
    if (action === "claim-to") {
      var claimed = choreById(id);
      if (claimed) claimed.personId = el.getAttribute("data-person") || "";
      state.sheet = null;
      setFlash("Task claimed.");
      scheduleSave();
      paint();
      return;
    }
    if (action === "timer-preset") {
      state.timer.total = parseInt(el.getAttribute("data-sec"), 10) || 300;
      state.timer.left = state.timer.total;
      state.timer.running = false;
      paint();
      return;
    }
    if (action === "timer-toggle") {
      if (state.timer.running) {
        state.timer.left = Math.max(0, Math.round((state.timer.endsAt - Date.now()) / 1000));
        state.timer.running = false;
      } else {
        if (!state.timer.left) state.timer.left = state.timer.total || 300;
        state.timer.endsAt = Date.now() + state.timer.left * 1000;
        state.timer.running = true;
      }
      paint();
      return;
    }
    if (action === "timer-reset") {
      state.timer.running = false;
      state.timer.left = state.timer.total || 300;
      paint();
      return;
    }
    if (action === "wake-sleep") { setSection(prefs().sleepReturn || "home"); return; }
    if (action === "set-view") { setView(view); return; }
    if (action === "prev") { step(-1); return; }
    if (action === "next") { step(1); return; }
    if (action === "jump-today") { setAnchor(new Date()); paint(); return; }
    if (action === "filter") {
      prefs().personFilter = el.getAttribute("data-person") || "all";
      scheduleSave();
      paint();
      return;
    }
    if (action === "toggle-today") {
      prefs().todayHidden = !prefs().todayHidden;
      scheduleSave();
      paint();
      return;
    }
    if (action === "add-current") { openEventForm(null, null); return; }
    if (action === "add-at") {
      openEventForm(null, { date: el.getAttribute("data-date"), hour: +el.getAttribute("data-hour") || 9 });
      return;
    }
    if (action === "open-day") {
      state.anchor = el.getAttribute("data-date") || state.anchor;
      setView("day");
      return;
    }
    if (action === "open-event") {
      openEventForm(el.getAttribute("data-id"), { wall: el.getAttribute("data-wall") || "" });
      return;
    }
    if (action === "close-sheet") {
      state.sheet = null;
      if (state.pendingPaint) state.pendingPaint = false;
      paint();
      return;
    }
    if (action === "toggle-person") {
      captureAll();
      var list = state.sheet.peopleIds || [];
      var pos = list.indexOf(id);
      if (pos === -1) list.push(id);
      else list.splice(pos, 1);
      state.sheet.peopleIds = list;
      paint();
      return;
    }
    if (action === "save-feed-people") {
      var ev = eventById(state.sheet.eventId);
      if (ev) state.data.overlays[ev.calendarId + "|" + ev.uid] = (state.sheet.peopleIds || []).slice();
      state.sheet = null;
      setFlash("People saved on this iPad. The feed itself was not changed.");
      scheduleSave();
      paint();
      return;
    }
    if (action.indexOf("confirm-") === 0 && action !== "confirm-yes") {
      var map = {
        "confirm-delete-event": ["Delete this event?", "It will be removed from this iPad only.", "Delete", "delete-event"],
        "confirm-delete-todo": ["Delete this item?", "It will be removed from this iPad.", "Delete", "delete-todo"],
        "confirm-delete-cal": ["Remove this calendar?", "Events copied from it are deleted on this iPad. Google or iCloud is not changed.", "Remove", "delete-cal"],
        "confirm-delete-person": ["Remove this person?", "They are taken off events and chores on this iPad.", "Remove", "delete-person"],
        "confirm-delete-list": ["Delete this list?", "Its items are deleted with it.", "Delete", "delete-list"],
        "confirm-clear-demo": ["Clear the sample?", "Sample people, events, chores, meals, recipes, and list items are removed. Calendars you added stay.", "Clear sample", "clear-demo"],
        "confirm-delete-chore": ["Delete this chore?", "It will be removed from this iPad.", "Delete", "delete-chore"],
        "confirm-delete-reward": ["Delete this reward?", "It will be removed from this iPad.", "Delete", "delete-reward"],
        "confirm-delete-recipe": ["Delete this recipe?", "Meal slots that used it keep the name.", "Delete", "delete-recipe"],
        "confirm-delete-photo": ["Delete this photo?", "It will be removed from this iPad.", "Delete", "delete-photo"]
      };
      var spec = map[action];
      if (!spec) return;
      state.sheet = { type: "confirm", title: spec[0], body: spec[1], yes: spec[2], confirmAction: spec[3], confirmId: id };
      paint();
      return;
    }
    if (action === "confirm-yes") {
      var kind = state.sheet.confirmAction;
      var cid = state.sheet.confirmId;
      state.sheet = null;
      runConfirm(kind, cid);
      return;
    }
    if (action === "open-calendars") { state.sheet = { type: "calendars" }; paint(); return; }
    if (action === "dismiss-install") { prefs().installDismissed = true; scheduleSave(); paint(); return; }
    if (action === "dismiss-sample") { prefs().sampleDismissed = true; scheduleSave(); paint(); return; }
    if (action === "toggle-todo") { toggleTodo(id); return; }
    if (action === "edit-todo") {
      state.sheet = { type: "todo", id: id, fields: null, error: "" };
      state.focusSheet = true;
      paint();
      return;
    }
    if (action === "add-chore") { state.sheet = { type: "chore", id: "", fields: null, error: "", personId: el.getAttribute("data-person") || "" }; paint(); return; }
    if (action === "edit-chore") { state.sheet = { type: "chore", id: id, fields: null, error: "" }; paint(); return; }
    if (action === "toggle-chore") { toggleChoreDay(id, ymd(section() === "tasks" ? anchorDate() : state.now)); return; }
    if (action === "toggle-chore-day") { toggleChoreDay(id, el.getAttribute("data-date")); return; }
    if (action === "add-reward") { state.sheet = { type: "reward", id: "", fields: null, error: "" }; paint(); return; }
    if (action === "edit-reward") { state.sheet = { type: "reward", id: id, fields: null, error: "" }; paint(); return; }
    if (action === "redeem-reward") { redeemReward(id, el.getAttribute("data-person")); return; }
    if (action === "unredeem") { unredeem(id); return; }
    if (action === "add-recipe") { state.sheet = { type: "recipe", id: "", edit: true, fields: null, error: "" }; paint(); return; }
    if (action === "open-recipe") { state.sheet = { type: "recipe", id: id, edit: false }; paint(); return; }
    if (action === "edit-recipe") { state.sheet = { type: "recipe", id: id, edit: true, fields: null, error: "" }; paint(); return; }
    if (action === "recipe-to-grocery") { sendRecipeToGrocery(id); return; }
    if (action === "open-meal") {
      state.sheet = { type: "meal", date: el.getAttribute("data-date"), slot: el.getAttribute("data-slot"), edit: false, fields: null };
      paint();
      return;
    }
    if (action === "edit-meal") { state.sheet.edit = true; paint(); return; }
    if (action === "clear-meal") {
      state.data.meals = state.data.meals.filter(function (m) { return !(m.date === state.sheet.date && m.slot === state.sheet.slot); });
      state.sheet = null;
      scheduleSave();
      paint();
      return;
    }
    if (action === "open-photo") { state.sheet = { type: "photo", id: id }; paint(); return; }
    if (action === "toggle-idle") {
      prefs().idlePhotos = !prefs().idlePhotos;
      scheduleSave();
      paint();
      return;
    }
    if (action === "wake-idle") { markActive(); return; }
    if (action === "add-group") { state.sheet = { type: "group", listId: id }; paint(); return; }
    if (action === "share-list") {
      var one = listById(id);
      if (one) shareText(one.name, listText(one));
      return;
    }
    if (action === "share-lists") {
      shareText("Home Board lists", state.data.lists.map(listText).join("\n\n"));
      return;
    }
    if (action === "share-recipe") {
      var recipe = recipeById(id);
      if (recipe) shareText(recipe.title, recipe.title + "\n\n" + (recipe.ingredients || []).join("\n") + "\n\n" + (recipe.directions || ""));
      return;
    }
    if (action === "import-notes" || action === "open-notes") { state.sheet = { type: "apple-notes", listId: prefs().activeListId }; paint(); return; }
    if (action === "paste-notes") { state.listMenuId = ""; state.sheet = { type: "apple-notes", listId: id }; paint(); return; }
    if (action === "send-notes") {
      var sendList = listById(id || selectedNotesListId());
      state.listMenuId = "";
      if (sendList) shareText(sendList.name, listText(sendList));
      return;
    }
    if (action === "open-reminders") { state.sheet = { type: "apple-reminders", personId: "" }; paint(); return; }
    if (action === "send-reminders") {
      shareText("Home Board tasks", reminderText(selectedReminderPersonId()));
      return;
    }
    if (action === "export-vtodo") { exportVtodo(); return; }
    if (action === "copy-notes-template") { copyPlain(notesTemplate(), "Shortcut URL copied."); return; }
    if (action === "copy-reminders-template") { copyPlain(remindersTemplate(), "Shortcut URL copied."); return; }
    if (action === "refresh-cal") {
      var cal = calendarById(id);
      refreshCalendar(cal).then(function () { scheduleSave(); paint(); });
      paint();
      return;
    }
    if (action === "refresh-due") {
      state.data.calendars.forEach(function (c) { if (c.source === "url") c.lastFetched = 0; });
      refreshDue().then(function () { paint(); });
      return;
    }
    if (action === "toggle-cal") {
      var oneCal = calendarById(id);
      if (oneCal) oneCal.enabled = oneCal.enabled === false;
      scheduleSave();
      paint();
      return;
    }
    if (action === "edit-url") { state.editUrlId = id; paint(); return; }
    if (action === "load-sample") { loadBundled(); return; }
    if (action === "pick-color") { state.newPersonColor = el.getAttribute("data-color") || PALETTE[0]; paint(); return; }
    if (action === "person-color") {
      var person = personById(id);
      if (person) person.color = safeColor(el.getAttribute("data-color"));
      scheduleSave();
      paint();
      return;
    }
    if (action === "wake") { requestWake(); return; }
    if (action === "export-backup") { exportBackup(); return; }
    if (action === "export-ics") { exportIcs(null); return; }
    if (action === "add-to-apple") {
      var localEv = eventById(id);
      if (localEv) exportIcs(localEv);
      return;
    }
    if (action === "google-connect") { connectGoogle(); return; }
  }

  function onSubmit(action, form) {
    if (action === "save-event") { captureAll(); saveEventForm(); return; }
    if (action === "save-todo") { captureAll(); saveTodoForm(); return; }
    if (action === "save-chore") {
      captureAll();
      var cf = state.sheet.fields || readForm(form);
      var ctitle = String(cf.title || "").replace(/^\s+|\s+$/g, "");
      var chore = state.sheet.id ? choreById(state.sheet.id) : null;
      if (!ctitle) { state.sheet.error = "Add a title."; paint(); return; }
      chore = chore || { id: uid("chore"), completions: {}, days: [0, 1, 2, 3, 4, 5, 6], isDemo: false };
      chore.title = ctitle;
      chore.personId = cf.personId || "";
      chore.stars = Math.max(1, parseInt(cf.stars, 10) || 1);
      if (!state.sheet.id) state.data.chores.push(chore);
      state.sheet = null;
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-reward") {
      captureAll();
      var rf = state.sheet.fields || readForm(form);
      var rtitle = String(rf.title || "").replace(/^\s+|\s+$/g, "");
      var reward = state.sheet.id ? rewardById(state.sheet.id) : null;
      if (!rtitle) { state.sheet.error = "Add a title."; paint(); return; }
      reward = reward || { id: uid("reward"), isDemo: false };
      reward.title = rtitle;
      reward.stars = Math.max(1, parseInt(rf.stars, 10) || 1);
      reward.icon = rf.icon || reward.icon || "⭐";
      if (!state.sheet.id) state.data.rewards.push(reward);
      state.sheet = null;
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-recipe") {
      captureAll();
      var recf = state.sheet.fields || readForm(form);
      var title = String(recf.title || "").replace(/^\s+|\s+$/g, "");
      var recipe = state.sheet.id ? recipeById(state.sheet.id) : null;
      if (!title) { state.sheet.error = "Add a title."; paint(); return; }
      recipe = recipe || { id: uid("recipe"), isDemo: false };
      recipe.title = title;
      recipe.category = recf.category || "";
      recipe.ingredients = String(recf.ingredients || "").split(/\n/).map(function (line) { return line.replace(/^\s+|\s+$/g, ""); }).filter(Boolean);
      recipe.directions = recf.directions || "";
      if (!state.sheet.id) state.data.recipes.push(recipe);
      state.sheet = { type: "recipe", id: recipe.id, edit: false };
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-meal") {
      captureAll();
      var mf = state.sheet.fields || readForm(form);
      var recipePick = mf.recipeId ? recipeById(mf.recipeId) : null;
      var mealTitle = String(mf.title || "").replace(/^\s+|\s+$/g, "") || (recipePick ? recipePick.title : "");
      var meal = mealFor(state.sheet.date, state.sheet.slot);
      if (!mealTitle) { setFlash("Choose a recipe or type a name."); paint(); return; }
      if (!meal) {
        meal = { id: uid("meal"), date: state.sheet.date, slot: state.sheet.slot, isDemo: false };
        state.data.meals.push(meal);
      }
      meal.recipeId = recipePick ? recipePick.id : "";
      meal.title = mealTitle;
      state.sheet = null;
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-notes-import") {
      var nf = readForm(form);
      var noteResult = importNoteItems(selectedNotesListId() || nf.listId, nf.text);
      state.sheet = null;
      setFlash(noteResult.added ? "Added " + noteResult.added + " items from the pasted note." : (noteResult.skipped ? "Those items were already on the list." : "Nothing to add."));
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-reminders-import") {
      var rf = readForm(form);
      var remResult = importReminderItems(selectedReminderPersonId(), rf.text);
      state.sheet = null;
      setFlash(remResult.added ? "Added " + remResult.added + " tasks from the pasted reminders." : (remResult.skipped ? "Those tasks were already here." : "Nothing to add."));
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-group") {
      var gname = String(form.elements.name.value || "").replace(/^\s+|\s+$/g, "");
      var glist = listById(form.getAttribute("data-id"));
      if (gname && glist) {
        glist.groups = glist.groups || [];
        glist.groups.push(Model.makeGroup(gname));
      }
      state.sheet = null;
      scheduleSave();
      paint();
      return;
    }
    if (action === "add-list-item") {
      var itemTitle = String(form.elements.title.value || "").replace(/^\s+|\s+$/g, "");
      var itemList = form.getAttribute("data-id");
      if (!itemTitle) return;
      state.data.todos.push({
        id: uid("todo"),
        listId: itemList,
        title: itemTitle,
        notes: "",
        done: false,
        personId: prefs().personFilter !== "all" ? prefs().personFilter : "",
        due: "",
        repeat: "",
        groupId: "",
        isDemo: false
      });
      state.listDrafts[itemList] = "";
      if (form.elements.title) form.elements.title.value = "";
      scheduleSave();
      paint();
      return;
    }
    if (action === "add-list") {
      var name = String(form.elements.name.value || "").replace(/^\s+|\s+$/g, "");
      if (!name) return;
      var list = makeList(name, false);
      state.data.lists.push(list);
      prefs().activeListId = list.id;
      form.elements.name.value = "";
      scheduleSave();
      paint();
      return;
    }
    if (action === "add-person") {
      captureAll();
      var personName = String(state.newPersonName || "").replace(/^\s+|\s+$/g, "");
      var personForm = document.getElementById("person-form");
      if (!personName) return;
      if (personForm && personForm.elements.name) personForm.elements.name.value = "";
      state.data.people.push(makePerson(personName, state.newPersonColor, false));
      state.newPersonName = "";
      state.newPersonColor = PALETTE[state.data.people.length % PALETTE.length];
      scheduleSave();
      paint();
      return;
    }
    if (action === "add-calendar") {
      captureAll();
      var calName = String(state.addCal.name || "").replace(/^\s+|\s+$/g, "") || "Calendar";
      var addForm = document.getElementById("add-cal");
      var cal = makeCalendar(calName, state.addCal.url ? "url" : "file", false);
      cal.personId = state.addCal.personId || "";
      cal.url = window.HomeBoardICS.normalizeFeedUrl(state.addCal.url || "");
      state.data.calendars.push(cal);
      if (addForm) {
        if (addForm.elements.name) addForm.elements.name.value = "";
        if (addForm.elements.personId) addForm.elements.personId.value = "";
        if (addForm.elements.url) addForm.elements.url.value = "";
      }
      state.addCal = { name: "", personId: "", url: "" };
      state.revealId = cal.id;
      if (!cal.url) cal.lastError = "Add a feed address, or import an .ics file onto this calendar.";
      var job = cal.url ? refreshCalendar(cal) : null;
      scheduleSave();
      paint();
      if (job) job.then(function () { scheduleSave(); state.revealId = cal.id; paint(); });
      return;
    }
    if (action === "save-cal-url") {
      var existing = calendarById(form.getAttribute("data-id"));
      if (!existing) return;
      existing.url = window.HomeBoardICS.normalizeFeedUrl(form.elements.url.value || "");
      existing.source = existing.url ? "url" : existing.source;
      state.editUrlId = "";
      var refreshJob = existing.url ? refreshCalendar(existing) : null;
      scheduleSave();
      paint();
      if (refreshJob) refreshJob.then(function () { scheduleSave(); paint(); });
      return;
    }
    if (action === "quick-list-item") {
      var qf = readForm(form);
      var qtitle = String(qf.title || "").replace(/^\s+|\s+$/g, "");
      if (!qtitle) return;
      state.data.todos.push({
        id: uid("todo"),
        listId: qf.listId || prefs().activeListId,
        title: qtitle,
        notes: "",
        done: false,
        personId: "",
        due: "",
        repeat: "",
        groupId: "",
        isDemo: false
      });
      state.sheet = null;
      scheduleSave();
      paint();
      return;
    }
    if (action === "save-settings") {
      captureAll();
      var draft = state.settingsDraft || settingsDraftFromPrefs();
      var placeChanged = (draft.weatherPlace || "") !== (prefs().weatherPlace || "") || (draft.weatherUnit || "") !== (prefs().weatherUnit || "");
      prefs().weekStart = draft.weekStart === "1" ? 1 : 0;
      prefs().refreshMinutes = parseInt(draft.refreshMinutes, 10) || 15;
      prefs().showSeconds = draft.showSeconds !== "no";
      prefs().proxyPrefix = draft.proxyPrefix || "";
      prefs().familyName = String(draft.familyName || "").replace(/^\s+|\s+$/g, "") || "Home Board";
      prefs().weatherPlace = String(draft.weatherPlace || "").replace(/^\s+|\s+$/g, "");
      prefs().weatherUnit = draft.weatherUnit === "celsius" ? "celsius" : "fahrenheit";
      prefs().idlePhotos = draft.idlePhotos === "yes";
      prefs().idleMinutes = parseInt(draft.idleMinutes, 10) || 5;
      prefs().googleClientId = String(draft.googleClientId || "").replace(/^\s+|\s+$/g, "");
      prefs().iftttMakerKey = String((document.getElementById("ifttt-maker") && document.getElementById("ifttt-maker").value) || draft.iftttMakerKey || "").replace(/^\s+|\s+$/g, "");
      if (placeChanged) {
        prefs().weatherLat = null;
        prefs().weatherLon = null;
      }
      setFlash("Settings saved on this iPad.");
      scheduleSave();
      lookupWeather().then(function () { paint(); });
      paint();
    }
  }

  function setVH() {
    var h = window.innerHeight || document.documentElement.clientHeight || 0;
    if (h) document.documentElement.style.setProperty("--vh", (h * 0.01) + "px");
  }

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    if (window.isSecureContext === false) return;
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  function boot() {
    window.HomeBoardDB.load().then(function (stored) {
      state.data = Model.normalizeData(stored && stored.version ? stored : Model.seed());
      state.anchor = ymd(new Date());
      state.online = navigator.onLine !== false;
      state.settingsDraft = settingsDraftFromPrefs();
      var hashed = hashSection();
      var raw = String(location.hash || "").replace("#", "");
      if (raw === "chores") hashed = "tasks";
      if (raw === "meals" || raw === "recipes" || raw === "photos" || raw === "sleep") hashed = "home";
      if (handleImportRoute()) {
        /* URL import already chose Lists or Tasks and cleaned the hash. */
      } else if (Model.CAL_VIEWS[raw]) {
        prefs().section = "calendar";
        prefs().view = raw;
      } else if (hashed) prefs().section = hashed;
      else if (!location.hash) location.replace("#" + prefs().section);
      if (prefs().weatherCache) state.weather = prefs().weatherCache;
      scheduleSave();
      paint();
      registerSW();
      refreshDue();
      startSharedSync();
      refreshSyncStatus();
      lookupWeather().then(function () { requestPaint(); });
    }).catch(function (err) {
      showBoot("Home Board could not open saved data. " + (err && err.message ? err.message : ""));
    });
  }

  window.onerror = function (msg) {
    showBoot("Home Board hit a problem and may need a reload. " + msg);
  };
  setVH();
  window.addEventListener("resize", setVH);
  window.addEventListener("orientationchange", function () { setTimeout(setVH, 250); });
  window.addEventListener("hashchange", function () {
    var v = hashSection();
    var raw = String(location.hash || "").replace("#", "");
    if (!state.data) return;
    if (handleImportRoute()) {
      paint();
      return;
    }
    if (raw === "chores") v = "tasks";
    if (raw === "meals" || raw === "recipes" || raw === "photos" || raw === "sleep") v = "home";
    if (Model.CAL_VIEWS[raw]) {
      prefs().section = "calendar";
      prefs().view = raw;
      scheduleSave();
      paint();
      return;
    }
    if (!v || prefs().section === v) return;
    prefs().section = v;
    if (v === "settings") {
      state.settingsDraft = settingsDraftFromPrefs();
      refreshSyncStatus();
    }
    scheduleSave();
    paint();
  });
  window.addEventListener("online", function () {
    state.online = true;
    lookupWeather().then(function () { requestPaint(); });
    requestPaint();
  });
  window.addEventListener("offline", function () { state.online = false; requestPaint(); });
  window.addEventListener("pagehide", function () {
    if (state.data) window.HomeBoardDB.save(state.data);
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden" && state.data) window.HomeBoardDB.save(state.data);
    if (document.visibilityState === "visible") {
      state.now = new Date();
      updateClock();
      refreshDue();
      lookupWeather().then(function () { requestPaint(); });
      if (state.wakeLock === null && state.wakeMessage.indexOf("Display lock is on") === 0) requestWake();
    }
  });
  document.addEventListener("keydown", function (e) {
    markActive();
    if ((e.key === "Escape" || e.keyCode === 27) && state.sheet) {
      state.sheet = null;
      paint();
    }
  });
  ["pointerdown", "touchstart", "mousedown"].forEach(function (name) {
    document.addEventListener(name, markActive, true);
  });
  setInterval(function () {
    var prev = state.now;
    state.now = new Date();
    updateClock();
    updateNowLine();
    if (!state.data) return;
    if (ymd(prev) !== ymd(state.now)) {
      if (state.anchor === ymd(prev)) state.anchor = ymd(state.now);
      if (!state.sheet) paint();
    } else if (prev.getMinutes() !== state.now.getMinutes() && !state.sheet && !state.idleOn) paint();
    if (state.timer.running) {
      var left = Math.max(0, Math.round((state.timer.endsAt - Date.now()) / 1000));
      state.timer.left = left;
      if (left <= 0) {
        state.timer.running = false;
        setFlash("Timer finished.");
        if (!state.sheet) paint();
      }
    }
    if (state.now.getSeconds() === 0) refreshDue();
  }, 1000);
  weatherTimer = setInterval(function () {
    lookupWeather().then(function () { requestPaint(); });
  }, 30 * 60000);
  idleTimer = setInterval(maybeIdle, 15000);

  root.addEventListener("click", function (e) {
    var node = e.target;
    markActive();
    while (node && node !== root) {
      if (node.getAttribute && node.getAttribute("data-action")) {
        onAction(node.getAttribute("data-action"), node);
        return;
      }
      node = node.parentNode;
    }
  });
  root.addEventListener("submit", function (e) {
    var form = e.target;
    if (form && form.getAttribute && form.getAttribute("data-action")) {
      e.preventDefault();
      onSubmit(form.getAttribute("data-action"), form);
    }
  });
  root.addEventListener("change", function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute("data-action") === "import-file") importFile(t);
    if (t.id === "backup-file") importBackup(t);
    if (t.id === "photo-file") addPhotos(t);
    if (t.getAttribute("data-action") === "cal-person") {
      var cal = calendarById(t.getAttribute("data-id"));
      if (cal) cal.personId = t.value;
      scheduleSave();
      paint();
    }
    if (t.name === "allDay") { captureAll(); paint(); }
    if (t.getAttribute("data-action") === "toggle-widget") {
      var key = t.getAttribute("data-widget");
      prefs().homeWidgets = prefs().homeWidgets || { calendar: true, tasks: true, lists: true };
      prefs().homeWidgets[key] = !!t.checked;
      scheduleSave();
      paint();
    }
  });

  if (!window.HomeBoardICS || !window.HomeBoardDB || !window.HomeBoardModel) showBoot("Home Board could not load its scripts. Reload the page.");
  else boot();
})();
