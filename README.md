# Home Board

A shared family board for an iPad that stays on a counter or wall. The same 6-tab page can run as a static file, or from the Node server so iPhone, Mac, and the wall iPad share one board.

Open it in Safari, then use Share → Add to Home Screen and launch it from that icon. Set Auto-Lock to Never if the screen should stay on. The page also tries the Wake Lock API when the browser has it.

A left rail in landscape, and a compact bar in portrait, opens Home, Calendar, Lists, Tasks, Rewards, and Settings. Home is the landing screen: a week calendar, today's tasks, and lists. Calendar feeds are managed from Settings.

## Run it at home

Shared sync, from this folder:

```bash
npm install
IFTTT_WEBHOOK_TOKEN=choose-a-secret npm start
```

That serves the board on port 8787 and keeps the shared state in `data/` unless `DATABASE_URL` is set. Open `http://<this-computer>:8787/`.

The older static calendar proxy is still here:

```bash
python3 tools/serve.py --listen 0.0.0.0 --port 8080 --token choose-a-secret
```

On the iPad, open `http://<this-computer>:8080/`. Replace `<this-computer>` with the computer's LAN address, such as `192.168.1.20`.

`tools/serve.py` does two jobs:

- It serves the page and the files it needs offline after the first load.
- `GET /fetch?url=` downloads a calendar feed for the page, because the browser is not allowed to read Google or iCloud directly.

The fetch path only accepts `https` links on `calendar.google.com` and `icloud.com` (including `*.icloud.com`). It refuses other hosts, links that contain a username or password, and redirects that leave the allowlist. Responses are capped at 8 MB. The process does not print the feed address.

Leave the token off only when you are on `127.0.0.1`. If you listen on `0.0.0.0` without a token, anyone who can reach the port can ask it to download those allowlisted links.

## Add to the home screen

1. Open the page in Safari on the iPad.
2. Tap Share, then Add to Home Screen.
3. Open Home Board from the new icon, not from a tab you might close.

Installed pages are less likely to have their saved data removed. The data still lives only on that iPad. There is no account.

## Weather

Settings has a town or city and Fahrenheit or Celsius. Home Board looks the place up with Open-Meteo, which a static page can read without a secret key. The header shows the temperature and a simple icon next to the clock. If the iPad is offline, the last reading stays on screen, or the weather hides. A failed lookup does not invent a temperature.

## Google Calendar

The browser cannot sign in to the Google Calendar app from this page, and Google's calendar host does not let a web page read a feed. Safari sends the request, then hides the answer because the response has no `Access-Control-Allow-Origin` header.

The working read-only copies are:

