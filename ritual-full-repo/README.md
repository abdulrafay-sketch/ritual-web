RITUAL - HABIT TRACKER WEB APP
===============================

WHAT IT IS
Ritual is a local-first habit tracker web app. It runs on this computer.
Open it in a browser at http://127.0.0.1:5173/
Keep the server running while you use it:  cd ritual-app && bun server.js

PAGES
------
- index.html .......... main app (home, sign in, Today, Analysis, Games, Coach, My habits, Customize)
- widget.html ......... compact Today widget page for your phone (works offline)
- admin.html .......... owner admin page
- manifest.webmanifest ... app install info
- widget.webmanifest ..... widget page install info
- sw.js ............... service worker (offline cache)

MAIN SECTIONS
-------------
- Home / Sign in ...... landing page, create account, sign in
- Today ............... greeting, mood adaptor (High / Normal / Low energy),
                        progress summary, Today widgets, phone widget card,
                        habit checking table (one week grid, tap a box to check
                        or uncheck a habit for that day, past week arrows),
                        smart input (type in your own words),
                        auto check-ins (scheduled rules), alarms, mini game
- Analysis ............ weekly analysis, habit breakdown, Daily boxes chart
                        (monthly boxes, protect past days)
- Games ............... games, points, levels, win reel
- Coach ............... personal coach, body details (height, weight, age),
                        BMI and daily targets
- My habits ........... add, edit, and manage your habits
- Customize ........... theme (light/dark), Retro font, density, security,
                        data backup, phone widget settings, app install

FEATURES
--------
- Points for check-ins. Streak points and perfect-day bonus points.
- Forgiving streaks: 2 freezes each month, unlimited rest days.
- Notes for each day, badges, share progress.
- Security levels: Low (straight to main page), Medium (PIN every opening),
  High (password + PIN every opening).
- Phone widget: open widget.html, then install it from the browser menu
  (Android: Install app / Add to Home screen, iPhone: Share > Add to Home Screen).
  The widget page stays locked for Medium and High security accounts.
- Works offline after the first load.
- Dark mode and reduced-motion support.

WHERE THE DATA IS SAVED
-----------------------
1. Browser storage (localStorage) in this browser on this computer:
   accounts, habits, check-ins, points, notes, badges, settings.
2. Database file: ritual-app/data/ritual.sqlite (SQLite).
   The server copies accounts, profiles, habits, and check-ins into it
   while bun server.js runs. Tables are defined in ritual-app/db/schema.sql.
3. Backup: Customize > Download my data saves a JSON backup file.

PROJECT FILES
-------------
ritual-app/
  index.html, widget.html, admin.html
  styles.css
  server.js (Bun server, port 5173, database sync)
  db/schema.sql
  js/ (adaptive.js, auto.js, charts.js, cloud.js, coach.js, core.js,
       games.js, google.js, home.js, main.js, minigames.js, physics.js,
       sfx.js, smart.js, ui.js, weather.js)
  data/ritual.sqlite
