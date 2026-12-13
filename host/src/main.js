import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { connectRelay, BROKERS } from '../../shared/relay.js';
import { createGames } from './games.js';

/* ------------------------------------------------------------------ scene */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d2036);
scene.fog = new THREE.Fog(0x0d2036, 45, 95);

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 220);
camera.position.set(0, 4.5, 10);

scene.add(new THREE.HemisphereLight(0xcfe7ff, 0x2c4a33, 1.35));
const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.position.set(8, 14, 7);
scene.add(sun);

// a soft stadium ring so the field doesn't float in the void
const ring = new THREE.Mesh(
  new THREE.CylinderGeometry(42, 42, 7, 40, 1, true),
  new THREE.MeshStandardMaterial({ color: 0x14304f, side: THREE.BackSide, roughness: 1 })
);
ring.position.y = 3.5;
scene.add(ring);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x1b3b2a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

/* -------------------------------------------------------------------- hud */
const el = {
  name: document.getElementById('game-name'),
  score: document.getElementById('score'),
  prompt: document.getElementById('prompt'),
  menu: document.getElementById('menu'),
  menuCode: document.getElementById('menu-code'),
  roomCode: document.getElementById('room-code'),
  players: document.getElementById('players'),
  toast: document.getElementById('toast'),
};

const hud = {
  setScore(text) {
    el.score.textContent = text || '';
  },
  setPrompt(text) {
    el.prompt.textContent = text || '';
    el.prompt.style.opacity = text ? '1' : '0';
  },
  toast(text, tone = '') {
    el.toast.textContent = text;
    el.toast.className = `show ${tone}`;
    clearTimeout(hud._t);
    hud._t = setTimeout(() => (el.toast.className = tone), 1300);
    send({ t: 'feedback', text, tone });
  },
};

/* ------------------------------------------------------------------ audio */
let actx;
function beep(freq, dur, type = 'sine') {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.14, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
    o.connect(g).connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + dur);
  } catch {
    /* audio is a nicety */
  }
}

/* ------------------------------------------------------------------ relay */
// The page is static (GitHub Pages friendly): the phone talks to it through a
// public WebSocket broker, on a topic pair named after the 4-digit room code.
const CODE = String(Math.floor(1000 + Math.random() * 9000));
const TOPIC = `swing-arena/v1/${CODE}`;

el.roomCode.textContent = CODE;
el.menuCode.textContent = CODE;

const relay = connectRelay({
  urls: BROKERS,
  sub: `${TOPIC}/up`,
  pub: `${TOPIC}/down`,
  onStatus(s) {
    if (s === 'closed') el.players.textContent = 'Phone link lost — reconnecting…';
  },
  onMessage(m) {
    if (m.t === 'join' || m.t === 'ping') {
      phoneAt = Date.now();
      setPlayers(true);
      if (m.t === 'join') send({ t: 'game', name: current?.title || 'Menu' });
    } else if (m.t === 'swing') {
      phoneAt = Date.now();
      current?.swing(clamp01(m.power), clampDir(m.dir));
    } else if (m.t === 'action' && m.a === 'menu') {
      showMenu();
    }
  },
});

function send(msg) {
  relay.send(msg);
}

const clamp01 = (v) => Math.max(0.15, Math.min(1, Number(v) || 0.6));
const clampDir = (v) => Math.max(-1, Math.min(1, Number(v) || 0));

let phoneAt = 0;
let linked = false;
function setPlayers(on) {
  linked = on;
  el.players.textContent = on ? 'Phone linked ✓' : 'Waiting for a phone…';
}

// shows on the menu when the phone goes quiet
setInterval(() => {
  if (linked && Date.now() - phoneAt > 12000) setPlayers(false);
}, 2000);

/* ------------------------------------------------------------------ games */
const CAMERAS = {
  menu: { pos: [0, 4.6, 11], look: [0, 1.2, -4] },
  tennis: { pos: [0, 3.2, 6.4], look: [0, 0.9, -4] },
  baseball: { pos: [0, 3.0, 4.6], look: [0, 0.8, -5] },
  cricket: { pos: [0, 2.8, 4.6], look: [0, 0.7, -4] },
  bowling: { pos: [0, 2.0, 2.2], look: [0, 0.3, -7] },
};
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();

let games = [];
let current = null;

function select(key) {
  const g = games.find((x) => x.key === key);
  if (!g) return;
  if (current) current.unmount();
  current = g;
  current.mount();
  el.menu.classList.add('hidden');
  el.name.textContent = g.title;
  el.toast.className = '';
  send({ t: 'game', name: g.title });
  el.prompt.style.opacity = '1';
}

function showMenu() {
  if (current) current.unmount();
  current = null;
  el.menu.classList.remove('hidden');
  el.name.textContent = 'Swing Arena';
  el.score.textContent = '';
  el.toast.className = '';
  hud.setPrompt('');
  send({ t: 'game', name: 'Menu' });
}

document.querySelectorAll('.picks button').forEach((b) => {
  b.addEventListener('click', () => select(b.dataset.game));
});

addEventListener('keydown', (e) => {
  const map = { '1': 'tennis', '2': 'cricket', '3': 'baseball', '4': 'bowling' };
  if (map[e.key]) select(map[e.key]);
  else if (e.code === 'Space' && current) current.swing(0.65 + Math.random() * 0.3, Math.random() * 2 - 1);
  else if (e.key === 'Escape') showMenu();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ------------------------------------------------------------------- boot */
new GLTFLoader().load(
  `${import.meta.env.BASE_URL}models/arena.glb`,
  (gltf) => {
    const props = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      props[o.name] = o;
      // a multi-material prop arrives as a group named after the object, with
      // children "-1", "_1"…: register it under the parent's name too
      const parent = o.parent;
      if (parent && parent !== gltf.scene && !props[parent.name]) props[parent.name] = parent;
    });
    games = createGames({ scene, props, hud, beep });
  },
  undefined,
  (err) => {
    el.menuCode.textContent = 'ERR';
    el.players.textContent = 'Could not load models/arena.glb';
    console.error(err);
  }
);

const clock = new THREE.Clock();

function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  current?.update(dt);

  const target = current ? CAMERAS[current.key] : CAMERAS.menu;
  camPos.set(...target.pos);
  camLook.set(...target.look);
  camera.position.lerp(camPos, 1 - Math.pow(0.001, dt));
  camera.lookAt(camLook);

  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
