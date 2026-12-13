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
import Constants from 'expo-constants';
import { DeviceMotion } from 'expo-sensors';
import * as Haptics from 'expo-haptics';

const SWING_TRIGGER = 3.2; // rad/s — how hard you must swing
const SWING_RESET = 1.2; // rad/s — below this, you may swing again
const MAX_RATE = 14; // rad/s that counts as a full-power swing
const SEND_GAP = 260; // ms between swings, so a shake is not ten swings

/** ws://<the computer running `npm start`>:4000, taken from Metro's address. */
function serverUrl() {
  const hostUri = Constants.expoConfig?.hostUri || Constants.expoGoConfig?.debuggerHost || '';
  const host = hostUri.split(':')[0];
  if (!host) return '';
  return `ws://${host}:4000/ws`;
}

export default function App() {
  const [code, setCode] = useState('');
  const [server, setServer] = useState(() => serverUrl());
  const [status, setStatus] = useState('idle'); // idle | joining | joined | closed
  const [error, setError] = useState('');
  const [game, setGame] = useState('Menu');
  const [feedback, setFeedback] = useState({ text: '', tone: '' });
  const wsRef = useRef(null);
  const lastSent = useRef(0);
  const armed = useRef(true);

  const send = useCallback((msg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }, []);

  const connect = useCallback(() => {
    if (!server) {
      setError('Could not work out the computer’s address. Type it above, like 192.168.1.20:4000');
      return;
    }
    setError('');
    setStatus('joining');
    const ws = new WebSocket(server);
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', code }));
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.t === 'joined') setStatus('joined');
      else if (m.t === 'error') {
        setError(m.message);
        setStatus('idle');
      } else if (m.t === 'game') setGame(m.name);
      else if (m.t === 'feedback') {
        setFeedback({ text: m.text, tone: m.tone });
        if (m.tone === 'good') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        else if (m.tone === 'bad') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } else if (m.t === 'closed') {
        setStatus('closed');
        setError('The game screen left. Check the TV.');
      }
    };
    ws.onerror = () => {
      setStatus('idle');
      setError(`Could not reach ${server}. Is \`npm start\` running, and is the phone on the same Wi-Fi?`);
    };
    ws.onclose = () => {
      if (wsRef.current === ws) setStatus((s) => (s === 'joining' ? 'idle' : s));
    };
  }, [code, server]);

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

  const disconnect = () => {
    wsRef.current?.close();
    wsRef.current = null;
    setStatus('idle');
    setGame('Menu');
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

      <Text style={styles.label}>Computer</Text>
      <TextInput
        style={styles.server}
        value={server}
        onChangeText={setServer}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="ws://192.168.1.20:4000/ws"
        placeholderTextColor="#3d4f68"
      />

      <Pressable
        disabled={code.length !== 4 || status === 'joining'}
        onPress={connect}
        style={({ pressed }) => [
          styles.join,
          (code.length !== 4 || status === 'joining') && { opacity: 0.4 },
          pressed && { transform: [{ scale: 0.98 }] },
        ]}
      >
        {status === 'joining' ? (
          <ActivityIndicator color="#08131f" />
        ) : (
          <Text style={styles.joinText}>CONNECT</Text>
        )}
      </Pressable>

      {!!error && <Text style={styles.error}>{error}</Text>}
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
  label: { alignSelf: 'flex-start', color: '#5d7391', fontSize: 12, marginTop: 22 },
  server: {
    alignSelf: 'stretch',
    color: '#dfe9f7',
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#22334d',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
  hint: { color: '#5d7391', fontSize: 12, textAlign: 'center', marginTop: 22, lineHeight: 18 },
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
