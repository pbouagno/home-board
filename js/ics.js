/* Home Board iCalendar reader.
   Practical subset of RFC 5545: unfolding, all-day events, time zones,
   daily/weekly/monthly/yearly repeats, EXDATE, RDATE, and RECURRENCE-ID.
   No optional chaining or other syntax newer than iPadOS 12. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HomeBoardICS = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MAX_STEPS = 20000;
  var DAY_MS = 86400000;
  var DAY_NAMES = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  function pad2(n) {
    n = String(n);
    return n.length < 2 ? "0" + n : n;
  }

  function ymd(p) {
    return p.y + "-" + pad2(p.m) + "-" + pad2(p.d);
  }

  function hm(p) {
    return pad2(p.hh || 0) + ":" + pad2(p.mm || 0);
  }

  function cloneParts(p) {
    return {
      y: p.y,
      m: p.m,
      d: p.d,
      hh: p.hh || 0,
      mm: p.mm || 0,
      ss: p.ss || 0,
      utc: !!p.utc,
      allDay: !!p.allDay,
      tzid: p.tzid || null
    };
  }

  function dateOnly(p) {
    return { y: p.y, m: p.m, d: p.d, hh: 0, mm: 0, ss: 0 };
  }

  function compareParts(a, b) {
    var fields = ["y", "m", "d", "hh", "mm", "ss"];
    var i, da, db;
    for (i = 0; i < fields.length; i++) {
      da = a[fields[i]] || 0;
      db = b[fields[i]] || 0;
      if (da < db) return -1;
      if (da > db) return 1;
    }
    return 0;
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function weekday(p) {
    return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  }

  function addDaysParts(p, days) {
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
    var next = cloneParts(p);
    next.y = dt.getUTCFullYear();
    next.m = dt.getUTCMonth() + 1;
    next.d = dt.getUTCDate();
    return next;
  }

  function daysBetween(a, b) {
    var ua = Date.UTC(a.y, a.m - 1, a.d);
    var ub = Date.UTC(b.y, b.m - 1, b.d);
    return Math.round((ub - ua) / DAY_MS);
  }

  function parseYMD(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    return { y: +m[1], m: +m[2], d: +m[3], hh: 0, mm: 0, ss: 0 };
  }

  function nthWeekdayOfMonth(year, month, nth, day) {
    var dim = daysInMonth(year, month);
    var firstWd, lastWd, result;
    if (nth > 0) {
      firstWd = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
      result = 1 + ((day - firstWd + 7) % 7) + (nth - 1) * 7;
      if (result > dim) return null;
      return result;
    }
    lastWd = new Date(Date.UTC(year, month - 1, dim)).getUTCDay();
    result = dim - ((lastWd - day + 7) % 7) + (nth + 1) * 7;
    if (result < 1 || result > dim) return null;
    return result;
  }

  function unfold(text) {
    var s = String(text || "").replace(/^\uFEFF/, "");
    s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    s = s.replace(/\n[ \t]/g, "");
    return s;
  }

  function unescapeText(s) {
    var out = "";
    var i, n;
    s = String(s || "");
    for (i = 0; i < s.length; i++) {
      if (s.charAt(i) === "\\" && i + 1 < s.length) {
        n = s.charAt(i + 1);
        if (n === "n" || n === "N") out += "\n";
        else if (n === "\\") out += "\\";
        else if (n === ",") out += ",";
        else if (n === ";") out += ";";
        else out += n;
        i++;
      } else {
        out += s.charAt(i);
      }
    }
    return out;
  }

  function splitNameValue(line) {
    var inQuote = false;
    var i, c;
    for (i = 0; i < line.length; i++) {
      c = line.charAt(i);
      if (c === '"') inQuote = !inQuote;
      else if (c === ":" && !inQuote) {
        return { left: line.slice(0, i), value: line.slice(i + 1) };
      }
    }
    return null;
  }

  function parseLeft(left) {
    var name = "";
    var params = {};
    var i = 0;
    var key, val;
    while (i < left.length && left.charAt(i) !== ";") {
      name += left.charAt(i);
      i++;
    }
    while (i < left.length) {
      if (left.charAt(i) === ";") i++;
      key = "";
      while (i < left.length && left.charAt(i) !== "=" && left.charAt(i) !== ";") {
        key += left.charAt(i);
        i++;
      }
      key = key.toUpperCase();
      val = "";
      if (left.charAt(i) === "=") {
        i++;
        if (left.charAt(i) === '"') {
          i++;
          while (i < left.length && left.charAt(i) !== '"') {
            val += left.charAt(i);
            i++;
          }
          if (left.charAt(i) === '"') i++;
        } else {
          while (i < left.length && left.charAt(i) !== ";") {
            val += left.charAt(i);
            i++;
          }
        }
      }
      if (key) params[key] = val;
    }
    return { name: name.toUpperCase(), params: params };
  }

  function parseDateValue(value, params) {
    var v = String(value || "").replace(/^\s+|\s+$/g, "");
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/.exec(v);
    var dateOnly, allDay;
    params = params || {};
    if (!m) return null;
    dateOnly = !m[4];
    allDay = params.VALUE === "DATE" || dateOnly;
    if (params.VALUE === "DATE-TIME") allDay = false;
    return {
      y: +m[1],
      m: +m[2],
      d: +m[3],
      hh: m[4] ? +m[4] : 0,
      mm: m[5] ? +m[5] : 0,
      ss: m[6] ? +m[6] : 0,
      utc: !!m[7],
      allDay: allDay,
      tzid: params.TZID || null
    };
  }

  function parseNumList(s) {
    var out = [];
    String(s || "").split(",").forEach(function (part) {
      var n = parseInt(part, 10);
      if (!isNaN(n)) out.push(n);
    });
    return out;
  }

  function parseByday(s) {
    var out = [];
    String(s || "").split(",").forEach(function (part) {
      var m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(part.replace(/^\s+|\s+$/g, "").toUpperCase());
      if (!m) return;
      out.push({ n: m[1] ? parseInt(m[1], 10) : 0, day: DAY_NAMES[m[2]] });
    });
    return out;
  }

  function parseRRule(value) {
    var raw = {};
    var supported = { DAILY: 1, WEEKLY: 1, MONTHLY: 1, YEARLY: 1 };
    var rule;
    String(value || "").split(";").forEach(function (part) {
      var idx;
      part = part.replace(/^\s+|\s+$/g, "");
      idx = part.indexOf("=");
      if (idx === -1) return;
      raw[part.slice(0, idx).toUpperCase()] = part.slice(idx + 1);
    });
    if (!raw.FREQ || !supported[raw.FREQ.toUpperCase()]) return { unsupported: true, raw: raw };
    rule = {
      freq: raw.FREQ.toUpperCase(),
      interval: raw.INTERVAL ? Math.max(1, parseInt(raw.INTERVAL, 10) || 1) : 1,
      count: raw.COUNT ? parseInt(raw.COUNT, 10) : null,
      until: raw.UNTIL ? parseDateValue(raw.UNTIL, {}) : null,
      byday: raw.BYDAY ? parseByday(raw.BYDAY) : [],
      bymonth: raw.BYMONTH ? parseNumList(raw.BYMONTH) : [],
      bymonthday: raw.BYMONTHDAY ? parseNumList(raw.BYMONTHDAY) : [],
      bysetpos: raw.BYSETPOS ? parseNumList(raw.BYSETPOS) : [],
      wkst: raw.WKST && DAY_NAMES[raw.WKST.toUpperCase()] !== undefined ? DAY_NAMES[raw.WKST.toUpperCase()] : 1,
      partial: false
    };
    if (isNaN(rule.count)) rule.count = null;
    ["BYHOUR", "BYMINUTE", "BYSECOND", "BYWEEKNO", "BYYEARDAY"].forEach(function (key) {
      if (raw[key]) rule.partial = true;
    });
    return rule;
  }

  function parseDuration(value) {
    var m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(value || "").toUpperCase());
    var sign, ms;
    if (!m) return null;
    sign = m[1] === "-" ? -1 : 1;
    ms = 0;
    if (m[2]) ms += parseInt(m[2], 10) * 7 * DAY_MS;
    if (m[3]) ms += parseInt(m[3], 10) * DAY_MS;
    if (m[4]) ms += parseInt(m[4], 10) * 3600000;
    if (m[5]) ms += parseInt(m[5], 10) * 60000;
    if (m[6]) ms += parseInt(m[6], 10) * 1000;
    return sign * ms;
  }

  function parseOffset(value) {
    var m = /^([+-])(\d{2})(\d{2})$/.exec(String(value || "").replace(/^\s+|\s+$/g, ""));
    var mins;
    if (!m) return 0;
    mins = parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
    return m[1] === "-" ? -mins : mins;
  }

  function blankEvent() {
    return {
      uid: "",
      summary: "",
      description: "",
      location: "",
      status: "",
      allDay: false,
      utc: false,
      tzid: null,
      start: null,
      end: null,
      explicitDuration: false,
      durationMs: 0,
      durationDays: 1,
      rrule: null,
      exdates: [],
      rdates: [],
      recurrenceId: null,
      partialRule: false,
      unresolvedTz: false,
      overrides: []
    };
  }

  function findZone(zones, tzid) {
    var lower, key;
    if (!tzid || !zones) return null;
    if (zones[tzid]) return zones[tzid];
    lower = String(tzid).toLowerCase();
    for (key in zones) {
      if (Object.prototype.hasOwnProperty.call(zones, key) && String(key).toLowerCase() === lower) return zones[key];
    }
    return null;
  }

  function canonicalZoneId(zones, tzid) {
    var zone = findZone(zones, tzid);
    return zone ? zone.id : tzid;
  }

  function offsetAt(zone, utc) {
    var off = zone.initialOffset;
    var i;
    for (i = 0; i < zone.transitions.length; i++) {
      if (zone.transitions[i].utc <= utc) off = zone.transitions[i].offset;
      else break;
    }
    return off;
  }

  function wallToUtc(zone, parts) {
    var asUTC = Date.UTC(parts.y, parts.m - 1, parts.d, parts.hh || 0, parts.mm || 0, parts.ss || 0);
    var matches = [];
    var i, off, utc, resolved, forward;
    if (!zone || !zone.offsets || !zone.offsets.length) return asUTC;
    for (i = 0; i < zone.offsets.length; i++) {
      off = zone.offsets[i];
      utc = asUTC - off * 60000;
      if (offsetAt(zone, utc) === off) matches.push({ off: off, utc: utc });
    }
    if (matches.length) {
      matches.sort(function (a, b) { return a.utc - b.utc; });
      return matches[0].utc;
    }
    forward = offsetAt(zone, asUTC + 3 * 3600000);
    if (forward === null || forward === undefined) forward = zone.initialOffset || 0;
    return asUTC - forward * 60000;
  }

  function toDisplayUtc(parts, master, zones) {
    var tzid, zone;
    if (!parts) return 0;
    if (parts.utc) return Date.UTC(parts.y, parts.m - 1, parts.d, parts.hh || 0, parts.mm || 0, parts.ss || 0);
    tzid = parts.tzid || (master && master.tzid) || null;
    if (!tzid && master && master.utc) {
      return Date.UTC(parts.y, parts.m - 1, parts.d, parts.hh || 0, parts.mm || 0, parts.ss || 0);
    }
    zone = tzid ? findZone(zones, tzid) : null;
    if (zone) return wallToUtc(zone, parts);
    return new Date(parts.y, parts.m - 1, parts.d, parts.hh || 0, parts.mm || 0, parts.ss || 0).getTime();
  }

  function occurrenceKey(parts, master, zones) {
    if ((master && master.allDay) || parts.allDay) return "d:" + ymd(parts);
    return "t:" + String(toDisplayUtc(parts, master, zones));
  }

  function daysFromByday(year, month, byday) {
    var dim = daysInMonth(year, month);
    var out = [];
    var i, b, day, d, wd;
    for (i = 0; i < byday.length; i++) {
      b = byday[i];
      if (b.n) {
        day = nthWeekdayOfMonth(year, month, b.n, b.day);
        if (day) out.push(day);
      } else {
        wd = b.day;
        for (d = 1; d <= dim; d++) {
          if (weekday({ y: year, m: month, d: d }) === wd) out.push(d);
        }
      }
    }
    return out;
  }

  function monthDayMatch(parts, list) {
    var dim = daysInMonth(parts.y, parts.m);
    var i, n, day;
    if (!list || !list.length) return true;
    for (i = 0; i < list.length; i++) {
      n = list[i];
      day = n > 0 ? n : dim + n + 1;
      if (day === parts.d) return true;
    }
    return false;
  }

  function uniqueParts(list) {
    var seen = {};
    var out = [];
    var i, key;
    for (i = 0; i < list.length; i++) {
      key = ymd(list[i]) + "T" + (list[i].hh || 0) + ":" + (list[i].mm || 0) + ":" + (list[i].ss || 0);
      if (seen[key]) continue;
      seen[key] = true;
      out.push(list[i]);
    }
    return out;
  }

  function applySetpos(list, setpos) {
    var out = [];
    var seen = {};
    var i, n, idx, item, key;
    if (!setpos || !setpos.length) return list;
    for (i = 0; i < setpos.length; i++) {
      n = setpos[i];
      idx = n > 0 ? n - 1 : list.length + n;
      if (idx < 0 || idx >= list.length) continue;
      item = list[idx];
      key = ymd(item) + "T" + item.hh;
      if (seen[key]) continue;
      seen[key] = true;
      out.push(item);
    }
    out.sort(compareParts);
    return out;
  }

  function daysInMonthForRule(year, month, master, rule) {
    var dim = daysInMonth(year, month);
    var days = null;
    var bydayDays, set, i, d;
    if (rule.bymonth.length && rule.bymonth.indexOf(month) === -1) return [];
    if (rule.bymonthday.length) {
      days = [];
      for (i = 0; i < rule.bymonthday.length; i++) {
        d = rule.bymonthday[i] > 0 ? rule.bymonthday[i] : dim + rule.bymonthday[i] + 1;
        if (d >= 1 && d <= dim) days.push(d);
      }
    }
    if (rule.byday.length) {
      bydayDays = daysFromByday(year, month, rule.byday);
      if (days) {
        set = {};
        days.forEach(function (n) { set[n] = true; });
        days = bydayDays.filter(function (n) { return set[n]; });
      } else {
        days = bydayDays;
      }
    }
    if (!days) {
      if (master.start.d >= 1 && master.start.d <= dim) days = [master.start.d];
      else days = [];
    }
    return uniqueParts(days.map(function (day) {
      return {
        y: year,
        m: month,
        d: day,
        hh: master.start.hh || 0,
        mm: master.start.mm || 0,
        ss: master.start.ss || 0
      };
    })).sort(compareParts);
  }

  function observanceDates(obs) {
    var dates = [];
    var rule, interval, year, months, mi, m, days, di, dim, day, parts;
    if (!obs.start) return dates;
    if (!obs.rrule) {
      dates.push(cloneParts(obs.start));
    } else {
      rule = obs.rrule;
      interval = rule.interval || 1;
      if (rule.freq !== "YEARLY") {
        dates.push(cloneParts(obs.start));
      } else {
        for (year = obs.start.y; year <= 2050; year += interval) {
          months = rule.bymonth.length ? rule.bymonth : [obs.start.m];
          for (mi = 0; mi < months.length; mi++) {
            m = months[mi];
            dim = daysInMonth(year, m);
            days = [];
            if (rule.byday.length) days = daysFromByday(year, m, rule.byday);
            else if (rule.bymonthday.length) {
              rule.bymonthday.forEach(function (n) {
                var resolved = n > 0 ? n : dim + n + 1;
                if (resolved >= 1 && resolved <= dim) days.push(resolved);
              });
            } else if (obs.start.d <= dim) days = [obs.start.d];
            for (di = 0; di < days.length; di++) {
              day = days[di];
              parts = {
                y: year,
                m: m,
                d: day,
                hh: obs.start.hh || 0,
                mm: obs.start.mm || 0,
                ss: obs.start.ss || 0
              };
              if (compareParts(parts, obs.start) < 0) continue;
              dates.push(parts);
            }
          }
        }
      }
    }
    (obs.rdates || []).forEach(function (rd) {
      var extra = cloneParts(rd);
      extra.hh = obs.start.hh || 0;
      extra.mm = obs.start.mm || 0;
      extra.ss = obs.start.ss || 0;
      dates.push(extra);
    });
    return dates;
  }

  function compileZone(raw) {
    var transitions = [];
    var map = {};
    var offsets = [];
    var i, obs, dates, d, utc, t, keys, list, initial;
    for (i = 0; i < raw.observances.length; i++) {
      obs = raw.observances[i];
      if (!obs.start) continue;
      dates = observanceDates(obs);
      for (d = 0; d < dates.length; d++) {
        utc = Date.UTC(dates[d].y, dates[d].m - 1, dates[d].d, dates[d].hh || 0, dates[d].mm || 0, dates[d].ss || 0) - obs.offsetFrom * 60000;
        map[String(utc)] = { utc: utc, offset: obs.offsetTo, offsetFrom: obs.offsetFrom };
        offsets.push(obs.offsetTo);
        offsets.push(obs.offsetFrom);
      }
    }
    keys = Object.keys(map);
    keys.sort(function (a, b) { return Number(a) - Number(b); });
    for (i = 0; i < keys.length; i++) transitions.push(map[keys[i]]);
    initial = transitions.length ? transitions[0].offsetFrom : 0;
    offsets.push(initial);
    list = [];
    map = {};
    for (i = 0; i < offsets.length; i++) {
      if (map[String(offsets[i])]) continue;
      map[String(offsets[i])] = true;
      list.push(offsets[i]);
    }
    return { id: raw.id, initialOffset: initial, transitions: transitions, offsets: list };
  }

  function splitDateList(value, params) {
    var out = [];
    String(value || "").split(",").forEach(function (piece) {
      var spec = parseDateValue(piece, params);
      if (spec) out.push(spec);
    });
    return out;
  }

  function assignEvent(ev, name, value, params) {
    var spec, listed, dur;
    if (name === "UID") ev.uid = value;
    else if (name === "SUMMARY") ev.summary = unescapeText(value);
    else if (name === "DESCRIPTION") ev.description = unescapeText(value);
    else if (name === "LOCATION") ev.location = unescapeText(value);
    else if (name === "STATUS") ev.status = String(value || "").toUpperCase();
    else if (name === "DTSTART") {
      spec = parseDateValue(value, params);
      if (spec) {
        ev.start = spec;
        ev.allDay = !!spec.allDay;
        ev.utc = !!spec.utc && !spec.allDay;
        ev.tzid = spec.tzid || null;
      }
    } else if (name === "DTEND") {
      spec = parseDateValue(value, params);
      if (spec) ev.end = spec;
    } else if (name === "DURATION") {
      dur = parseDuration(value);
      if (dur !== null) {
        ev.durationMs = dur;
        ev.explicitDuration = true;
      }
    } else if (name === "RRULE") {
      ev.rrule = parseRRule(value);
      if (ev.rrule && ev.rrule.unsupported) {
        ev.partialRule = true;
        ev.rrule = null;
      } else if (ev.rrule && ev.rrule.partial) ev.partialRule = true;
    } else if (name === "EXDATE") {
      listed = splitDateList(value, params);
      ev.exdates = ev.exdates.concat(listed);
    } else if (name === "RDATE") {
      listed = splitDateList(value, params);
      ev.rdates = ev.rdates.concat(listed);
    } else if (name === "RECURRENCE-ID") {
      spec = parseDateValue(value, params);
      if (spec) ev.recurrenceId = spec;
    }
  }

  function finalizeEvent(ev, zones) {
    var endUtc, startUtc, diff;
    if (!ev.start) return null;
    if (!ev.uid) ev.uid = "local-" + ymd(ev.start) + "-" + Math.random().toString(36).slice(2, 8);
    ev.allDay = !!ev.start.allDay;
    ev.utc = !!ev.start.utc && !ev.allDay;
    ev.tzid = ev.start.tzid || ev.tzid || null;
    if (ev.tzid) ev.tzid = canonicalZoneId(zones, ev.tzid) || ev.tzid;
    ev.unresolvedTz = !!(ev.tzid && !findZone(zones, ev.tzid));
    if (ev.allDay) {
      if (!(ev.end && ev.end.allDay)) ev.end = addDaysParts(ev.start, 1);
      diff = daysBetween(ev.start, ev.end);
      ev.durationDays = diff > 0 ? diff : 1;
      ev.durationMs = 0;
      ev.end = addDaysParts(dateOnly(ev.start), ev.durationDays);
      ev.end.allDay = true;
    } else if (ev.explicitDuration) {
      if (ev.durationMs < 0) ev.durationMs = 0;
    } else if (ev.end && !ev.end.allDay) {
      startUtc = toDisplayUtc(ev.start, ev, zones);
      endUtc = toDisplayUtc(ev.end, ev, zones);
      ev.durationMs = endUtc - startUtc;
      if (ev.durationMs < 0) ev.durationMs = 0;
    } else {
      ev.durationMs = 0;
    }
    if (ev.status === "") ev.status = "CONFIRMED";
    return ev;
  }

  function groupEvents(events) {
    var groups = {};
    var order = [];
    var out = [];
    var i, ev, bucket, masters, overs, primary, m;
    for (i = 0; i < events.length; i++) {
      ev = events[i];
      if (!groups[ev.uid]) {
        groups[ev.uid] = [];
        order.push(ev.uid);
      }
      groups[ev.uid].push(ev);
    }
    for (i = 0; i < order.length; i++) {
      bucket = groups[order[i]];
      masters = [];
      overs = [];
      bucket.forEach(function (item) {
        if (item.recurrenceId) overs.push(item);
        else masters.push(item);
      });
      if (!masters.length) {
        overs.forEach(function (ov) {
          ov.recurrenceId = null;
          ov.overrides = [];
          out.push(ov);
        });
        continue;
      }
      primary = masters[0];
      for (m = 0; m < masters.length; m++) {
        if (masters[m].rrule) primary = masters[m];
      }
      primary.overrides = overs;
      out.push(primary);
      for (m = 0; m < masters.length; m++) {
        if (masters[m] !== primary) {
          masters[m].overrides = [];
          out.push(masters[m]);
        }
      }
    }
    return out;
  }

  function parseICS(text) {
    var errors = [];
    var events = [];
    var zones = {};
    var calendarName = "";
    var calendarTz = "";
    var lines, i, line, split, parsed, name, value, params;
    var stack = [];
    var currentEvent = null;
    var currentZone = null;
    var currentObs = null;
    var raw;

    function top() {
      return stack.length ? stack[stack.length - 1] : "";
    }

    try {
      raw = unfold(text);
      if (raw.indexOf("BEGIN:VCALENDAR") === -1 && raw.indexOf("BEGIN:VEVENT") === -1) {
        errors.push("This file is not an iCalendar document.");
      }
      lines = raw.split("\n");
      for (i = 0; i < lines.length; i++) {
        line = lines[i];
        if (!line) continue;
        split = splitNameValue(line);
        if (!split) continue;
        parsed = parseLeft(split.left);
        name = parsed.name;
        params = parsed.params;
        value = split.value;
        if (name === "BEGIN") {
          stack.push(String(value || "").toUpperCase());
          if (top() === "VEVENT") currentEvent = blankEvent();
          else if (top() === "VTIMEZONE") currentZone = { id: "", observances: [] };
          else if (top() === "STANDARD" || top() === "DAYLIGHT") {
            currentObs = { type: top(), start: null, offsetFrom: 0, offsetTo: 0, rrule: null, rdates: [] };
          }
          continue;
        }
        if (name === "END") {
          if (top() === "VEVENT" && currentEvent) {
            events.push(currentEvent);
            currentEvent = null;
          } else if ((top() === "STANDARD" || top() === "DAYLIGHT") && currentZone && currentObs) {
            currentZone.observances.push(currentObs);
            currentObs = null;
          } else if (top() === "VTIMEZONE" && currentZone) {
            if (currentZone.id) zones[currentZone.id] = compileZone(currentZone);
            currentZone = null;
          }
          stack.pop();
          continue;
        }
        if (top() === "VEVENT" && currentEvent) assignEvent(currentEvent, name, value, params);
        else if (top() === "VTIMEZONE" && currentZone && name === "TZID") currentZone.id = value.replace(/^\s+|\s+$/g, "");
        else if ((top() === "STANDARD" || top() === "DAYLIGHT") && currentObs) {
          if (name === "DTSTART") currentObs.start = parseDateValue(value, params);
          else if (name === "TZOFFSETFROM") currentObs.offsetFrom = parseOffset(value);
          else if (name === "TZOFFSETTO") currentObs.offsetTo = parseOffset(value);
          else if (name === "RRULE") {
            currentObs.rrule = parseRRule(value);
            if (currentObs.rrule && currentObs.rrule.unsupported) currentObs.rrule = null;
          } else if (name === "RDATE") currentObs.rdates = currentObs.rdates.concat(splitDateList(value, params));
        } else if (top() === "VCALENDAR" || top() === "") {
          if (name === "X-WR-CALNAME") calendarName = unescapeText(value).replace(/^\s+|\s+$/g, "");
          else if (name === "X-WR-TIMEZONE") calendarTz = value.replace(/^\s+|\s+$/g, "");
        }
      }
    } catch (err) {
      errors.push("Part of the calendar file could not be read.");
    }

    if (calendarTz && findZone(zones, calendarTz)) {
      calendarTz = canonicalZoneId(zones, calendarTz);
      events.forEach(function (ev) {
        if (ev.start && !ev.start.allDay && !ev.start.utc && !ev.start.tzid) {
          ev.start.tzid = calendarTz;
          ev.tzid = calendarTz;
        }
      });
    }

    events = events.map(function (ev) {
      try {
        return finalizeEvent(ev, zones);
      } catch (err) {
        errors.push("One event could not be read.");
        return null;
      }
    }).filter(Boolean);

    events = groupEvents(events);

    return {
      calendarName: calendarName,
      calendarTimezone: calendarTz,
      events: events,
      zones: zones,
      errors: errors
    };
  }

  function makeInstance(ev, parts, zones) {
    var allDay = !!(ev.allDay || parts.allDay);
    var startUtc = null;
    var endUtc = null;
    var startDate = null;
    var endDate = null;
    var wall;
    if (allDay) {
      startDate = ymd(parts);
      endDate = ymd(addDaysParts(parts, ev.durationDays || 1));
      wall = startDate;
    } else {
      startUtc = toDisplayUtc(parts, ev, zones);
      endUtc = startUtc + (ev.durationMs || 0);
      wall = ymd(parts) + " " + hm(parts);
    }
    return {
      uid: ev.uid,
      summary: ev.summary || "(No title)",
      description: ev.description || "",
      location: ev.location || "",
      status: ev.status || "CONFIRMED",
      allDay: allDay,
      startUtc: startUtc,
      endUtc: endUtc,
      startDate: startDate,
      endDate: endDate,
      wall: wall,
      key: occurrenceKey(parts, ev.allDay ? ev : { allDay: allDay, tzid: ev.tzid, utc: ev.utc }, zones),
      tzid: ev.tzid || null,
      unresolvedTz: !!ev.unresolvedTz,
      partialRule: !!ev.partialRule,
      tentative: ev.status === "TENTATIVE"
    };
  }

  function inRange(inst, range) {
    if (!range) return true;
    if (inst.allDay) {
      if (!range.startDate || !range.endDate) return true;
      return inst.startDate < range.endDate && inst.endDate > range.startDate;
    }
    if (range.startUtc === undefined || range.endUtc === undefined) return true;
    if (inst.endUtc <= inst.startUtc) return inst.startUtc >= range.startUtc && inst.startUtc < range.endUtc;
    return inst.startUtc < range.endUtc && inst.endUtc > range.startUtc;
  }

  function rangeProbe(range, master) {
    var back = 8;
    var base, d;
    if (master.durationDays && master.durationDays + 2 > back) back = master.durationDays + 2;
    if (master.durationMs && Math.ceil(master.durationMs / DAY_MS) + 2 > back) {
      back = Math.ceil(master.durationMs / DAY_MS) + 2;
    }
    if (range && range.startDate) {
      base = parseYMD(range.startDate);
      if (base) return addDaysParts(base, -back);
    }
    d = new Date((range && range.startUtc ? range.startUtc : 0) - back * DAY_MS);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: 0, mm: 0, ss: 0 };
  }

  function startsAfterRange(parts, master, zones, range) {
    var end, limit, utc;
    if (!range) return false;
    if (range.endDate) {
      end = parseYMD(range.endDate);
      if (end) {
        limit = addDaysParts(end, 2);
        if (compareParts(dateOnly(parts), dateOnly(limit)) >= 0) return true;
      }
    }
    if (!master.allDay && range.endUtc !== undefined) {
      utc = toDisplayUtc(parts, master, zones);
      if (utc > range.endUtc + 3 * DAY_MS) return true;
    }
    return false;
  }

  function isExcluded(parts, master, zones) {
    var i, ex, key;
    key = occurrenceKey(parts, master, zones);
    for (i = 0; i < master.exdates.length; i++) {
      ex = master.exdates[i];
      if (master.allDay || ex.allDay) {
        if (ymd(ex) === ymd(parts)) return true;
      } else if (occurrenceKey(ex, master, zones) === key) return true;
    }
    return false;
  }

  function expandParts(master, zones, range) {
    var rule = master.rrule;
    var seen = {};
    var list = [];
    var emitted = 0;
    var guard = 0;

    function remember(parts) {
      var stored = cloneParts(parts);
      var key = occurrenceKey(stored, master, zones);
      if (seen[key]) return;
      seen[key] = true;
      list.push(stored);
    }

    function emit(parts) {
      if (rule && rule.count !== null && emitted >= rule.count) return false;
      if (compareParts(parts, master.start) < 0) return true;
      if (rule && rule.until && isAfterUntil(parts)) return false;
      emitted++;
      remember(parts);
      if (rule && rule.count !== null && emitted >= rule.count) return false;
      return true;
    }

    function isAfterUntil(parts) {
      var until = rule.until;
      var untilUtc, partsUtc;
      if (!until) return false;
      if (master.allDay || until.allDay) return ymd(parts) > ymd(until);
      untilUtc = toDisplayUtc(until, master, zones);
      partsUtc = toDisplayUtc(parts, master, zones);
      return partsUtc > untilUtc;
    }

    function dailyMatch(parts) {
      var wd, i, ok;
      if (rule.bymonth.length && rule.bymonth.indexOf(parts.m) === -1) return false;
      if (rule.bymonthday.length && !monthDayMatch(parts, rule.bymonthday)) return false;
      if (rule.byday.length) {
        wd = weekday(parts);
        ok = false;
        for (i = 0; i < rule.byday.length; i++) {
          if (rule.byday[i].day === wd) ok = true;
        }
        if (!ok) return false;
      }
      return true;
    }

    if (!rule) {
      remember(master.start);
    } else if (rule.freq === "DAILY") {
      expandDaily();
    } else if (rule.freq === "WEEKLY") {
      expandWeekly();
    } else if (rule.freq === "MONTHLY") {
      expandMonthly();
    } else if (rule.freq === "YEARLY") {
      expandYearly();
    } else {
      remember(master.start);
    }

    (master.rdates || []).forEach(function (rd) {
      var extra = cloneParts(rd);
      if (!rd.allDay) {
        extra.hh = rd.hh;
        extra.mm = rd.mm;
        extra.ss = rd.ss;
      } else if (!master.allDay) {
        extra.hh = master.start.hh;
        extra.mm = master.start.mm;
        extra.ss = master.start.ss;
        extra.allDay = false;
      }
      remember(extra);
    });

    return list;

    function expandDaily() {
      var cursor = cloneParts(master.start);
      var probe, diff, steps;
      if (rule.count === null && range) {
        probe = rangeProbe(range, master);
        diff = daysBetween(master.start, probe);
        if (diff > rule.interval) {
          steps = Math.floor(diff / rule.interval) - 1;
          if (steps > 0) cursor = addDaysParts(master.start, steps * rule.interval);
        }
      }
      while (guard++ < MAX_STEPS) {
        if (startsAfterRange(cursor, master, zones, range)) break;
        if (dailyMatch(cursor)) {
          if (!emit(cursor)) break;
        }
        cursor = addDaysParts(cursor, rule.interval);
      }
    }

    function expandWeekly() {
      var wkst = rule.wkst;
      var days = [];
      var seenDays = {};
      var week0, firstW, w, base, di, off, parts, probe, diff, weeks, idx;
      if (rule.byday.length) {
        rule.byday.forEach(function (b) {
          if (seenDays[b.day]) return;
          seenDays[b.day] = true;
          days.push(b.day);
        });
      } else {
        days.push(weekday(master.start));
      }
      days.sort(function (a, b) { return ((a - wkst + 7) % 7) - ((b - wkst + 7) % 7); });
      week0 = addDaysParts(master.start, -((weekday(master.start) - wkst + 7) % 7));
      firstW = 0;
      if (rule.count === null && range) {
        probe = rangeProbe(range, master);
        diff = daysBetween(week0, probe);
        if (diff > 0) {
          weeks = Math.floor(diff / 7);
          idx = Math.floor(weeks / rule.interval) - 1;
          if (idx > 0) firstW = idx;
        }
      }
      for (w = firstW; guard < MAX_STEPS; w++) {
        guard++;
        base = addDaysParts(week0, w * rule.interval * 7);
        if (startsAfterRange(base, master, zones, range)) break;
        for (di = 0; di < days.length; di++) {
          off = (days[di] - wkst + 7) % 7;
          parts = addDaysParts(base, off);
          parts.hh = master.start.hh || 0;
          parts.mm = master.start.mm || 0;
          parts.ss = master.start.ss || 0;
          if (!emit(parts)) return;
        }
      }
    }

    function expandMonthly() {
      var idx = 0;
      var probe, diff, year, month, z, cands, ci;
      if (rule.count === null && range) {
        probe = rangeProbe(range, master);
        diff = (probe.y - master.start.y) * 12 + (probe.m - master.start.m);
        if (diff > rule.interval) {
          idx = Math.floor(diff / rule.interval) - 1;
          if (idx < 0) idx = 0;
        }
      }
      while (guard++ < MAX_STEPS) {
        z = master.start.y * 12 + (master.start.m - 1) + idx * rule.interval;
        year = Math.floor(z / 12);
        month = (z % 12) + 1;
        if (startsAfterRange({ y: year, m: month, d: 1, hh: 0, mm: 0, ss: 0 }, master, zones, range)) break;
        cands = daysInMonthForRule(year, month, master, rule);
        cands = applySetpos(cands, rule.bysetpos);
        for (ci = 0; ci < cands.length; ci++) {
          if (!emit(cands[ci])) return;
        }
        idx++;
      }
    }

    function expandYearly() {
      var idx = 0;
      var probe, year, months, mi, collected, cands, ci;
      if (rule.count === null && range) {
        probe = rangeProbe(range, master);
        if (probe.y - master.start.y > rule.interval) {
          idx = Math.floor((probe.y - master.start.y) / rule.interval) - 1;
          if (idx < 0) idx = 0;
        }
      }
      while (guard++ < MAX_STEPS) {
        year = master.start.y + idx * rule.interval;
        if (startsAfterRange({ y: year, m: 1, d: 1, hh: 0, mm: 0, ss: 0 }, master, zones, range)) break;
        months = rule.bymonth.length ? rule.bymonth.slice() : [master.start.m];
        collected = [];
        for (mi = 0; mi < months.length; mi++) {
          collected = collected.concat(daysInMonthForRule(year, months[mi], master, ruleWithoutMonth(rule)));
        }
        collected = uniqueParts(collected).sort(compareParts);
        cands = applySetpos(collected, rule.bysetpos);
        for (ci = 0; ci < cands.length; ci++) {
          if (!emit(cands[ci])) return;
        }
        idx++;
      }
    }
  }

  function ruleWithoutMonth(rule) {
    return {
      freq: rule.freq,
      interval: rule.interval,
      count: rule.count,
      until: rule.until,
      byday: rule.byday,
      bymonth: [],
      bymonthday: rule.bymonthday,
      bysetpos: [],
      wkst: rule.wkst,
      partial: rule.partial
    };
  }

  function occurrences(master, zones, range) {
    var parts, out, overrides, used, i, ov, key, inst;
    if (!master || !master.start || master.status === "CANCELLED") return [];
    zones = zones || {};
    parts = expandParts(master, zones, range);
    overrides = {};
    (master.overrides || []).forEach(function (item) {
      if (!item.recurrenceId) return;
      overrides[occurrenceKey(item.recurrenceId, master, zones)] = item;
    });
    used = {};
    out = [];
    for (i = 0; i < parts.length; i++) {
      key = occurrenceKey(parts[i], master, zones);
      if (overrides[key]) {
        used[key] = true;
        ov = overrides[key];
        if (ov.status === "CANCELLED") continue;
        if (!ov.summary) ov.summary = master.summary;
        inst = makeInstance(ov, ov.start, zones);
        if (inRange(inst, range)) out.push(inst);
        continue;
      }
      if (isExcluded(parts[i], master, zones)) continue;
      inst = makeInstance(master, parts[i], zones);
      if (inRange(inst, range)) out.push(inst);
    }
    Object.keys(overrides).forEach(function (ovKey) {
      if (used[ovKey]) return;
      ov = overrides[ovKey];
      if (!ov || ov.status === "CANCELLED" || !ov.start) return;
      inst = makeInstance(ov, ov.start, zones);
      if (inRange(inst, range)) out.push(inst);
    });
    out.sort(function (a, b) {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      if (a.allDay && b.allDay) {
        if (a.startDate < b.startDate) return -1;
        if (a.startDate > b.startDate) return 1;
        return 0;
      }
      return (a.startUtc || 0) - (b.startUtc || 0);
    });
    return out;
  }

  function normalizeFeedUrl(input) {
    var s = String(input || "").replace(/^\s+|\s+$/g, "");
    if (!s) return "";
if (s.slice(0, 10).toLowerCase() === "webcals://") return "https://" + s.slice(10);
  if (s.slice(0, 9).toLowerCase() === "webcal://") return "https://" + s.slice(9);
    return s;
  }

  return {
    parseICS: parseICS,
    occurrences: occurrences,
    normalizeFeedUrl: normalizeFeedUrl,
    ymd: ymd
  };
});
