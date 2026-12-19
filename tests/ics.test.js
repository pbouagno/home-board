"use strict";

var fs = require("fs");
var path = require("path");
var assert = require("assert");
var ics = require("../js/ics.js");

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

function read(name) {
  return fs.readFileSync(path.join(__dirname, "..", "samples", name), "utf8");
}

function byUid(events, uid) {
  var i;
  for (i = 0; i < events.length; i++) {
    if (events[i].uid === uid) return events[i];
  }
  return null;
}

function range(start, end) {
  var s = start.split("-");
  var e = end.split("-");
  return {
    startDate: start,
    endDate: end,
    startUtc: Date.UTC(+s[0], +s[1] - 1, +s[2]),
    endUtc: Date.UTC(+e[0], +e[1] - 1, +e[2])
  };
}

function walls(master, zones, span) {
  return ics.occurrences(master, zones, span).map(function (item) { return item.wall + " " + item.summary; });
}

function occs(master, zones, span) {
  return ics.occurrences(master, zones, span);
}

var wide = range("2020-01-01", "2040-01-01");

(function basicFile() {
  var parsed = ics.parseICS(read("basic.ics"));
  var fold, trip, found;
  eq(parsed.errors, [], "basic.ics has no errors");
  eq(parsed.calendarName, "Basic sample", "basic calendar name");
  eq(parsed.events.length, 2, "basic event count ignores VALARM");
  fold = byUid(parsed.events, "fold@test");
  check(!!fold, "fold event exists");
  eq(fold.summary, "Cats, dogs", "escaped comma in summary");
  eq(fold.location, "Kitchen, side door", "escaped comma in location");
  eq(fold.description, "This calendar feed is folded for transport.\nSecond line", "folded description and escaped newline");
  check(fold.description.indexOf("Alarm") === -1, "alarm text is not the description");
  found = occs(fold, parsed.zones, wide);
  eq(found.length, 1, "one timed instance");
  eq(found[0].startUtc, Date.UTC(2026, 0, 15, 15, 0, 0), "Z start");
  eq(found[0].endUtc - found[0].startUtc, 90 * 60000, "90 minute duration");
  trip = byUid(parsed.events, "trip@test");
  found = occs(trip, parsed.zones, wide);
  eq(found.length, 1, "one all-day trip");
  eq(found[0].allDay, true, "trip is all day");
  eq(found[0].startDate, "2026-01-20", "trip starts Jan 20");
  eq(found[0].endDate, "2026-01-22", "trip end is exclusive Jan 22");
  eq(occs(trip, parsed.zones, range("2026-01-21", "2026-01-22")).length, 1, "trip visible on the middle day");
  eq(occs(trip, parsed.zones, range("2026-01-22", "2026-01-23")).length, 0, "trip hidden on the exclusive end date");
})();

(function inlineFoldSpace() {
  var text = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:sp@test\nSUMMARY:Hello \n world\nDTSTART:20260101T000000Z\nEND:VEVENT\nEND:VCALENDAR\n";
  var parsed = ics.parseICS(text);
  eq(parsed.events[0].summary, "Hello world", "space before a fold is kept");
})();

(function timezones() {
  var parsed = ics.parseICS(read("timezone.ics"));
  var winter, summer, monday, list;
  eq(parsed.errors, [], "timezone.ics errors");
  check(!!parsed.zones["America/New_York"], "New York zone compiled");
  winter = occs(byUid(parsed.events, "winter@test"), parsed.zones, wide)[0];
  summer = occs(byUid(parsed.events, "summer@test"), parsed.zones, wide)[0];
  eq(winter.wall, "2026-01-15 09:00", "winter wall time");
  eq(winter.startUtc, Date.UTC(2026, 0, 15, 14, 0, 0), "EST is UTC-5");
  eq(summer.wall, "2026-07-15 09:00", "summer wall time");
  eq(summer.startUtc, Date.UTC(2026, 6, 15, 13, 0, 0), "EDT is UTC-4");
  monday = byUid(parsed.events, "dst-week@test");
  list = occs(monday, parsed.zones, wide);
  eq(list.map(function (item) { return item.wall; }), ["2026-03-02 09:00", "2026-03-09 09:00"], "weekly wall clock stays 09:00 across DST");
  eq(list[0].startUtc, Date.UTC(2026, 2, 2, 14, 0, 0), "March 2 is still EST");
  eq(list[1].startUtc, Date.UTC(2026, 2, 9, 13, 0, 0), "March 9 is EDT");
})();

