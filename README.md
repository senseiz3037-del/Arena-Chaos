# CHAOS ARENA

A real-time, last-player-standing browser brawl for 2–4 players.
Node.js + Express + Socket.IO on the server, HTML Canvas in the browser.
No API keys, database, images or sound files are needed to play.

## 1. Install

1. Install **Node.js 20.9 or newer** (the LTS version) from https://nodejs.org
2. Open a terminal in this folder and run:

       npm install

## 2. Start the server

    node server.js

Open http://localhost:3000. Press `Ctrl + C` to stop.
If the port is busy: `PORT=3001 node server.js`
(Windows PowerShell: `$env:PORT=3001; node server.js`).

## 3. Test multiplayer on one computer

1. Open http://localhost:3000 in two **separate windows** and place them side by side
   (background tabs are slowed down by the browser).
2. Window 1: type a nickname, press **Create Private Room**.
3. Window 2: type a nickname, enter the 5-character code, press **Join Room**.
4. Press **I'm Ready!** in both. The match starts after a 3 second countdown.

Controls: WASD or arrow keys to move, Space to dash. Only the focused window
receives the keyboard.

Automated tests: `node --test`

## 4. Test on a phone

1. Connect the phone and computer to the **same Wi-Fi**.
2. Run `node server.js`. It prints a line such as
   `Phones on your Wi-Fi: http://192.168.1.20:3000`
3. Type that address into Safari or Chrome on the phone.

If it does not load: allow Node.js through the computer's firewall (private
networks), and avoid guest Wi-Fi, which often blocks devices from seeing each other.
On iPhone, the ringer switch may mute game sounds.

## 5. Put it online so friends can join

**Do not send friends an Arena preview link.** It is private and shows
"Preview not available". Arena's Vercel deploy is also not suitable: this game
keeps rooms in the memory of **one always-running Node server**, and Vercel can
split players between several copies and does not run `server.js`.

Use a Node web service such as [Render](https://render.com):

1. Download the project files to your computer.
2. Create a free account on https://github.com, then **New repository**.
3. Choose **uploading an existing file** and drag in the project's files and
   folders. Do **not** upload `node_modules`, `.next` or `.env`. Check that
   `server.js`, `package.json` and `package-lock.json` are at the top level,
   then press **Commit changes**.
4. Sign in to https://render.com with GitHub. Choose **New → Web Service** and
   pick your repository.
5. Enter these settings:
   - Language: **Node**
   - Build Command: `npm ci --omit=dev`
   - Start Command: `node server.js`
   - Instance Type: **Free**
   - Instances: 1 (never more; rooms are not shared between instances)
6. Press **Deploy Web Service** and wait for **Live**.
7. Open the `https://….onrender.com` address shown at the top of the page.
   `/api/health` on that address should show `{"ok":true}`.
8. Create a private room, press **Copy invite link** and send it. Your friend
   opens it, types a nickname and taps **Join Room**.

Check it yourself first: open the invite link on your phone using mobile data
(Wi-Fi off) while the room is open on your computer.

Notes: free instances sleep when idle, so open the site a minute before
playing. Restarting or redeploying closes all rooms. An empty private room is
kept for 5 minutes if its players lose connection. Check Render's current free
plan terms when you sign up.

## Project layout

| File | What it does |
| --- | --- |
| `server.js` | Express web server + Socket.IO |
| `game/constants.js` | Balance numbers (speed, damage, timers) |
| `game/map.js` | Obstacles, hazards, spawn points |
| `game/match.js` | Server-side game rules |
| `game/rooms.js` | Rooms, ready system, network events |
| `public/index.html`, `style.css` | Screens and look |
| `public/game.js` | Menus and networking |
| `public/js/` | Drawing, controls, sound |
| `test/` | Automated multiplayer tests |

The files under `src/`, `game/preview-adapter.*` and `next.config.ts` exist only so
the hosted preview (which runs Next.js) can serve the same game. `npm run build`
followed by `npm start` uses that route; `node server.js` does not touch it.
