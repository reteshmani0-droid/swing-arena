# Swing Arena

Wii Sports in your browser: a game screen on the computer (or TV) and your phone as the motion remote.
Four sports — tennis, cricket, baseball, bowling — with models made in Blender.

## What you need

- A computer and a phone on the **same Wi-Fi**.
- Node.js 20+ on the computer, the **Expo Go** app on the phone.

## 1. Start the game screen

```bash
npm install
npm start
```

It prints a few addresses, for example:

```
http://192.168.4.72:4000   <- open on the screen/TV
```

Open that one on the computer, or on the TV's browser. You get a 4-digit **room code** and a menu.

## 2. Put the remote on the phone

In a second terminal:

```bash
cd app
npm install
npx expo start
```

Scan the QR code with Expo Go (Android: inside Expo Go; iPhone: with the Camera app).
The app finds the computer by itself, using the address Metro is served from.

## 3. Play

1. Type the 4-digit room code on the phone and tap **CONNECT**. Allow motion access.
2. On the game screen, pick a sport with the keys **1–4** or by clicking.
3. **Swing the phone.** The screen tells you what happened, and the phone buzzes.
4. The **SWING** button on the phone works too, for when motion is not allowed.

| Key on the game screen | Does |
|---|---|
| `1` `2` `3` `4` | tennis, cricket, baseball, bowling |
| `Space` | swing without a phone (for testing) |
| `Esc` | back to the menu |

**Bowling** is 10 frames; **cricket** is 12 balls or 3 wickets; **baseball** is 9 pitches; **tennis** is a
rally — each side scores when the other misses.

## If the phone cannot connect

- Both devices must be on the same network — not one on Wi-Fi and the other on mobile data.
- Windows Firewall may ask to allow Node.js: allow it on private networks.
- The phone shows the address it is trying under **Computer**. If it is wrong, type the one `npm start`
  printed, with `/ws` on the end: `ws://192.168.4.72:4000/ws`.
- Some Wi-Fi networks block devices from talking to each other ("AP isolation"). Use a phone hotspot then:
  connect the computer to the hotspot, restart `npm start`, and use the address it prints.

## What is where

```
server/index.js      static file server + WebSocket relay (rooms, 4-digit codes)
host/index.html      the game screen
host/style.css       its HUD and menu
host/src/main.js     Three.js scene, camera, socket, sound
host/src/games.js    the four sports
host/public/models/  arena.glb — the Blender props
models/arena.blend   the Blender source
app/App.js           the phone remote (Expo / React Native)
```

The models were built in Blender and exported to `arena.glb`: racket, tennis ball, bat, baseball,
cricket bat, cricket ball, bowling ball, pin.

## How the two screens talk

The phone joins the room with its 4-digit code. From then on the server relays messages both ways:
the phone sends `{t:'swing', power, dir}` from its gyroscope (or the button), the screen judges the timing
and answers with `{t:'feedback', text, tone}`, which the phone turns into a buzz. All the game rules live
on the game screen, so a slow phone cannot change the score.
