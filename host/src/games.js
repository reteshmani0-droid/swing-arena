// The four games. Each one owns a scene group, keeps its own score and reacts to swings.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;
const rand = (a, b) => a + Math.random() * (b - a);

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts });
}

function flat(color, w, d, y = 0, x = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

function box(color, w, h, d, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  return m;
}

/** A simple person so the pitch is not a ghost town. */
function figure(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 1.05, 10), mat(color, { roughness: 0.9 }));
  body.position.y = 0.62;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mat(0xd9b18c));
  head.position.y = 1.35;
  g.add(body, head);
  return g;
}

/** Straight flight along an arc from A to B. Simple, readable and easy to time. */
class Flight {
  constructor(obj, from, to, height, duration) {
    this.obj = obj;
    this.from = from.clone();
    this.to = to.clone();
    this.height = height;
    this.dur = duration;
    this.t = 0;
    this.done = false;
  }
  update(dt) {
    this.t = Math.min(1, this.t + dt / this.dur);
    // ease-out so the ball decelerates at the end, like a real approach
    const e = 1 - (1 - this.t) ** 2;
    this.obj.position.lerpVectors(this.from, this.to, e);
    this.obj.position.y += Math.sin(Math.PI * this.t) * this.height;
    if (this.t >= 1) this.done = true;
    return this.done;
  }
}

function tickHeld(held, dt) {
  const base = held.userData.base || 0;
  const a = held.userData.swing;
  if (!a) return;
  a.t = Math.min(1, a.t + dt / a.dur);
  const s = Math.sin(Math.PI * a.t);
  held.rotation.x = base - 1.5 * s * (0.7 + a.power * 0.5);
  held.rotation.z = -a.dir * 0.9 * s;
  if (a.t >= 1) {
    held.rotation.set(base, 0, 0);
    held.userData.swing = null;
  }
}

function doSwing(held, power, dir) {
  held.userData.swing = { t: 0, dur: 0.3, power, dir };
}

