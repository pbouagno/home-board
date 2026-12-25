/* Home Board data: seed, defaults, and migration from version 1 saves.
   Plain script. No optional chaining or other syntax newer than iPadOS 12. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HomeBoardModel = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PALETTE = ["#5E7C94", "#B5684C", "#5E7F66", "#9A7834", "#547089", "#4F7358", "#A85B42", "#8F6E2E"];
  var OLD_PALETTE = {
    "#8AA4B5": "#5E7C94",
    "#C4A484": "#B5684C",
    "#8FBFB2": "#5E7F66",
    "#C49A9A": "#9A7834",
    "#B0A4C4": "#547089",
    "#A8B08A": "#4F7358",
    "#C4B48A": "#8F6E2E",
    "#9BB0C4": "#67849A"
  };
  var SECTIONS = {
    home: 1, calendar: 1, lists: 1, tasks: 1, rewards: 1, settings: 1
  };
  var HIDDEN_SECTIONS = { meals: 1, recipes: 1, photos: 1, sleep: 1, chores: 1 };
  var CAL_VIEWS = { day: 1, week: 1, month: 1, agenda: 1 };
  var MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"];
  var DATA_VERSION = 4;
  var REWARD_ICONS = ["🍦", "🎬", "🌙", "🎲", "🎁", "⭐", "🍪", "🏞️"];

  function pad(n) {
    n = String(n);
    return n.length < 2 ? "0" + n : n;
  }

  function uid(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function ymd(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function startOfWeek(d, weekStart) {
    var copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var delta = (copy.getDay() - weekStart + 7) % 7;
    copy.setDate(copy.getDate() - delta);
    return copy;
  }

  function compactDate(d) {
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  function safeColor(c) {
    return /^#[0-9A-Fa-f]{6}$/.test(c || "") ? c : PALETTE[0];
  }

  function makePerson(name, color, isDemo) {
    return { id: uid("person"), name: name, color: safeColor(color), isDemo: !!isDemo, stars: 0 };
  }

  function makeCalendar(name, source, isDemo) {
    return {
      id: uid("cal"),
      name: name,
      personId: "",
      enabled: true,
      source: source,
      url: "",
      isDemo: !!isDemo,
      lastFetched: 0,
      lastError: "",
      lastErrorDetail: "",
      lastStatus: "",
      eventCount: 0,
      unresolvedTz: false
    };
  }

  function makeList(name, isDemo) {
    return { id: uid("list"), name: name, isDemo: !!isDemo, groups: [] };
  }

  function makeGroup(name) {
    return { id: uid("group"), name: name };
  }

  function defaultSettings(activeListId) {
    return {
      section: "home",
      view: "day",
      weekStart: 0,
      personFilter: "all",
      activeListId: activeListId || "",
      refreshMinutes: 15,
      proxyPrefix: "",
      showSeconds: false,
      installDismissed: false,
      sampleDismissed: false,
      familyName: "Home Board",
      weatherPlace: "",
      weatherLat: null,
      weatherLon: null,
      weatherUnit: "fahrenheit",
      weatherCache: null,
      todayHidden: false,
      idlePhotos: false,
      idleMinutes: 5,
      googleClientId: "",
      taskView: "day",
      sleepReturn: "home",
      homeWidgets: { calendar: true, tasks: true, lists: true }
    };
  }

  function icsApi() {
    if (typeof module === "object" && module.exports) {
      try { return require("./ics.js"); } catch (err) { return null; }
    }
    return (typeof self !== "undefined" && self.HomeBoardICS) || (typeof window !== "undefined" && window.HomeBoardICS) || null;
  }

  function pidOf(people, name) {
    var i;
    for (i = 0; i < people.length; i++) if (people[i].name === name) return people[i].id;
    return "";
  }

  function seedSampleExtras(data) {
    var people = data.people || [];
    var paul = pidOf(people, "Paul") || (people[0] && people[0].id) || "";
    var alex = pidOf(people, "Alex") || (people[1] && people[1].id) || paul;
    var sam = pidOf(people, "Sam") || (people[2] && people[2].id) || paul;
    var jordan = pidOf(people, "Jordan") || (people[3] && people[3].id) || paul;
    var today = new Date();
    var sun = startOfWeek(today, 0);
    var i, day;
    var salmon = {
      id: uid("recipe"),
      title: "Honey soy salmon",
      category: "Dinner",
      ingredients: ["4 salmon fillets", "3 tbsp soy sauce", "2 tbsp honey", "1 tbsp olive oil", "2 cloves garlic", "Steamed rice"],
      directions: "Pat the salmon dry. Whisk soy, honey, oil, and garlic. Bake at 400°F for 12 minutes, brushing with the sauce halfway. Serve with rice.",
      isDemo: true
    };
    var oats = {
      id: uid("recipe"),
      title: "Berry oatmeal",
      category: "Breakfast",
      ingredients: ["2 cups oats", "4 cups milk", "1 cup berries", "Honey", "Pinch of salt"],
      directions: "Simmer oats and milk with salt for 8 minutes. Spoon into bowls and top with berries and honey.",
      isDemo: true
    };
    var wraps = {
      id: uid("recipe"),
      title: "Turkey wraps",
      category: "Lunch",
      ingredients: ["4 tortillas", "Sliced turkey", "Lettuce", "Cheese", "Mustard"],
      directions: "Lay a tortilla flat. Add turkey, cheese, lettuce, and mustard. Roll tightly and slice.",
      isDemo: true
    };
    var apples = {
      id: uid("recipe"),
      title: "Apple slices",
      category: "Snack",
      ingredients: ["2 apples", "Cinnamon"],
      directions: "Wash, core, and slice the apples. Dust with cinnamon.",
      isDemo: true
    };
    data.recipes = (data.recipes || []).concat([salmon, oats, wraps, apples]);
    data.chores = (data.chores || []).concat([
      { id: uid("chore"), title: "Wash laundry", personId: "", stars: 1, days: [0, 1, 2, 3, 4, 5, 6], completions: {}, isDemo: true },
      { id: uid("chore"), title: "Brush teeth", personId: paul, stars: 1, days: [0, 1, 2, 3, 4, 5, 6], completions: {}, isDemo: true },
      { id: uid("chore"), title: "Make bed", personId: paul, stars: 1, days: [0, 1, 2, 3, 4, 5, 6], completions: {}, isDemo: true },
      { id: uid("chore"), title: "Feed the cat", personId: alex, stars: 2, days: [0, 1, 2, 3, 4, 5, 6], completions: {}, isDemo: true },
      { id: uid("chore"), title: "Set the table", personId: alex, stars: 1, days: [1, 2, 3, 4, 5], completions: {}, isDemo: true },
      { id: uid("chore"), title: "Unload dishwasher", personId: sam, stars: 2, days: [0, 1, 2, 3, 4, 5, 6], completions: {}, isDemo: true },
      { id: uid("chore"), title: "Pack lunch", personId: jordan, stars: 1, days: [1, 2, 3, 4, 5], completions: {}, isDemo: true }
    ]);
    data.rewards = (data.rewards || []).concat([
      { id: uid("reward"), title: "Ice cream", stars: 10, icon: "🍦", isDemo: true },
      { id: uid("reward"), title: "Pick the movie", stars: 15, icon: "🎬", isDemo: true },
      { id: uid("reward"), title: "Stay up 30 minutes", stars: 20, icon: "🌙", isDemo: true },
      { id: uid("reward"), title: "New game night", stars: 25, icon: "🎲", isDemo: true }
    ]);
    data.meals = data.meals || [];
    for (i = 0; i < 7; i++) {
      day = ymd(addDays(sun, i));
      data.meals.push({ id: uid("meal"), date: day, slot: "breakfast", recipeId: oats.id, title: oats.title, isDemo: true });
      data.meals.push({ id: uid("meal"), date: day, slot: "lunch", recipeId: wraps.id, title: wraps.title, isDemo: true });
      data.meals.push({ id: uid("meal"), date: day, slot: "dinner", recipeId: i % 2 ? wraps.id : salmon.id, title: i % 2 ? wraps.title : salmon.title, isDemo: true });
      data.meals.push({ id: uid("meal"), date: day, slot: "snack", recipeId: apples.id, title: apples.title, isDemo: true });
    }
    people.forEach(function (person, idx) {
      if (!person.stars) person.stars = [12, 8, 18, 6][idx] || 0;
    });
    return data;
  }

  function seed() {
    var today = new Date();
    var sun = startOfWeek(today, 0);
    var mon = addDays(sun, 1);
    var tue = addDays(sun, 2);
    var fri = addDays(sun, 5);
    var sat = addDays(sun, 6);
    var nextMon = addDays(sun, 8);
    var people = [
      makePerson("Paul", "#5E7C94", true),
      makePerson("Alex", "#B5684C", true),
      makePerson("Sam", "#5E7F66", true),
      makePerson("Jordan", "#9A7834", true)
    ];
    function pid(name) { return pidOf(people, name); }
    var allIds = people.map(function (p) { return p.id; });
    var local = makeCalendar("This iPad", "local", false);
    var sample = makeCalendar("Sample family", "local", true);
    var ics = icsApi();
    var icsText, parsed, events, grocery, todoList, supplies, dairy, produce, thursday, yesterday, todos, data;
    sample.lastStatus = "Sample events stored on this iPad. They are not from Google or iCloud.";
    icsText = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Home Board//Demo//EN",
      "X-WR-CALNAME:Sample family",
      "BEGIN:VEVENT",
      "UID:demo-school@homeboard",
      "SUMMARY:School run",
      "LOCATION:Driveway",
      "DESCRIPTION:Drop-off and pickup window.",
      "DTSTART:" + compactDate(mon) + "T074500",
      "DTEND:" + compactDate(mon) + "T081500",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-soccer@homeboard",
      "SUMMARY:Soccer practice",
      "LOCATION:Field",
      "DTSTART:" + compactDate(tue) + "T163000",
      "DTEND:" + compactDate(tue) + "T174500",
      "RRULE:FREQ=WEEKLY;BYDAY=TU,TH",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-piano@homeboard",
      "SUMMARY:Piano",
      "LOCATION:Living room",
      "DTSTART:" + compactDate(mon) + "T153000",
      "DTEND:" + compactDate(mon) + "T161500",
      "RRULE:FREQ=WEEKLY;BYDAY=MO",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-dinner@homeboard",
      "SUMMARY:Family dinner",
      "LOCATION:Kitchen",
      "DTSTART:" + compactDate(sun) + "T180000",
      "DTEND:" + compactDate(sun) + "T193000",
      "RRULE:FREQ=WEEKLY;BYDAY=SU",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-dentist@homeboard",
      "SUMMARY:Dentist",
      "LOCATION:Clinic",
      "DTSTART:" + compactDate(fri) + "T140000",
      "DTEND:" + compactDate(fri) + "T150000",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-park@homeboard",
      "SUMMARY:Park",
      "LOCATION:River park",
      "DTSTART:" + compactDate(sat) + "T100000",
      "DTEND:" + compactDate(sat) + "T120000",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-grandma@homeboard",
      "SUMMARY:At grandma's",
      "LOCATION:Grandma's house",
      "DTSTART;VALUE=DATE:" + compactDate(sat),
      "DTEND;VALUE=DATE:" + compactDate(nextMon),
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-library@homeboard",
      "SUMMARY:Library books",
      "LOCATION:Library",
      "DTSTART:" + compactDate(today) + "T190000",
      "DTEND:" + compactDate(today) + "T200000",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:demo-birthday@homeboard",
      "SUMMARY:Jordan birthday",
      "DTSTART;VALUE=DATE:" + compactDate(addDays(today, 12)),
      "DTEND;VALUE=DATE:" + compactDate(addDays(today, 13)),
      "RRULE:FREQ=YEARLY",
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");
    parsed = ics.parseICS(icsText);
    var assign = {
      "demo-school@homeboard": [pid("Paul"), pid("Alex")],
      "demo-soccer@homeboard": [pid("Sam")],
      "demo-piano@homeboard": [pid("Jordan")],
      "demo-dinner@homeboard": allIds,
      "demo-dentist@homeboard": [pid("Jordan")],
      "demo-park@homeboard": [pid("Paul"), pid("Sam")],
      "demo-grandma@homeboard": allIds,
      "demo-library@homeboard": [pid("Alex")],
      "demo-birthday@homeboard": [pid("Jordan")]
    };
    events = parsed.events.map(function (ev) {
      ev.id = uid("event");
      ev.calendarId = sample.id;
      ev.source = "local";
      ev.isDemo = true;
      ev.peopleIds = assign[ev.uid] || [];
      return ev;
    });
    sample.eventCount = events.length;
    grocery = makeList("Grocery List", true);
    todoList = makeList("To-Do List", true);
    supplies = makeList("Supplies", true);
    dairy = makeGroup("Dairy");
    produce = makeGroup("Produce");
    grocery.groups = [dairy, produce];
    thursday = ymd(addDays(sun, 4));
    yesterday = ymd(addDays(today, -1));
    todos = [
      { id: uid("todo"), listId: grocery.id, title: "Milk", notes: "", done: false, personId: "", due: "", repeat: "", groupId: dairy.id, isDemo: true },
      { id: uid("todo"), listId: grocery.id, title: "Eggs", notes: "", done: false, personId: "", due: "", repeat: "", groupId: dairy.id, isDemo: true },
      { id: uid("todo"), listId: grocery.id, title: "Apples", notes: "", done: false, personId: "", due: "", repeat: "", groupId: produce.id, isDemo: true },
      { id: uid("todo"), listId: grocery.id, title: "Oat milk", notes: "", done: false, personId: "", due: "", repeat: "", groupId: dairy.id, isDemo: true },
      { id: uid("todo"), listId: grocery.id, title: "Coffee", notes: "", done: true, personId: "", due: "", repeat: "", groupId: "", isDemo: true },
      { id: uid("todo"), listId: todoList.id, title: "Pack for grandma", notes: "", done: false, personId: pid("Paul"), due: ymd(sat), repeat: "", groupId: "", isDemo: true },
      { id: uid("todo"), listId: todoList.id, title: "Library books", notes: "", done: false, personId: pid("Alex"), due: ymd(today), repeat: "", groupId: "", isDemo: true },
      { id: uid("todo"), listId: supplies.id, title: "Paper towels", notes: "", done: false, personId: "", due: "", repeat: "", groupId: "", isDemo: true }
    ];
    data = {
      version: DATA_VERSION,
      people: people,
      calendars: [local, sample],
      events: events,
      zones: parsed.zones || {},
      overlays: {},
      lists: [grocery, todoList, supplies],
      todos: todos,
      chores: [],
      rewards: [],
      meals: [],
      recipes: [],
      photos: [],
      redemptions: [],
      settings: defaultSettings(grocery.id)
    };
    seedSampleExtras(data);
    data.todos.push(
      { id: uid("todo"), listId: todoList.id, title: "Take out trash", notes: "", done: false, personId: pid("Paul"), due: thursday, repeat: "weekly", groupId: "", isDemo: true },
      { id: uid("todo"), listId: todoList.id, title: "Dishes", notes: "", done: false, personId: pid("Alex"), due: ymd(today), repeat: "daily", groupId: "", isDemo: true },
      { id: uid("todo"), listId: todoList.id, title: "Feed the cat", notes: "", done: false, personId: pid("Sam"), due: yesterday, repeat: "daily", groupId: "", isDemo: true }
    );
    return data;
  }

  function ensureLocal(data) {
    var i;
    for (i = 0; i < data.calendars.length; i++) {
      if (data.calendars[i].source === "local" && !data.calendars[i].isDemo) return data.calendars[i].id;
    }
    var cal = makeCalendar("This iPad", "local", false);
    data.calendars.unshift(cal);
    return cal.id;
  }

  function listByIdFrom(data, id) {
    var i;
    for (i = 0; i < data.lists.length; i++) if (data.lists[i].id === id) return data.lists[i];
    return null;
  }

  function hasDemo(data) {
    var i;
    var keys = ["people", "events", "todos", "chores", "rewards", "meals", "recipes"];
    var k, list;
    for (k = 0; k < keys.length; k++) {
      list = data[keys[k]] || [];
      for (i = 0; i < list.length; i++) if (list[i].isDemo) return true;
    }
    return false;
  }

  function migrateChoresList(data) {
    var choresList = null;
    var i, todo, personId;
    for (i = 0; i < data.lists.length; i++) {
      if (String(data.lists[i].name || "").toLowerCase() === "chores") choresList = data.lists[i];
    }
    if (!choresList) return;
    if (data.chores && data.chores.length) return;
    data.chores = data.chores || [];
    for (i = 0; i < data.todos.length; i++) {
      todo = data.todos[i];
      if (todo.listId !== choresList.id) continue;
      personId = todo.personId || (data.people[0] && data.people[0].id) || "";
      data.chores.push({
        id: uid("chore"),
        title: todo.title,
        personId: personId,
        stars: 1,
        days: [0, 1, 2, 3, 4, 5, 6],
        completions: {},
        isDemo: !!todo.isDemo,
        fromTodoId: todo.id
      });
    }
  }

  function normalizeData(data) {
    var s, hadExtras, demo;
    data = data || {};
    hadExtras = !!(data.chores || data.rewards || data.recipes || data.meals);
    data.people = data.people || [];
    data.people.forEach(function (person) {
      var mapped = OLD_PALETTE[String(person.color || "").toUpperCase()];
      if (mapped) person.color = mapped;
      if (typeof person.stars !== "number" || isNaN(person.stars)) person.stars = 0;
      if (person.stars < 0) person.stars = 0;
    });
    data.calendars = data.calendars || [];
    data.events = data.events || [];
    data.lists = data.lists || [];
    data.todos = data.todos || [];
    data.zones = data.zones || {};
    data.overlays = data.overlays || {};
    data.chores = data.chores || [];
    data.rewards = data.rewards || [];
    data.meals = data.meals || [];
    data.recipes = data.recipes || [];
    data.photos = data.photos || [];
    data.redemptions = data.redemptions || [];
    data.settings = data.settings || {};
    s = data.settings;
    if (s.view === "tasks") {
      s.section = "lists";
      s.view = "week";
    }
    if (s.section === "chores") s.section = "tasks";
    if (HIDDEN_SECTIONS[s.section]) s.section = s.section === "chores" ? "tasks" : "home";
    if ((data.version || 1) < 3 && (!s.section || s.section === "calendar")) s.section = "home";
    if (!SECTIONS[s.section]) s.section = "home";
    if (!CAL_VIEWS[s.view]) s.view = "day";
    if (s.weekStart !== 0 && s.weekStart !== 1) s.weekStart = 0;
    if (!s.personFilter) s.personFilter = "all";
    if (!s.refreshMinutes) s.refreshMinutes = 15;
    if (s.proxyPrefix == null) s.proxyPrefix = "";
    if (s.showSeconds == null) s.showSeconds = false;
    if (s.installDismissed == null) s.installDismissed = false;
    if (s.sampleDismissed == null) s.sampleDismissed = false;
    if (!s.familyName) s.familyName = "Home Board";
    if (s.weatherPlace == null) s.weatherPlace = "";
    if (s.weatherLat == null) s.weatherLat = null;
    if (s.weatherLon == null) s.weatherLon = null;
    if (s.weatherUnit !== "celsius") s.weatherUnit = "fahrenheit";
    if (s.todayHidden == null) s.todayHidden = false;
    if (s.idlePhotos == null) s.idlePhotos = false;
    if (!s.idleMinutes) s.idleMinutes = 5;
    if (s.googleClientId == null) s.googleClientId = "";
    if (s.taskView !== "week") s.taskView = "day";
    if (!SECTIONS[s.sleepReturn]) s.sleepReturn = "home";
    s.homeWidgets = s.homeWidgets || {};
    if (s.homeWidgets.calendar == null) s.homeWidgets.calendar = true;
    if (s.homeWidgets.tasks == null) s.homeWidgets.tasks = true;
    if (s.homeWidgets.lists == null) s.homeWidgets.lists = true;
    data.lists.forEach(function (list) {
      list.groups = list.groups || [];
    });
    data.todos.forEach(function (todo) {
      if (todo.groupId == null) todo.groupId = "";
    });
    data.chores.forEach(function (chore) {
      chore.completions = chore.completions || {};
      chore.days = chore.days && chore.days.length ? chore.days : [0, 1, 2, 3, 4, 5, 6];
      if (!chore.stars) chore.stars = 1;
      if (chore.personId == null) chore.personId = "";
    });
    data.rewards.forEach(function (reward, idx) {
      if (!reward.icon) reward.icon = REWARD_ICONS[idx % REWARD_ICONS.length];
    });
    ensureLocal(data);
    if (!data.lists.length) {
      data.lists.push(makeList("Grocery List", false), makeList("To-Do List", false));
    }
    if (!s.activeListId || !listByIdFrom(data, s.activeListId)) s.activeListId = data.lists[0].id;
    if ((data.version || 1) < 2) migrateChoresList(data);
    demo = hasDemo(data);
    if (demo && !hadExtras && !data.chores.length && !data.recipes.length) seedSampleExtras(data);
    data.version = DATA_VERSION;
    return data;
  }

  function choreOnDate(chore, date) {
    if (!chore || !date) return false;
    return (chore.days || [0, 1, 2, 3, 4, 5, 6]).indexOf(date.getDay()) !== -1;
  }

  function choreDoneOn(chore, key) {
    return !!(chore && chore.completions && chore.completions[key]);
  }

  function choreRepeatLabel(chore) {
    var days = (chore && chore.days) || [];
    if (days.length === 7) return "Daily";
    if (days.length === 5 && days.indexOf(1) !== -1 && days.indexOf(5) !== -1 && days.indexOf(0) === -1 && days.indexOf(6) === -1) return "Weekdays";
    if (days.length === 1) return "Weekly";
    if (days.length) return "Weekly";
    return "Daily";
  }

  function choreLateDays(chore, today) {
    var i, day, key, seen = false;
    if (!chore || !today) return 0;
    for (key in (chore.completions || {})) {
      if (Object.prototype.hasOwnProperty.call(chore.completions, key) && chore.completions[key]) seen = true;
    }
    if (!seen) return 0;
    for (i = 1; i <= 14; i++) {
      day = addDays(today, -i);
      if (!choreOnDate(chore, day)) continue;
      key = ymd(day);
      if (!choreDoneOn(chore, key)) return i;
      return 0;
    }
    return 0;
  }

  function choresFor(chores, personId, date) {
    return (chores || []).filter(function (chore) {
      if (String(chore.personId || "") !== String(personId || "")) return false;
      return choreOnDate(chore, date);
    });
  }

  function daysUntil(fromDate, toDate) {
    var a = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate()).getTime();
    var b = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate()).getTime();
    return Math.round((b - a) / 86400000);
  }

  function looksLikeCountdown(summary) {
    var text = String(summary || "").toLowerCase();
    return text.indexOf("birthday") !== -1 || text.indexOf("countdown") !== -1 || text.indexOf("anniversary") !== -1;
  }

  function trimText(value) {
    return String(value == null ? "" : value).replace(/^\s+|\s+$/g, "");
  }

  function parseChecklistItem(line) {
    var raw = trimText(line);
    var done = false;
    var title = raw;
    var box;
    if (!raw) return null;
    box = /^(?:[-*•]\s*)?\[([ xX])\]\s*(.*)$/.exec(raw);
    if (box) {
      done = box[1] !== " ";
      title = box[2];
    } else if (/^[☑✓✔]/.test(raw)) {
      done = true;
      title = raw.replace(/^[☑✓✔]\s*/, "");
    } else if (/^[☐□]/.test(raw)) {
      title = raw.replace(/^[☐□]\s*/, "");
    } else {
      title = raw.replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, "");
    }
    title = trimText(title);
    if (!title) return null;
    return { title: title, done: done };
  }

  function parseChecklist(text) {
    var lines = String(text || "").split(/\r?\n/);
    var out = [];
    var i, item;
    for (i = 0; i < lines.length; i++) {
      item = parseChecklistItem(lines[i]);
      if (item) out.push(item);
    }
    return out;
  }

  function formatChecklist(title, items) {
    var lines = [title || "List"];
    (items || []).forEach(function (item) {
      lines.push((item.done ? "- [x] " : "- [ ] ") + item.title);
    });
    return lines.join("\n");
  }

  function parseQuery(qs) {
    var out = {};
    var parts = String(qs || "").split("&");
    var i, pair, eqAt, key, val;
    for (i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      pair = parts[i];
      eqAt = pair.indexOf("=");
      if (eqAt === -1) {
        key = pair;
        val = "";
      } else {
        key = pair.slice(0, eqAt);
        val = pair.slice(eqAt + 1);
      }
      try { key = decodeURIComponent(key || ""); } catch (err) { key = key || ""; }
      try { val = decodeURIComponent(String(val || "").split("+").join(" ")); } catch (err2) { val = val || ""; }
      if (key) out[key] = val;
    }
    return out;
  }

  function parseImportRoute(hash, search) {
    var raw = String(hash || "").replace(/^#/, "");
    var path, qs, q;
    if (raw.indexOf("import-note") === 0 || raw.indexOf("import-reminders") === 0) {
      path = raw.split("?")[0];
      qs = raw.indexOf("?") === -1 ? "" : raw.slice(raw.indexOf("?") + 1);
      q = parseQuery(qs);
      return {
        kind: path === "import-reminders" ? "reminders" : "note",
        list: q.list || "",
        assignee: q.assignee || "",
        text: q.text || ""
      };
    }
    q = parseQuery(String(search || "").replace(/^\?/, ""));
    if (q["import-note"] != null || q.import === "note") {
      return { kind: "note", list: q.list || "", assignee: "", text: q.text || "" };
    }
    if (q["import-reminders"] != null || q.import === "reminders") {
      return { kind: "reminders", list: "", assignee: q.assignee || "", text: q.text || "" };
    }
    return null;
  }

  function findList(lists, key) {
    var want = trimText(key).toLowerCase();
    var i, name;
    lists = lists || [];
    if (!want) return lists[0] || null;
    for (i = 0; i < lists.length; i++) {
      if (lists[i].id === key) return lists[i];
      name = String(lists[i].name || "").toLowerCase();
      if (name === want || name.indexOf(want) !== -1) return lists[i];
    }
    return lists[0] || null;
  }

  function findPersonId(people, key) {
    var want = trimText(key).toLowerCase();
    var i;
    if (!want || want === "up for grabs" || want === "anyone" || want === "unassigned") return "";
    people = people || [];
    for (i = 0; i < people.length; i++) {
      if (people[i].id === key || String(people[i].name || "").toLowerCase() === want) return people[i].id;
    }
    return "";
  }

  function sameTitle(a, b) {
    return trimText(a).toLowerCase() === trimText(b).toLowerCase();
  }

  function weatherLabel(code) {
    code = +code;
    if (code === 0) return { icon: "sun", label: "Clear" };
    if (code === 1 || code === 2) return { icon: "partly", label: "Partly cloudy" };
    if (code === 3) return { icon: "cloud", label: "Cloudy" };
    if (code === 45 || code === 48) return { icon: "fog", label: "Fog" };
    if (code >= 51 && code <= 67) return { icon: "rain", label: "Rain" };
    if (code >= 71 && code <= 77) return { icon: "snow", label: "Snow" };
    if (code >= 80 && code <= 82) return { icon: "rain", label: "Showers" };
    if (code >= 85 && code <= 86) return { icon: "snow", label: "Snow showers" };
    if (code >= 95) return { icon: "storm", label: "Thunderstorm" };
    return { icon: "cloud", label: "Weather" };
  }

  return {
    PALETTE: PALETTE,
    OLD_PALETTE: OLD_PALETTE,
    SECTIONS: SECTIONS,
    CAL_VIEWS: CAL_VIEWS,
    MEAL_SLOTS: MEAL_SLOTS,
    DATA_VERSION: DATA_VERSION,
    HIDDEN_SECTIONS: HIDDEN_SECTIONS,
    REWARD_ICONS: REWARD_ICONS,
    uid: uid,
    ymd: ymd,
    addDays: addDays,
    startOfWeek: startOfWeek,
    safeColor: safeColor,
    makePerson: makePerson,
    makeCalendar: makeCalendar,
    makeList: makeList,
    makeGroup: makeGroup,
    defaultSettings: defaultSettings,
    seed: seed,
    seedSampleExtras: seedSampleExtras,
    normalizeData: normalizeData,
    ensureLocal: ensureLocal,
    hasDemo: hasDemo,
    weatherLabel: weatherLabel,
    choreOnDate: choreOnDate,
    choreDoneOn: choreDoneOn,
    choreRepeatLabel: choreRepeatLabel,
    choreLateDays: choreLateDays,
    choresFor: choresFor,
    daysUntil: daysUntil,
    looksLikeCountdown: looksLikeCountdown,
    parseChecklistItem: parseChecklistItem,
    parseChecklist: parseChecklist,
    formatChecklist: formatChecklist,
    parseQuery: parseQuery,
    parseImportRoute: parseImportRoute,
    findList: findList,
    findPersonId: findPersonId,
    sameTitle: sameTitle
  };
});
