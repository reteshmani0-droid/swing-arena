// Swing Arena — the phone is the remote.
// It joins the room shown on the TV, reads the gyroscope, and sends swings.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DeviceMotion } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import { connectRelay, BROKERS } from '../shared/relay.js';

const SWING_TRIGGER = 180; // deg/s — how hard you must swing
const SWING_RESET = 60; // deg/s — below this, you may swing again
const MAX_RATE = 700; // deg/s that counts as a full-power swing
const SEND_GAP = 260; // ms between swings, so a shake is not ten swings
const JOIN_EVERY = 2500; // ms between "let me in" until the screen answers
const PING_EVERY = 5000; // ms, so the screen knows the phone is still there

export default function App() {
  const [code, setCode] = useState('');
  const [relayUrl, setRelayUrl] = useState(BROKERS[0]);
  const [status, setStatus] = useState('idle'); // idle | joining | joined
  const [error, setError] = useState('');
  const [game, setGame] = useState('Menu');
  const [feedback, setFeedback] = useState({ text: '', tone: '' });
  const relayRef = useRef(null);
  const joined = useRef(false);
  const timers = useRef([]);
  const lastSent = useRef(0);
  const armed = useRef(true);

  const send = useCallback((msg) => relayRef.current?.send(msg), []);

  const stopTimers = () => {
    timers.current.forEach(clearInterval);
    timers.current = [];
  };

  const connect = useCallback(() => {
    stopTimers();
    setError('');
    setStatus('joining');
    joined.current = false;

    relayRef.current = connectRelay({
      urls: [relayUrl, ...BROKERS.filter((b) => b !== relayUrl)],
      sub: `swing-arena/v1/${code}/down`,
      pub: `swing-arena/v1/${code}/up`,
      onStatus(s) {
        if (s === 'open') relayRef.current?.send({ t: 'join' });
        if (s === 'closed' && joined.current) {
          joined.current = false;
          setStatus('joining');
          setError('Lost the link to the screen — reconnecting…');
        }
      },
      onMessage(m) {
        if (m.t === 'game') {
          joined.current = true;
          setStatus('joined');
          setError('');
          setGame(m.name);
        } else if (m.t === 'feedback') {
          setFeedback({ text: m.text, tone: m.tone });
          if (m.tone === 'good') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          else if (m.tone === 'bad') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        }
      },
    });

    timers.current.push(
      setInterval(() => {
        if (!joined.current) relayRef.current?.send({ t: 'join' });
      }, JOIN_EVERY),
      setInterval(() => {
        if (joined.current) relayRef.current?.send({ t: 'ping' });
      }, PING_EVERY)
    );
    setTimeout(() => {
      if (!joined.current) setError(`Nothing answered on ${code}. Check the 4 digits on the screen.`);
    }, 8000);
  }, [code, relayUrl]);

  // Gyroscope -> swing
  useEffect(() => {
    if (status !== 'joined') return;
    let sub;
    let cancelled = false;
    (async () => {
      const perm = await DeviceMotion.requestPermissionsAsync();
      if (!perm.granted) {
        setError('Motion access is off. Allow it in Settings for Expo Go.');
        return;
      }
      DeviceMotion.setUpdateInterval(40);
      sub = DeviceMotion.addListener(({ rotationRate }) => {
        if (cancelled || !rotationRate) return;
        const { alpha = 0, beta = 0, gamma = 0 } = rotationRate;
        const rate = Math.hypot(alpha, beta, gamma);
        if (armed.current && rate > SWING_TRIGGER && Date.now() - lastSent.current > SEND_GAP) {
          armed.current = false;
          lastSent.current = Date.now();
          const power = Math.min(1, 0.3 + rate / MAX_RATE);
          // the axis you swing hardest along: alpha is a flat sweep, beta a forward chop
          const dir = Math.max(-1, Math.min(1, alpha / (rate || 1)));
          send({ t: 'swing', power, dir });
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } else if (rate < SWING_RESET) {
          armed.current = true;
        }
      });
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [status, send]);

  useEffect(() => stopTimers, []);

  const disconnect = () => {
    stopTimers();
    relayRef.current?.close();
    relayRef.current = null;
    joined.current = false;
    setStatus('idle');
    setGame('Menu');
    setFeedback({ text: '', tone: '' });
  };

  const theme = useMemo(
    () => (feedback.tone === 'good' ? '#58e08a' : feedback.tone === 'bad' ? '#ff6a6a' : '#ffd23f'),
    [feedback]
  );

  if (status === 'joined') {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.small}>SWING ARENA</Text>
        <Text style={styles.game}>{game}</Text>
        <Pressable
          style={({ pressed }) => [styles.swing, pressed && { transform: [{ scale: 0.97 }] }]}
          onPress={() => {
            send({ t: 'swing', power: 0.5 + Math.random() * 0.4, dir: Math.random() * 2 - 1 });
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          }}
        >
          <Text style={styles.swingText}>SWING</Text>
        </Pressable>
        <Text style={[styles.feedback, { color: theme }]}>{feedback.text || 'Swing the phone'}</Text>
        <Pressable onPress={() => send({ t: 'action', a: 'menu' })} hitSlop={12}>
          <Text style={styles.link}>Back to menu</Text>
        </Pressable>
        <Pressable onPress={disconnect} hitSlop={12}>
          <Text style={[styles.link, { opacity: 0.5 }]}>Disconnect</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <Text style={styles.title}>SWING ARENA</Text>
      <Text style={styles.sub}>Type the 4 digits on the screen</Text>

      <TextInput
        style={styles.code}
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 4))}
        keyboardType="number-pad"
        placeholder="····"
        placeholderTextColor="#3d4f68"
        maxLength={4}
        autoFocus
      />

      <Pressable
        disabled={code.length !== 4}
        onPress={connect}
        style={({ pressed }) => [
          styles.join,
          code.length !== 4 && { opacity: 0.4 },
          pressed && { transform: [{ scale: 0.98 }] },
        ]}
      >
        {status === 'joining' && !error ? (
          <ActivityIndicator color="#08131f" />
        ) : (
          <Text style={styles.joinText}>{status === 'joining' ? 'TRY AGAIN' : 'CONNECT'}</Text>
        )}
      </Pressable>

      {!!error && <Text style={styles.error}>{error}</Text>}

      <Text style={styles.label}>Relay — leave this alone unless the phone cannot connect</Text>
      <TextInput
        style={styles.server}
        value={relayUrl}
        onChangeText={setRelayUrl}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <Text style={styles.hint}>
        Your phone’s motion sensor becomes the remote. Allow motion access when asked.
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0a1220',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  small: { color: '#9fb0c9', letterSpacing: 3, fontSize: 12 },
  title: { color: '#fff', fontSize: 34, fontWeight: '900', letterSpacing: 4 },
  sub: { color: '#9fb0c9', fontSize: 15, marginBottom: 14 },
  code: {
    color: '#ffd23f',
    fontSize: 62,
    fontWeight: '900',
    letterSpacing: 16,
    textAlign: 'center',
    minWidth: 240,
    borderBottomWidth: 2,
    borderBottomColor: '#22334d',
    paddingVertical: 4,
  },
  label: { color: '#5d7391', fontSize: 11, marginTop: 24, textAlign: 'center' },
  server: {
    alignSelf: 'stretch',
    color: '#dfe9f7',
    fontSize: 13,
    borderWidth: 1,
    borderColor: '#22334d',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  join: {
    marginTop: 18,
    alignSelf: 'stretch',
    backgroundColor: '#58e08a',
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
  },
  joinText: { color: '#08131f', fontWeight: '900', fontSize: 18, letterSpacing: 2 },
  error: { color: '#ff8080', fontSize: 14, textAlign: 'center', marginTop: 14 },
  hint: { color: '#5d7391', fontSize: 12, textAlign: 'center', marginTop: 18, lineHeight: 18 },
  game: { color: '#ffd23f', fontSize: 26, fontWeight: '800', marginBottom: 8 },
  swing: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: '#58e08a',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 26,
  },
  swingText: { color: '#08131f', fontSize: 26, fontWeight: '900', letterSpacing: 2 },
  feedback: { fontSize: 24, fontWeight: '800', minHeight: 32 },
  link: { color: '#9fb0c9', fontSize: 15, marginTop: 18 },
});