(function recurringFile() {
  var parsed = ics.parseICS(read("recurring.ics"));
  var weekly, monthly, narrow;
  eq(parsed.events.length, 2, "override is grouped onto its series");
  weekly = byUid(parsed.events, "weekly-1@test");
  check(weekly.overrides.length === 1, "one recurrence override");
  eq(walls(weekly, parsed.zones, wide), [
    "2026-01-05 09:00 Weekly",
    "2026-01-12 11:00 Moved later",
    "2026-01-26 09:00 Weekly"
  ], "weekly count, exdate, and moved instance");
  eq(occs(weekly, parsed.zones, wide)[0].startUtc, Date.UTC(2026, 0, 5, 14, 0, 0), "weekly instance instant");
  narrow = occs(weekly, parsed.zones, range("2026-01-26", "2026-01-27"));
  eq(narrow.map(function (item) { return item.wall; }), ["2026-01-26 09:00"], "later COUNT instance still appears in a narrow range");
  monthly = byUid(parsed.events, "monthly-1@test");
  eq(walls(monthly, parsed.zones, wide), [
    "2026-01-13 15:00 Second Tuesday",
    "2026-02-10 15:00 Second Tuesday",
    "2026-03-10 15:00 Second Tuesday"
  ], "monthly second Tuesday");
})();

(function rulesFile() {
  var parsed = ics.parseICS(read("rules.ics"));
  var zones = parsed.zones;
  function event(uid) { return byUid(parsed.events, uid); }
  function dates(uid, span) {
    return occs(event(uid), zones, span || wide).map(function (item) { return item.wall; });
  }
  eq(dates("daily-until@test"), [
    "2026-01-01 10:00",
    "2026-01-03 10:00",
    "2026-01-05 10:00",
    "2026-01-07 10:00"
  ], "daily interval and inclusive UNTIL");
  eq(dates("last-fri@test"), ["2026-01-30", "2026-02-27", "2026-03-27"], "last Friday of the month");
  eq(dates("leap@test"), ["2028-02-29", "2032-02-29"], "yearly leap day skips non-leap years");
  eq(dates("weekdays@test"), [
    "2026-01-05 09:00",
    "2026-01-06 09:00",
    "2026-01-07 09:00",
    "2026-01-08 09:00",
    "2026-01-09 09:00"
  ], "weekday BYDAY count stops before the weekend");
  eq(dates("setpos@test"), ["2026-01-30", "2026-02-27"], "BYSETPOS last weekday");
  eq(dates("thanks@test"), ["2026-11-26", "2027-11-25"], "yearly nth weekday of a month");
  eq(dates("trashday@test"), ["2026-01-01", "2026-01-08", "2026-01-15"], "all-day weekly");
  eq(dates("rdate@test"), ["2026-04-01", "2026-04-02"], "RDATE adds a date beside COUNT");
  eq(occs(event("cancel@test"), zones, wide).length, 0, "cancelled series is hidden");
  eq(dates("cancelone@test"), ["2026-02-01 12:00", "2026-02-03 12:00"], "cancelled instance is removed");
  var bell = occs(event("bell@test"), zones, wide)[0];
  eq(bell.startUtc, Date.UTC(2026, 2, 1, 15, 0, 0), "missing DTEND keeps the start");
  eq(bell.endUtc, bell.startUtc, "missing DTEND has zero duration");
  var lesson = occs(event("lesson@test"), zones, wide)[0];
  eq(lesson.endUtc - lesson.startUtc, 45 * 60000, "DURATION of 45 minutes");
  eq(dates("float-ex@test"), ["2026-03-02 09:00", "2026-03-04 09:00"], "floating EXDATE removes the middle day");
  check(event("partial@test").partialRule === true, "BYHOUR is marked as simplified");
  eq(occs(event("partial@test"), zones, wide).length, 2, "simplified rule still expands the base repeat");
  check(event("mars@test").unresolvedTz === true, "unknown time zone is flagged");
  eq(occs(event("mars@test"), zones, wide).length, 1, "unknown time zone still shows the event");
})();

