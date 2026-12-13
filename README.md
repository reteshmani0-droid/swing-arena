# Swing Arena

Wii Sports in your browser: a game screen on the computer (or TV) and your phone as the motion remote.
Four sports — tennis, cricket, baseball, bowling — with models made in Blender.

**Play it: https://reteshmani0-droid.github.io/swing-arena/**

## What you need

- A computer, tablet or TV with a browser.
- A phone with the **Expo Go** app (for the remote).

No server to run, no Wi-Fi setup: the page is static, and the phone finds it through a public
WebSocket relay (an MQTT broker), using the 4-digit room code on the screen.

## Play

1. Open **https://reteshmani0-droid.github.io/swing-arena/** on the big screen. It shows a 4-digit room code.
2. On the phone, in a terminal on a computer with this repo:

   ```bash
   cd app
   npm install
   npx expo start
   ```

   Scan the QR code with Expo Go (Android: inside Expo Go; iPhone: with the Camera app).
3. Type the 4 digits, tap **CONNECT**, allow motion access.
4. Pick a sport on the screen with **1–4** or by clicking, then **swing the phone**.
   The phone buzzes with the result. The **SWING** button on the phone works too.

| Key on the game screen | Does |
|---|---|
| `1` `2` `3` `4` | tennis, cricket, baseball, bowling |
| `Space` | swing without a phone (for testing) |
| `Esc` | back to the menu |

**Bowling** is 10 frames; **cricket** is 12 balls or 3 wickets; **baseball** is 9 pitches; **tennis** is a
rally — each side scores when the other misses.

## If the phone cannot connect

- The app connects to `wss://broker.emqx.io:8084/mqtt` and falls back to `wss://broker.hivemq.com:8884/mqtt`.
  If both are blocked on your network, type another MQTT-over-WebSocket broker in the **Relay** field.
- "Nothing answered on 1234" means the code is wrong, or the screen is not open.
- The phone needs internet — it does **not** need to be on the same Wi-Fi as the screen.

## Run it yourself

```bash
npm install
npm run dev      # the game screen on http://localhost:5173, room code in the top right
npm run build    # static files into docs/, which is what the live site serves
```

Publish: `npm run build`, commit `docs/`, push. GitHub Pages serves `main` → `/docs`
(Settings → Pages → Deploy from a branch).

## What is where

```
shared/relay.js      tiny MQTT-over-WebSocket client, used by both screens
host/index.html      the game screen
host/style.css       its HUD and menu
host/src/main.js     Three.js scene, camera, room code, sound
host/src/games.js    the four sports
host/public/models/  arena.glb — the Blender props
models/arena.blend   the Blender source
app/App.js           the phone remote (Expo / React Native)
app/metro.config.js  lets the app import ../shared
```

The models were built in Blender and exported to `arena.glb`: racket, tennis ball, bat, baseball,
cricket bat, cricket ball, bowling ball, pin.

## How the two screens talk

The screen picks a 4-digit code and both sides join the topics `swing-arena/v1/<code>/up` and `/down`
on the public broker. The phone publishes `{t:'swing', power, dir}` — from its gyroscope (180 deg/s is a
swing) or its button — and a `{t:'ping'}` every 5 seconds. The screen judges the timing, owns all the
rules and scores, and answers with `{t:'feedback', text, tone}`, which the phone turns into a buzz.

The code is the only secret: anyone who knows it and can reach the same public broker could watch or
swing. That is fine for a party game on the sofa, not for anything private.