export function createGames(ctx) {
  const { scene, props, hud, beep } = ctx;
  const games = [];

  const inst = (name) => {
    const src = props[name];
    if (!src) throw new Error(`missing model ${name}`);
    const o = src.clone();
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(1);
    return o;
  };

  // ---------------------------------------------------------------- TENNIS
  function tennis() {
    const group = new THREE.Group();
    let held, ball, cpu, state, flight, timer;

    const reset = () => {
      state = { rally: 0, you: 0, cpu: 0, phase: 'serve' };
      ball.position.set(0, 1.1, -12);
      flight = null;
      timer = 0.6;
      hud.setScore('You 0 — 0 CPU');
      hud.setPrompt('Swing your phone as the ball comes in');
    };

    const serve = () => {
      flight = new Flight(ball, V(rand(-3, 3), 1.2, -12), V(rand(-1.4, 1.4), 1.0, 0.9), 0.7, 1.5);
      state.phase = 'incoming';
      timer = 0;
    };

    return {
      key: 'tennis',
      title: 'Tennis',
      mount() {
        group.add(flat(0x2f7d4a, 26, 30, 0));
        group.add(flat(0x2c6ba8, 9, 16, 0.01, 0, -4)); // court
        for (const x of [-4.5, 4.5]) group.add(box(0xf2f6ff, 0.09, 0.02, 16, x, 0.02, -4));
        group.add(box(0xf2f6ff, 9, 0.02, 0.09, 0, 0.02, -4));
        group.add(box(0xf2f6ff, 9, 0.02, 0.09, 0, 0.02, 3.6));
        // net
        const net = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.0), mat(0xdddddd, { transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
        net.position.set(0, 0.5, -4.5);
        group.add(net, box(0xffffff, 9.8, 0.07, 0.07, 0, 1.0, -4.5));

        held = inst('Racket');
        held.position.set(1.05, 0.15, 2.1);
        held.rotation.y = -0.3;
        held.scale.setScalar(2.2);
        ball = inst('TennisBall');
        ball.scale.setScalar(4.5);
        cpu = figure(0x2b3550);
        cpu.position.set(0, 0, -11.5);
        group.add(held, ball, cpu);
        scene.add(group);
        reset();
      },
      unmount() {
        scene.remove(group);
      },
      update(dt) {
        tickHeld(held, dt);
        if (timer > 0) {
          timer -= dt;
          if (timer <= 0 && state.phase === 'serve') serve();
        }
        if (flight && flight.update(dt)) {
          if (state.phase === 'incoming') {
            // ball reached the player without a swing
            state.cpu++;
            hud.setScore(`You ${state.you} — ${state.cpu} CPU`);
            hud.toast('MISS', 'bad');
            beep(140, 0.2, 'sawtooth');
            state.phase = 'dead';
            timer = 1.2;
            flight = null;
            hud.setPrompt('Swing as the ball comes in');
          } else if (state.phase === 'outgoing') {
            hud.setPrompt('Nice! Keep it going');
            flight = new Flight(ball, V(rand(-3, 3), 1.15, -12), V(rand(-1.2, 1.2), 1.0, 0.9), 0.7, 1.1);
            state.phase = 'incoming';
          }
        }
        if (state.phase === 'dead' && timer <= 0) reset();
      },
      swing(power, dir) {
        doSwing(held, power, dir);
        if (state.phase !== 'incoming' || !flight) return;
        if (ball.position.z < -3.2) return; // swung too early
        state.you++;
        state.rally++;
        hud.setScore(`You ${state.you} — ${state.cpu} CPU`);
        hud.toast(state.rally > 3 ? 'RALLY!' : 'HIT!', 'good');
        beep(520 + state.rally * 40, 0.09, 'triangle');
        flight = new Flight(ball, ball.position.clone(), V(rand(-3, 3), 1.2, -12), 0.8, 1.0);
        state.phase = 'outgoing';
      },
      action() {},
      reset,
    };
  }

  // ---------------------------------------------------------------- BASEBALL
  function baseball() {
    const group = new THREE.Group();
    let held, ball, state, flight, timer;

    const reset = () => {
      state = { pitches: 0, runs: 0, phase: 'wait', last: '' };
      ball.position.set(0, 1.6, -16);
      flight = null;
      timer = 1.2;
      hud.setScore('Pitch 1/9 · Runs 0');
      hud.setPrompt('Swing when the ball crosses the plate');
    };

    const pitch = () => {
      flight = new Flight(ball, V(rand(-0.25, 0.25), 1.9, -16), V(0, 1.05, 0.85), 0.25, 1.15);
      state.phase = 'pitch';
      hud.setScore(`Pitch ${state.pitches + 1}/9 · Runs ${state.runs}`);
    };

    const finish = (label, runs, tone) => {
      state.pitches++;
      state.runs += runs;
      state.phase = 'wait';
      timer = 1.8;
      hud.setScore(`Pitch ${Math.min(state.pitches + 1, 9)}/9 · Runs ${state.runs}`);
      hud.toast(label, tone);
      hud.setPrompt('');
      flight = null;
      if (state.pitches >= 9) {
        timer = 3.5;
        hud.toast(`GAME OVER · ${state.runs} RUNS`, 'good');
        state.phase = 'over';
      } else {
        ball.position.set(0, 1.6, -16);
      }
    };

    return {
      key: 'baseball',
      title: 'Baseball',
      mount() {
        group.add(flat(0x3c8a4f, 40, 44, 0));
        group.add(flat(0xb98a5a, 12, 18, 0.01, 0, -6)); // dirt infield
        const home = flat(0xe8e8e8, 1.6, 1.6, 0.02, 0, 0.4);
        home.rotation.z = Math.PI / 4;
        group.add(home);
        group.add(box(0xffffff, 0.12, 0.02, 1.2, 0.9, 0.02, 0.4));
        group.add(box(0xffffff, 0.12, 0.02, 1.2, -0.9, 0.02, 0.4));

        const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.0, 0.18, 20), mat(0xa87b4e));
        mound.position.set(0, 0.09, -16);
        group.add(mound);

        held = inst('Bat');
        held.position.set(1.05, 0.1, 1.1);
        held.rotation.z = 0.3;
        held.rotation.y = 0.4;
        held.scale.setScalar(1.6);
        ball = inst('Baseball');
        ball.scale.setScalar(4.5);
        const pitcher = figure(0x22304a);
        pitcher.position.set(0, 0, -15.6);
        group.add(held, ball, pitcher);
        scene.add(group);
        reset();
      },
      unmount() {
        scene.remove(group);
      },
      update(dt) {
        tickHeld(held, dt);
        if (flight) {
          flight.update(dt);
          if (flight.done) {
            flight = null;
            state.phase = 'wait';
            timer = 0.6;
            hud.setPrompt('Ball is past you');
            // a pitch that arrives untouched is a called strike; just move on
            state.pitches++;
            state.runs += 0;
            if (state.pitches >= 9) {
              hud.toast(`GAME OVER · ${state.runs} RUNS`, 'good');
              state.phase = 'over';
              timer = 3.5;
            }
          }
        } else if (timer > 0) {
          timer -= dt;
          if (timer <= 0 && state.phase !== 'over') pitch();
        }
        if (state.phase === 'over' && timer <= 0) reset();
      },
      swing(power, dir) {
        doSwing(held, power, dir);
        if (state.phase !== 'pitch' || !flight) return;
        const err = Math.abs(1 - flight.t);
        if (err < 0.25) {
          const home = power > 0.45;
          finish(home ? 'HOME RUN!' : 'DOUBLE', home ? 2 : 1, 'good');
          beep(760, 0.12, 'square');
        } else if (err < 0.5) {
          finish('BASE HIT', 1, 'good');
          beep(600, 0.1, 'triangle');
        } else if (err < 0.8) {
          finish('FOUL', 0, '');
          beep(300, 0.1, 'sine');
        } else {
          finish('MISS', 0, 'bad');
          beep(140, 0.2, 'sawtooth');
        }
        flight = null;
        ball.visible = true;
        ball.position.set(0, 1.2, 0.5);
      },
      action() {},
      reset,
    };
  }

  // ---------------------------------------------------------------- CRICKET
  function cricket() {
    const group = new THREE.Group();
    let held, ball, state, legs, timer;

    const reset = () => {
      state = { runs: 0, wickets: 0, balls: 0 };
      ball.position.set(0, 1.9, -17);
      legs = [];
      timer = 1.0;
      hud.setScore('Runs 0/0 · Wickets 0/3 · Ball 1 of 12');
      hud.setPrompt('Swing as the ball reaches the crease');
    };

    const bowl = () => {
      const bounce = V(rand(-0.15, 0.15), 0.12, -7);
      legs = [
        new Flight(ball, V(0, 1.9, -15), bounce, 0.2, 0.6),
        new Flight(ball, bounce.clone(), V(rand(-0.2, 0.2), 0.95, 0.7), 0.1, 0.5),
      ];
      state.phase = 'bowl';
    };

    const outcome = (label, runs, tone, wicket) => {
      state.balls++;
      state.runs += runs;
      if (wicket) state.wickets++;
      hud.setScore(`Runs ${state.runs} · Wickets ${state.wickets}/3 · Ball ${Math.min(state.balls + 1, 12)} of 12`);
      hud.toast(label, tone);
      hud.setPrompt('');
      timer = 1.8;
      ball.position.set(0, 1.9, -17);
      legs = [];
      if (state.wickets >= 3 || state.balls >= 12) {
        hud.toast(`INNINGS OVER · ${state.runs} RUNS`, 'good');
        state.phase = 'over';
        timer = 3.5;
      } else {
        state.phase = 'wait';
      }
    };

    return {
      key: 'cricket',
      title: 'Cricket',
      mount() {
        group.add(flat(0x3f8f52, 46, 40, 0));
        group.add(flat(0xcbb489, 3.2, 14, 0.01, 0, -6)); // pitch
        // stumps at the batsman's end
        for (const x of [-0.16, 0, 0.16]) group.add(box(0xf7f3e8, 0.05, 0.7, 0.05, x, 0.35, 0.9));
        group.add(box(0xf7f3e8, 0.14, 0.04, 0.04, -0.16, 0.72, 0.9));
        group.add(box(0xf7f3e8, 0.14, 0.04, 0.04, 0.16, 0.72, 0.9));
        // bowler's stumps
        for (const x of [-0.16, 0, 0.16]) group.add(box(0xf7f3e8, 0.05, 0.7, 0.05, x, 0.35, -15));

        held = inst('CricketBat');
        held.position.set(1.0, 0, 1.05);
        held.rotation.z = 0.16;
        held.rotation.y = 0.35;
        held.scale.setScalar(1.9);
        ball = inst('CricketBall');
        ball.scale.setScalar(4.2);
        const bowler = figure(0x7a2230);
        bowler.position.set(0, 0, -15.4);
        group.add(held, ball, bowler);
        scene.add(group);
        reset();
      },
      unmount() {
        scene.remove(group);
      },
      update(dt) {
        tickHeld(held, dt);
        if (legs.length) {
          if (legs[0].update(dt)) {
            legs.shift();
            if (!legs.length) {
              // past the bat untouched
              outcome('BOWLED!', 0, 'bad', true);
              beep(140, 0.3, 'sawtooth');
            }
          }
        } else if (timer > 0) {
          timer -= dt;
          if (timer <= 0 && state.phase !== 'over') bowl();
        }
        if (state.phase === 'over' && timer <= 0) reset();
      },
      swing(power, dir) {
        doSwing(held, power, dir);
        if (state.phase !== 'bowl' || legs.length !== 1) return; // only after the bounce
        const err = Math.abs(1 - legs[0].t);
        if (err < 0.3) {
          outcome('SIX!', 6, 'good', false);
          beep(900, 0.16, 'square');
        } else if (err < 0.55) {
          outcome('FOUR!', 4, 'good', false);
          beep(760, 0.12, 'triangle');
        } else if (err < 0.85) {
          outcome('Single', 1, '', false);
          beep(500, 0.1, 'sine');
        } else {
          outcome('MISS', 0, 'bad', true);
          beep(140, 0.2, 'sawtooth');
        }
      },
      action() {},
      reset,
    };
  }

  // ---------------------------------------------------------------- BOWLING
  function bowling() {
    const group = new THREE.Group();
    let ball, state, pins, timer, flying;

    const pinSpots = () => {
      const spots = [];
      for (let row = 0; row < 4; row++) {
        for (let i = 0; i <= row; i++) {
          spots.push(V((i - row / 2) * 0.31, 0, -11.5 - row * 0.28));
        }
      }
      return spots;
    };

    const layPins = () => {
      for (const p of pins) group.remove(p);
      pins = pinSpots().map((p) => {
        const o = inst('Pin');
        o.position.copy(p);
        o.rotation.set(0, 0, 0);
        o.scale.setScalar(1.5);
        o.userData.down = false;
        group.add(o);
        return o;
      });
    };

    const reset = () => {
      state = { frame: 1, roll: 1, total: 0, framePins: 0, phase: 'ready' };
      flying = null;
      ball.position.set(0, 0.12, -0.6);
      ball.visible = true;
      layPins();
      timer = 0;
      hud.setScore(`Frame 1/10 · Total 0`);
      hud.setPrompt('Swing your phone forward to bowl');
    };

    const nextRoll = () => {
      const standing = pins.filter((p) => !p.userData.down).length;
      state.framePins = 10 - standing;
      if (standing === 0) {
        hud.toast(state.roll === 1 ? 'STRIKE!' : 'SPARE!', 'good');
        beep(820, 0.16, 'square');
        state.frame++;
        state.roll = 1;
        state.total += 10;
        layPins();
      } else if (state.roll === 1) {
        state.roll = 2;
        hud.setPrompt('Second roll — finish the frame');
      } else {
        state.frame++;
        state.roll = 1;
        state.total += state.framePins;
        state.framePins = 0;
        layPins();
      }
      hud.setScore(`Frame ${Math.min(state.frame, 10)}/10 · Total ${state.total}`);
      if (state.frame > 10) {
        state.phase = 'over';
        hud.toast(`FINAL · ${state.total} PINS`, 'good');
        timer = 4;
      } else {
        state.phase = 'ready';
        ball.position.set(0, 0.12, -0.6);
        ball.visible = true;
        timer = 0;
        hud.setPrompt('Swing your phone forward to bowl');
      }
    };

    return {
      key: 'bowling',
      title: 'Bowling',
      mount() {
        group.add(flat(0x101826, 40, 40, 0));
        // lane
        group.add(flat(0xc99a5b, 1.7, 13, 0.01, 0, -5.9));
        for (const x of [-0.94, 0.94]) group.add(box(0x8a5a2b, 0.18, 0.12, 13, x, 0.06, -5.9));
        // gutters
        for (const x of [-1.2, 1.2]) group.add(box(0x0b1220, 0.3, 0.02, 13, x, 0.012, -5.9));
        // arrows and pins deck
        group.add(flat(0x6f4a25, 1.7, 1.6, 0.02, 0, -11.5));

        ball = inst('BowlingBall');
        pins = [];
        group.add(ball);
        scene.add(group);
        reset();
      },
      unmount() {
        scene.remove(group);
      },
      update(dt) {
        if (flying) {
          if (flying.update(dt)) {
            flying = null;
            ball.visible = false;
            // resolve what the ball hit
            const bx = ball.position.x;
            const knocked = new Set();
            for (const p of pins) {
              if (Math.abs(p.position.x - bx) < 0.17 + flyingPower * 0.13) knocked.add(p);
            }
            let spread = true;
            let guard = 0;
            while (spread && guard++ < 6) {
              spread = false;
              for (const p of pins) {
                if (knocked.has(p)) continue;
                for (const k of knocked) {
                  if (p.position.distanceTo(k.position) < 0.36 && Math.random() < 0.55 + flyingPower * 0.4) {
                    knocked.add(p);
                    spread = true;
                    break;
                  }
                }
              }
            }
            knocked.forEach((p, i) => {
              p.userData.down = true;
              p.userData.fall = { t: 0, dur: 0.35, dir: Math.random() > 0.5 ? 1 : -1, delay: i * 0.02 };
            });
            beep(knocked.size ? 420 : 180, 0.14, 'triangle');
            timer = 1.3;
          }
        }
        for (const p of pins) {
          const f = p.userData.fall;
          if (!f) continue;
          if (f.delay > 0) {
            f.delay -= dt;
            continue;
          }
          f.t = Math.min(1, f.t + dt / f.dur);
          p.rotation.z = f.dir * f.t * (Math.PI / 2);
          p.position.y = -f.t * 0.02;
        }
        if (timer > 0) {
          timer -= dt;
          if (timer <= 0) nextRoll();
        }
        if (state.phase === 'over' && timer > 0) timer -= dt;
        if (state.phase === 'over' && timer <= 0) reset();
      },
      swing(power, dir) {
        if (state.phase !== 'ready') return;
        state.phase = 'rolling';
        flyingPower = power;
        const target = V(dir * 0.55 + rand(-0.05, 0.05), 0.12, -11.2);
        flying = new Flight(ball, V(0, 0.12, -0.6), target, 0, 1.25);
        hud.setPrompt('Rolling…');
        beep(260, 0.1, 'sine');
      },
      action() {},
      reset,
    };
  }

  let flyingPower = 0.6;

  games.push(tennis(), cricket(), baseball(), bowling());
  return games;
}