1. On a computer, open [calendar.google.com](https://calendar.google.com).
2. Click the gear, then Settings.
3. Choose the calendar in the left column.
4. Under Integrate calendar, copy **Secret address in iCal format**.
5. It contains `/private-` and ends in `.ics`.
6. In Home Board, open Calendars, name it, choose a person, and paste the address.

Treat that address like a password. Anyone who has it can read the calendar. The public calendar id is a different field and only works for a calendar you have already made public.

Optional Google sign-in: if you create a Google Cloud OAuth client ID for this page's origin, paste it in Settings and tap Connect Google Calendar. Home Board then copies events with a browser token that lasts about an hour and stays in memory only. That is not the Calendar app on the iPad, it does not refresh by itself after the token expires, and it does not write events back. Leave the client ID empty unless you set that up. Do not put a client secret in this repository.

## Apple Calendar (iCloud)

Apple Calendar has no public web API. Private iCloud calendars use CalDAV and a password. Safari cannot call CalDAV, and iCloud calendar hosts do not send CORS headers a page can use.

A **public** calendar can be subscribed to:

1. On a Mac: open Calendar, Control-click the calendar, choose Sharing, turn on Public Calendar, and copy the link.
2. Or on iCloud.com: open Calendar, select the calendar, open sharing, turn on Public Calendar, and copy the link.
3. The link usually starts with `webcal://`. Paste it as-is. Home Board rewrites `webcal://` and `webcals://` to `https://`.

A public link is readable by anyone who has it.

Home Board can also export its own events as an `.ics` file. Opening that file can add a copy to Apple Calendar. That is a one-way file, not a live sync.

## Apple Notes

Apple Notes has no public API. Home Board cannot read Notes by itself and does not keep a live two-way sync.

On the Lists tab, Apple Notes can:

1. **Send to Apple Notes.** The iPad Share Sheet opens with a checklist. Choose Notes, or copy the text if sharing is unavailable.
2. **Paste from Apple Notes.** Paste a note or checklist. Lines such as `- [ ]`, `- [x]`, `•`, `☐`, `☑`, and numbered bullets become list items. Checked boxes stay checked.
3. **Import from a Shortcut.** A Shortcut can open `#import-note?list=grocery&text=` plus the note text. Home Board adds the items, shows a confirmation, and clears the address so a refresh does not add them again.

The Apple Notes sheet includes a copyable Shortcut URL template.

## Apple Reminders

Apple Reminders has no public web API. Automatic two-way sync would require a native iPad app. Home Board does not claim that sync.

On the Tasks tab, Apple Reminders can:

1. **Send to Apple Reminders.** The Share Sheet opens with the current tasks, or the text is copied. You can also export a `.ics` file of `VTODO` items.
2. **Paste from Apple Reminders.** Paste reminder lines, including checklist markers, and choose a person or Up for Grabs.
3. **Import from a Shortcut.** A Shortcut can Find All Reminders, Combine Text, then Open URLs with `#import-reminders?assignee=...&text=`. Home Board adds new tasks, skips titles that are already there, and clears the address.

## What "sync" actually does

Feeds are **read-only copies** stored on the iPad.

1. Home Board tries to fetch the link itself.
2. Google and iCloud do not send `Access-Control-Allow-Origin`, so Safari hides the response. The calendar card says the browser blocked the feed. The app does not invent events and does not claim the feed is live.
3. Two ways still work:
   - **Import an `.ics` file.** On a computer, open the secret or public link, save the file, and use Import file on that calendar. Import again when you want newer events. A file does not update by itself.
   - **Use the proxy on this computer.** In Settings, set Proxy prefix to the URL printed when you start `tools/serve.py`, including the `url=` at the end. Example: `http://192.168.1.20:8080/fetch?token=choose-a-secret&url=`
4. After a successful fetch, the card says the events are stored on the iPad and are read-only. Changing them in Home Board does not write back to Google or iCloud. Change the source calendar, then refresh.
5. Who an imported event belongs to is saved only on this iPad.

The same-origin file `samples/family-sample.ics` can be loaded from the Calendars sheet. That proves the reader works. It is not your Google or iCloud calendar.

Direct fetch can succeed for a feed that sends CORS headers, or for a file on the same origin. Do not point the proxy prefix at a public CORS proxy. That would send the secret link to someone else.

## HTTPS, so the iPad can install it

| How you host it | Saved events and lists | Live feed refresh | Add to Home Screen cache |
| --- | --- | --- | --- |
| `python3 tools/serve.py` on the LAN (`http://192.168.x.x:8080`) | Yes | Yes, through `/fetch` on that same origin | No. HTTP on a LAN address is not a secure context, so the service worker does not install. |
| HTTPS reverse proxy in front of the same process | Yes | Yes, if the proxy prefix is also `https://` | Yes, after one online load |
| Static HTTPS host (the files only, no `/fetch`) | Yes. Secret links stay on the iPad. | Import the `.ics` file, or set an HTTPS proxy prefix you control | Yes |

An HTTPS page will not call an `http://` proxy. The browser blocks that as mixed content. Use HTTP for both, or HTTPS for both.

Example with Caddy on a name that already has a certificate. Proxying to the Python process keeps `/fetch` working:

```caddyfile
home.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Or serve the files only, with no feed proxy:

```caddyfile
home.example.com {
    root * /path/to/home-board
    file_server
    encode gzip
}
```

A tailnet or other private HTTPS name works the same way: the iPad has to trust the certificate, and the proxy prefix has to be `https` if the page is `https`.

Then set the proxy prefix to `https://home.example.com/fetch?token=choose-a-secret&url=`.

## Offline

After a secure load, the service worker keeps the page, script, fonts, and icons. Calendar feeds and weather are not cached by the worker. The last copy of a feed is in the device database and still shows when the network is down. The banner says when the iPad is offline.

Storage uses IndexedDB, then `localStorage` if IndexedDB is blocked. Photos are stored as files in IndexedDB on the iPad.

## People, events, tasks, and lists

Each person has a muted color, used as a bar on events and as the top of chore and reward columns: sage, terracotta, dusty blue, or honey. The rest of the board is cream with warm charcoal text. Filter the calendar with the person chips. An event can belong to more than one person. A feed calendar can also be assigned to one person; extra people on a single feed event are stored on the iPad.

Local events are added on the calendar named This iPad. Edit and delete change that copy only. Repeating local events are edited as the whole series.

Tasks sit in a column per person, with Up for Grabs first for unassigned work anyone can claim. Checking a task for a day awards its stars. Rewards spend those stars. A reward shows a star progress bar until the person has enough, then a Redeem button. Redeeming shows a confirmation with Unredeem.

Lists such as Grocery and To-Do sit side by side. A list can have optional groups, and each list has its own Add item field.

The first launch is filled with a sample family so the board is not empty. It is labeled Sample family. Dismiss hides that banner and keeps it hidden. Clear sample removes those people, events, tasks, and list items. Calendars you added stay. The Keep it on this iPad banner also stays dismissed after you hide it.

Older saves keep their people, events, and lists. A list named Chores is copied onto the chores screen the first time a version 1 save is opened.

Settings can export a JSON backup. The file includes any secret calendar links. Keep it private. On iPadOS the download sometimes opens in a tab; use the share sheet to save it.

## Limits of this version

- Feeds are read-only. Nothing is written to Google or iCloud.
- A private iCloud calendar cannot be subscribed to. It has to be a public link, an imported file, or the optional LAN proxy.
- Google sign-in, if you add a client ID, is a short-lived browser token, not a native Calendar connection.
- Apple Notes and Apple Reminders cannot be synced. A Shortcut or the Share Sheet can copy text in or out.
- IFTTT can add list items, tasks, and calendar events through the webhook routes when `IFTTT_WEBHOOK_TOKEN` is set. Private Grok Build sign-in blocks unsigned IFTTT posts, so those routes are reachable only when the published app is public or IFTTT can send a Grok Build API key header.
- Meals, Recipes, Photos, and Sleep are hidden in this version. Older saves that still contain that data continue to load.
- When the Node server or published app is running, edits sync across devices within a few seconds. Opening the files without that server keeps the old on-device save.
- The repeat reader covers daily, weekly, monthly, and yearly rules, with interval, count, until, by-day (including "2nd Tuesday" and "last Friday"), by-month, by-month-day, and by-setpos. Exclusions and moved instances (`EXDATE`, `RDATE`, `RECURRENCE-ID`) are applied. Hourly repeats and a few less common parts are shown as a single event and labeled as simplified.
- A timezone named in the file is applied when the file includes that zone's rules. An unknown zone uses the iPad's clock and is labeled. The fallback across a daylight-saving gap is approximate.
- Local repeating events do not edit a single day.
- There is no login. Anyone who can open the iPad can see the board.
- Wake Lock is ignored by older iPadOS. Use Auto-Lock Never.
- The service worker needs HTTPS or localhost.

## Tests

```bash
TZ=UTC node tests/ics.test.js
TZ=America/Los_Angeles node tests/ics.test.js
TZ=Pacific/Auckland node tests/ics.test.js
node tests/model.test.js
node tests/server.test.js
node --check js/app.js
node --check js/sync.js
node --check server.js
node --check js/db.js
node --check js/model.js
python3 -m py_compile tools/serve.py
```

The sample calendars live in `samples/`.

## Font

Barlow is used as the interface face and is licensed under the SIL Open Font License. See `fonts/OFL-Barlow.txt`.
