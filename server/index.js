import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 4000);
const PUB = path.join(import.meta.dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(PUB, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(PUB)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, {
    'content-type': MIME[path.extname(file)] || 'application/octet-stream',
    'cache-control': 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });

/** code -> { host, controllers:Set } */
const sessions = new Map();
const code = () => String(Math.floor(1000 + Math.random() * 9000));

function sessionFor(ws) {
  return sessions.get(ws.code);
}

wss.on('connection', (ws) => {
  ws.isHost = false;
  ws.sendJSON = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.t === 'host') {
      let c = code();
      while (sessions.has(c)) c = code();
      ws.isHost = true;
      ws.code = c;
      sessions.set(c, { host: ws, controllers: new Set() });
      ws.sendJSON({ t: 'ready', code: c, controllers: 0 });
      return;
    }

    if (msg.t === 'join') {
      const s = sessions.get(String(msg.code));
      if (!s) return ws.sendJSON({ t: 'error', message: 'No such room. Check the 4 digits on the TV.' });
      ws.code = String(msg.code);
      s.controllers.add(ws);
      ws.sendJSON({ t: 'joined', code: ws.code });
      s.host.sendJSON({ t: 'controllers', count: s.controllers.size });
      return;
    }

    const s = sessionFor(ws);
    if (!s) return;

    // Host drives the game; controllers drive the host. Relay both ways.
    if (ws.isHost) {
      for (const c of s.controllers) c.sendJSON(msg);
    } else {
      s.host.sendJSON(msg);
    }
  });

  ws.on('close', () => {
    const s = sessionFor(ws);
    if (!s) return;
    if (ws.isHost) {
      for (const c of s.controllers) c.sendJSON({ t: 'closed' });
      sessions.delete(ws.code);
    } else {
      s.controllers.delete(ws);
      s.host.sendJSON({ t: 'controllers', count: s.controllers.size });
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`\n  Swing Arena host screen\n`);
  for (const ip of ips) console.log(`  http://${ip}:${PORT}   <- open on the screen/TV`);
  console.log(`  http://localhost:${PORT}\n`);
});
