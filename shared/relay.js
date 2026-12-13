// Minimal MQTT 3.1.1 over WebSocket — just connect, subscribe to one topic and
// publish on another. Enough for a room relay, so the game needs no server of
// its own and the page can be hosted as static files (GitHub Pages).
//
// The room is a topic pair: swing-arena/v1/<code>/up and .../down. Anyone who
// guesses a 4-digit code could listen or swing; it is a party game.

export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const utf8 = (s) => {
  const out = [];
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
};

const text = (b) => {
  let s = '';
  let i = 0;
  while (i < b.length) {
    const c = b[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63));
    else if (c < 0xf0) s += String.fromCharCode(((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63));
    else {
      const cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
      s += String.fromCodePoint(cp);
    }
  }
  return s;
};

const vint = (n) => {
  const out = [];
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n) d |= 128;
    out.push(d);
  } while (n);
  return out;
};

const str = (s) => {
  const b = utf8(s);
  return [b.length >> 8, b.length & 255, ...b];
};

const packet = (header, body) => new Uint8Array([header, ...vint(body.length), ...body]);

const CONNECT = (id) =>
  packet(0x10, [0, 4, 77, 81, 84, 84, 4, 0x02, 0, 60, ...str(id)]); // "MQTT", 3.1.1, clean, 60s

const SUBSCRIBE = (topic) => packet(0x82, [0, 1, ...str(topic), 0]);

/**
 * Opens the relay and keeps it open.
 * urls: brokers to try in turn. sub/pub: topics. onMessage: parsed JSON of
 * anything that arrives on `sub`. onStatus: 'connecting' | 'open' | 'closed'.
 */
export function connectRelay({ urls, sub, pub, onMessage, onStatus = () => {} }) {
  let ws = null;
  let stopped = false;
  let attempt = 0;
  let buf = new Uint8Array(0);
  let pingTimer = null;
  let retryTimer = null;

  const send = (obj) => {
    if (ws && ws.readyState === 1) ws.send(packet(0x30, [...str(pub), ...utf8(JSON.stringify(obj))]));
  };

  function handle(type, body) {
    if (type === 3) {
      const len = (body[0] << 8) | body[1];
      if (text(body.slice(2, 2 + len)) !== sub) return;
      try {
        onMessage(JSON.parse(text(body.slice(2 + len))));
      } catch {
        /* not ours */
      }
    }
  }

  function feed(chunk) {
    const merged = new Uint8Array(buf.length + chunk.length);
    merged.set(buf);
    merged.set(chunk, buf.length);
    buf = merged;
    while (buf.length >= 2) {
      let i = 1;
      let mult = 1;
      let len = 0;
      let b;
      do {
        if (i >= buf.length) return;
        b = buf[i++];
        len += (b & 127) * mult;
        mult *= 128;
      } while (b & 128);
      if (buf.length < i + len) return;
      handle(buf[0] >> 4, buf.slice(i, i + len));
      buf = buf.slice(i + len);
    }
  }

  function open() {
    if (stopped) return;
    onStatus('connecting');
    const url = urls[attempt++ % urls.length];
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch {
      retry();
      return;
    }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(CONNECT('sa-' + Math.random().toString(16).slice(2, 10)));
    ws.onmessage = (ev) => {
      const data = new Uint8Array(ev.data);
      if ((data[0] >> 4) === 2) {
        // CONNACK: 0 means accepted
        if (data[3] !== 0) {
          ws.close();
          return;
        }
        ws.send(SUBSCRIBE(sub));
        onStatus('open');
        clearInterval(pingTimer);
        pingTimer = setInterval(() => ws?.readyState === 1 && ws.send(new Uint8Array([0xc0, 0])), 25000);
        return;
      }
      feed(data);
    };
    ws.onclose = () => {
      clearInterval(pingTimer);
      if (!stopped) retry();
    };
    ws.onerror = () => {};
  }

  function retry() {
    onStatus('closed');
    clearTimeout(retryTimer);
    // 1.5s, 3s, 5s … and hop to the next broker each time
    retryTimer = setTimeout(open, Math.min(1500 * attempt, 5000));
  }

  open();
  return {
    send,
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      ws?.close();
    },
  };
}