(function fastForward() {
  var text = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:far-daily@test",
    "SUMMARY:Far",
    "DTSTART:20200101T090000Z",
    "DTEND:20200101T100000Z",
    "RRULE:FREQ=DAILY",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:far-week@test",
    "SUMMARY:Far Monday",
    "DTSTART:20200106T090000Z",
    "DTEND:20200106T100000Z",
    "RRULE:FREQ=WEEKLY;BYDAY=MO",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:moved-in@test",
    "SUMMARY:Original",
    "DTSTART:20260101T090000Z",
    "DTEND:20260101T100000Z",
    "RRULE:FREQ=WEEKLY;BYDAY=TH;COUNT=8",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:moved-in@test",
    "RECURRENCE-ID:20260101T090000Z",
    "DTSTART:20260202T150000Z",
    "DTEND:20260202T160000Z",
    "SUMMARY:Moved into February",
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
  var parsed = ics.parseICS(text);
  var daily = occs(byUid(parsed.events, "far-daily@test"), parsed.zones, range("2026-12-16", "2026-12-17"));
  var monday = occs(byUid(parsed.events, "far-week@test"), parsed.zones, range("2026-12-14", "2026-12-15"));
  var moved = occs(byUid(parsed.events, "moved-in@test"), parsed.zones, range("2026-02-01", "2026-02-08"));
  var january = occs(byUid(parsed.events, "moved-in@test"), parsed.zones, range("2026-01-01", "2026-01-02"));
  eq(daily.map(function (item) { return item.wall; }), ["2026-12-16 09:00"], "daily fast-forward lands on the viewed day");
  eq(monday.map(function (item) { return item.wall; }), ["2026-12-14 09:00"], "weekly fast-forward lands on a later Monday");
  eq(moved.map(function (item) { return item.wall + " " + item.summary; }), [
    "2026-02-02 15:00 Moved into February",
    "2026-02-05 09:00 Original"
  ], "override moved into February while the later Thursday stays");
  eq(january.length, 0, "moved override leaves its original day empty");
})();

(function parityAcrossYears() {
  var text = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:step@test\nSUMMARY:Step\nDTSTART:20200101T090000Z\nDTEND:20200101T100000Z\nRRULE:FREQ=DAILY;INTERVAL=2\nEND:VEVENT\nEND:VCALENDAR\n";
  var parsed = ics.parseICS(text);
  var start = Date.UTC(2020, 0, 1);
  var target = Date.UTC(2026, 11, 16);
  var diff = Math.round((target - start) / 86400000);
  var hit = occs(parsed.events[0], parsed.zones, range("2026-12-16", "2026-12-17"));
  var neighborDay = diff % 2 === 0 ? "2026-12-17" : "2026-12-16";
  var neighbor = diff % 2 === 0 ? "2026-12-16" : "2026-12-15";
  eq(hit.length, diff % 2 === 0 ? 1 : 0, "interval alignment for " + neighbor + " vs " + neighborDay);
  if (diff % 2 === 0) eq(hit[0].wall, "2026-12-16 09:00", "even span includes the day");
  else eq(occs(parsed.events[0], parsed.zones, range("2026-12-15", "2026-12-16"))[0].wall, "2026-12-15 09:00", "odd span includes the previous day");
})();

(function familySample() {
  var parsed = ics.parseICS(read("family-sample.ics"));
  var grandma, market;
  eq(parsed.calendarName, "Bundled sample", "family sample name");
  check(parsed.events.length >= 4, "family sample has several events");
  grandma = byUid(parsed.events, "grandma@sample");
  eq(
    occs(grandma, parsed.zones, range("2026-12-20", "2026-12-21")).map(function (item) { return item.startUtc; }),
    [Date.UTC(2026, 11, 20, 16, 0, 0)],
    "Sunday call is 11:00 New York"
  );
  eq(occs(grandma, parsed.zones, range("2026-12-27", "2026-12-28")).length, 0, "exception Sunday is skipped");
  market = byUid(parsed.events, "market@sample");
  eq(occs(market, parsed.zones, range("2026-12-01", "2026-12-31")).map(function (item) { return item.startDate; }), ["2026-12-05"], "first Saturday in December");
  eq(occs(market, parsed.zones, range("2027-01-01", "2027-01-31"))[0].startDate, "2027-01-02", "first Saturday in January");
})();

(function urls() {
  eq(ics.normalizeFeedUrl("  webcal://p01-caldav.icloud.com/published/2/abc  "), "https://p01-caldav.icloud.com/published/2/abc", "webcal becomes https");
  eq(ics.normalizeFeedUrl("webcals://calendar.google.com/calendar/ical/x/basic.ics"), "https://calendar.google.com/calendar/ical/x/basic.ics", "webcals becomes https");
  eq(ics.normalizeFeedUrl("https://calendar.google.com/calendar/ical/x/basic.ics"), "https://calendar.google.com/calendar/ical/x/basic.ics", "https is unchanged");
  eq(ics.normalizeFeedUrl("   "), "", "blank url");
})();

(function multiDayTimedOverlap() {
  var text = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:long@test\nSUMMARY:Overnight\nDTSTART:20260501T220000Z\nDTEND:20260502T060000Z\nEND:VEVENT\nEND:VCALENDAR\n";
  var parsed = ics.parseICS(text);
  eq(occs(parsed.events[0], parsed.zones, range("2026-05-02", "2026-05-03")).length, 1, "overnight event is visible the morning it ends");
})();

if (failures) {
  console.error(failures + " failed");
  process.exit(1);
}
console.log("ics tests passed");
