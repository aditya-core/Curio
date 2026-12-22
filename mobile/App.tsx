import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Message, Source } from './types';
import { sendChatMessage } from './services/api';

// Suggested conversation starters (master prompt §12)
const STARTERS = [
  'Why did ancient civilisations develop near rivers?',
  'What makes geography influence politics?',
  'How did democracy evolve?',
  'Why do borders change?',
  'What can history teach us about the present?',
];

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function SourceCard({ source }: { source: Source }) {
  const pages =
    source.pageStart != null && source.pageEnd != null
      ? `Pages ${source.pageStart}–${source.pageEnd}`
      : source.pageStart != null
        ? `Page ${source.pageStart}`
        : null;
  return (
    <View style={styles.sourceCard}>
      <Text style={styles.sourceTitle}>
        Class {source.class} · {source.subject}
      </Text>
      <Text style={styles.sourceChapter}>Chapter: {source.chapter}</Text>
      {pages ? <Text style={styles.sourcePages}>{pages}</Text> : null}
    </View>
  );
}

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  const scrollToEnd = () => {
    // Small delay so the new bubble is laid out before scrolling.
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || loading) return;

    const userMsg: Message = { id: uid(), role: 'user', content: text, createdAt: Date.now() };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);
    scrollToEnd();

    try {
      const history = nextMessages.map((m) => ({ role: m.role, content: m.content }));
      const res = await sendChatMessage({ message: text, history });
      const aiMsg: Message = {
        id: uid(),
        role: 'assistant',
        content: res.answer,
        sources: res.sources,
        status: res.status,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (e) {
      const errMsg: Message = {
        id: uid(),
        role: 'assistant',
        content: `Sorry, I couldn't reach the backend. Check that it's running and EXPO_PUBLIC_API_URL is correct. (${e instanceof Error ? e.message : 'unknown error'})`,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
      scrollToEnd();
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setInput('');
  };

  const showWelcome = messages.length === 0;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'android' ? 'height' : 'padding'}
    >
      <StatusBar style="dark" />

      {/* Top bar */}
      <View style={styles.header}>
        <View>
          <Text style={styles.appName}>Curio</Text>
          <Text style={styles.appTagline}>NCERT conversations, made natural</Text>
        </View>
        <Pressable style={styles.newChatBtn} onPress={startNewChat}>
          <Text style={styles.newChatBtnText}>+ New chat</Text>
        </Pressable>
      </View>

      {/* Chat area */}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.welcome}>
            <Text style={styles.welcomeTitle}>Hey! What have you been curious about lately?</Text>
            <Text style={styles.welcomeSub}>
              History, geography, politics, and the fascinating connections between them. Let's explore.
            </Text>
            <View style={styles.starters}>
              {STARTERS.map((s) => (
                <Pressable key={s} style={styles.chip} onPress={() => send(s)}>
                  <Text style={styles.chipText}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.bubbleRow, item.role === 'user' ? styles.rowUser : styles.rowAi]}>
            <View style={[styles.bubble, item.role === 'user' ? styles.bubbleUser : styles.bubbleAi]}>
              <Text style={[styles.bubbleText, item.role === 'user' ? styles.textUser : styles.textAi]}>
                {item.content}
              </Text>
              {item.sources && item.sources.length > 0 ? (
                <View style={styles.sources}>
                  {item.sources.map((s, i) => (
                    <SourceCard key={i} source={s} />
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        )}
        ListFooterComponent={
          loading ? (
            <View style={styles.thinking}>
              <ActivityIndicator size="small" color="#5b6cff" />
              <Text style={styles.thinkingText}>Curio is thinking…</Text>
            </View>
          ) : undefined
        }
      />

      {/* Input bar */}
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask about history, geography, politics…"
          placeholderTextColor="#9aa0b5"
          multiline
          onSubmitEditing={() => send(input)}
          returnKeyType="send"
        />
        <Pressable
          style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
          onPress={() => send(input)}
          disabled={!input.trim() || loading}
        >
          <Text style={styles.sendBtnText}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f7f8fc' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e6e8f2',
  },
  appName: { fontSize: 22, fontWeight: '700', color: '#1a1d2e' },
  appTagline: { fontSize: 12, color: '#6b7089', marginTop: 2 },
  newChatBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#eef0ff',
  },
  newChatBtnText: { color: '#3f4bd8', fontWeight: '600', fontSize: 13 },
  listContent: { paddingHorizontal: 14, paddingVertical: 12, flexGrow: 1 },
  welcome: { paddingTop: 24 },
  welcomeTitle: { fontSize: 20, fontWeight: '700', color: '#1a1d2e', lineHeight: 28 },
  welcomeSub: { fontSize: 14, color: '#6b7089', marginTop: 8, lineHeight: 20 },
  starters: { marginTop: 18, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e6e8f2',
  },
  chipText: { fontSize: 14, color: '#2a2e45' },
  bubbleRow: { flexDirection: 'row', marginBottom: 10 },
  rowUser: { justifyContent: 'flex-end' },
  rowAi: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  bubbleUser: { backgroundColor: '#5b6cff', borderBottomRightRadius: 4 },
  bubbleAi: { backgroundColor: '#ffffff', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: '#e6e8f2' },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  textUser: { color: '#ffffff' },
  textAi: { color: '#1a1d2e' },
  sources: { marginTop: 8, gap: 6 },
  sourceCard: {
    backgroundColor: '#f2f4ff',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  sourceTitle: { fontSize: 12, fontWeight: '700', color: '#3f4bd8' },
  sourceChapter: { fontSize: 12, color: '#2a2e45', marginTop: 2 },
  sourcePages: { fontSize: 11, color: '#6b7089', marginTop: 2 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  thinkingText: { fontSize: 13, color: '#6b7089' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 20,
    paddingTop: 8,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e6e8f2',
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: '#f2f4fa',
    fontSize: 15,
    color: '#1a1d2e',
  },
  sendBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: '#5b6cff',
  },
  sendBtnDisabled: { opacity: 0.45 },
  sendBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
});
