/**
 * ChatContext — conversations, messages, and the streaming state machine.
 *
 * Persistence (M2.6 — "real memory"):
 *   • Every chat is saved on THIS phone (AsyncStorage) so it survives app kills.
 *     Storage is scoped per user, so two accounts on one phone never mix.
 *   • When signed in AND "Save chat history" is on, chats are also synced to
 *     the user's Supabase account (conversations + messages tables, own rows
 *     only, enforced by RLS). Signing in on a new phone restores them.
 *   • "Save chat history" OFF pauses saving (device and cloud). Existing
 *     saved chats are kept until the user deletes them.
 *
 * Streaming model (matches the ChatGPT/DeepSeek UX):
 *   idle → generating (text reveals progressively, Stop button visible)
 *        → completed | stopped (partial text kept, marked) | error (retry offered)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, recordStudySession, sendChatMessage, type Attachment } from '../services/api';
import { supabase } from '../services/supabase';
import type { ChatStatus, Source } from '../types';
import { useAuth } from './AuthContext';
import { useSettings, type StudyMode } from './SettingsContext';

export interface ChatTopic {
  chapterNumber: number;
  chapterTitle: string;
  subtopic: string;
  chunkCode: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: Source[];
  followUps?: string[];
  suggestions?: string[];
  topic?: ChatTopic | null;
  status?: ChatStatus;
  attachments?: Attachment[];
  stopped?: boolean;
  isError?: boolean;
  liked?: 'up' | 'down' | null;
  createdAt: number;
}

export interface ConversationMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  archived: boolean;
}

interface ChatContextValue {
  conversations: ConversationMeta[];
  activeId: string | null;
  activeMessages: Message[];
  isGenerating: boolean;
  mode: StudyMode;
  draft: string;
  setMode: (m: StudyMode) => void;
  setDraft: (text: string) => void;
  send: (text: string, attachments?: Attachment[]) => Promise<void>;
  stop: () => void;
  regenerate: () => Promise<void>;
  newConversation: () => void;
  openConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  togglePin: (id: string) => void;
  toggleArchive: (id: string) => void;
  deleteConversation: (id: string) => void;
  likeMessage: (id: string, value: 'up' | 'down') => void;
  clearAll: () => void;
  /** 'device' = only on this phone · 'synced' = also saved to your account */
  storageState: 'off' | 'device' | 'synced';
}

const ChatContext = createContext<ChatContextValue | null>(null);

/** RFC4122 v4-style id. Needed because Supabase uuid columns reject other formats. */
function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const STORAGE_PREFIX = 'curio.chats.v2';

interface StoredChats {
  conversations: ConversationMeta[];
  messages: Record<string, Message[]>;
}

const EMPTY: StoredChats = { conversations: [], messages: {} };

export function ChatProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const settings = useSettings();

  // Scope = which account's chats are shown. Signed out / demo → 'device'.
  const scope = session?.user?.id ?? 'device';

  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [messagesByConvo, setMessagesByConvo] = useState<Record<string, Message[]>>({});
  // The scope whose stored chats are currently loaded in memory. Saving is
  // only allowed when this matches `scope` — prevents writing one account's
  // chats into another account's storage during a switch.
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [mode, setMode] = useState<StudyMode>('quick');
  const [draft, setDraft] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const streamsRef = useRef<Set<string>>(new Set());
  const dirtyRef = useRef<Set<string>>(new Set()); // conversations waiting to sync to cloud

  // ---- Study session tracking (M-progress) ----------------------------------
  // A session = active time in one conversation. It starts with your first
  // message there, ends after 5 min of no activity, when you switch chats, or
  // when the app goes to the background. Saved to the backend, which classifies
  // the topic and publishes it to Explore at 2+ hours.
  const SESSION_IDLE_MS = 5 * 60_000;
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = session?.access_token ?? null;
  const trackedRef = useRef<{
    convoId: string;
    title: string;
    firstQuestion: string;
    startedAt: number;
    lastActivityAt: number;
  } | null>(null);

  const closeTrackedSession = useCallback(() => {
    const s = trackedRef.current;
    trackedRef.current = null;
    const token = tokenRef.current;
    if (!s || !token) return; // signed out → nothing to record
    const activeSeconds = Math.round((s.lastActivityAt - s.startedAt) / 1000);
    recordStudySession(token, {
      kind: 'chat',
      conversationId: s.convoId,
      title: s.title,
      firstQuestion: s.firstQuestion,
      durationSeconds: activeSeconds + 60, // +1 min for reading the last answer
    }).catch((e) => console.warn('Study session not saved:', e));
  }, []);

  const touchTrackedSession = useCallback(
    (convoId: string, title: string, firstQuestion: string) => {
      const now = Date.now();
      const cur = trackedRef.current;
      if (cur && cur.convoId === convoId && now - cur.lastActivityAt < SESSION_IDLE_MS) {
        cur.lastActivityAt = now;
        return;
      }
      closeTrackedSession();
      trackedRef.current = { convoId, title, firstQuestion, startedAt: now, lastActivityAt: now };
    },
    [closeTrackedSession],
  );

  // Close sessions that have gone idle, and any session when the app leaves the foreground.
  useEffect(() => {
    const timer = setInterval(() => {
      const cur = trackedRef.current;
      if (cur && Date.now() - cur.lastActivityAt >= SESSION_IDLE_MS) closeTrackedSession();
    }, 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') closeTrackedSession();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [closeTrackedSession]);

  const persistOn = settings.ready && settings.chatHistoryEnabled;
  const hydrated = loadedScope === scope && settings.ready;
  const cloudOn = persistOn && !!session && !!supabase && hydrated;

  const activeMessages = useMemo(
    () => (activeId ? (messagesByConvo[activeId] ?? []) : []),
    [activeId, messagesByConvo],
  );

  // ---- Load this account's chats (device first, then cloud merge) -----------
  useEffect(() => {
    if (!settings.ready) return;
    let cancelled = false;
    (async () => {
      let stored: StoredChats = EMPTY;
      try {
        const raw = await AsyncStorage.getItem(`${STORAGE_PREFIX}:${scope}`);
        if (raw) stored = { ...EMPTY, ...JSON.parse(raw) };
      } catch {
        // Corrupt local chat storage → start empty rather than crash.
      }
      if (cancelled) return;
      setConversations(stored.conversations);
      setMessagesByConvo(stored.messages);
      setActiveId(null);
      setLoadedScope(scope);

      // Signed in: bring in chats saved on other phones / previous installs.
      if (session && supabase && settings.chatHistoryEnabled) {
        try {
          const userId = session.user.id;
          const { data: convos, error } = await supabase
            .from('conversations')
            .select('id,title,created_at,updated_at,pinned,archived')
            .eq('user_id', userId)
            .order('updated_at', { ascending: false })
            .limit(100);
          if (error) throw error;
          if (!convos?.length || cancelled) return;

          const ids = convos.map((c) => c.id);
          const { data: rows, error: mErr } = await supabase
            .from('messages')
            .select('client_id,conversation_id,role,content,sources,stopped,liked,created_at')
            .in('conversation_id', ids)
            .order('created_at', { ascending: true });
          if (mErr) throw mErr;

          const cloudMessages: Record<string, Message[]> = {};
          for (const r of rows ?? []) {
            (cloudMessages[r.conversation_id] ??= []).push({
              id: r.client_id,
              role: r.role,
              content: r.content,
              sources: (r.sources as Source[]) ?? [],
              stopped: r.stopped,
              liked: r.liked,
              createdAt: new Date(r.created_at).getTime(),
            });
          }
          const cloudMeta: ConversationMeta[] = convos.map((c) => ({
            id: c.id,
            title: c.title,
            createdAt: new Date(c.created_at).getTime(),
            updatedAt: new Date(c.updated_at).getTime(),
            pinned: c.pinned,
            archived: c.archived,
          }));

          if (cancelled) return;
          setConversations((prev) => {
            const cloudIds = new Set(cloudMeta.map((c) => c.id));
            return [...cloudMeta, ...prev.filter((c) => !cloudIds.has(c.id))].sort(
              (a, b) => b.updatedAt - a.updatedAt,
            );
          });
          setMessagesByConvo((prev) => ({ ...prev, ...cloudMessages }));
        } catch (e) {
          console.warn('Chat history sync (download) failed:', e);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Re-run when the account changes or settings finish loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, settings.ready]);

  // ---- Save to this phone (debounced, only while history is on) ------------
  useEffect(() => {
    if (!hydrated || !persistOn) return;
    const t = setTimeout(() => {
      const payload: StoredChats = { conversations, messages: messagesByConvo };
      AsyncStorage.setItem(`${STORAGE_PREFIX}:${scope}`, JSON.stringify(payload)).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [hydrated, persistOn, scope, conversations, messagesByConvo]);

  // ---- Sync changed conversations to the account (debounced) ---------------
  const markDirty = useCallback((id: string) => {
    dirtyRef.current.add(id);
  }, []);

  useEffect(() => {
    if (!cloudOn || dirtyRef.current.size === 0) return;
    // Waits for quiet time, so a streaming answer syncs once, when complete.
    const t = setTimeout(() => {
      const ids = [...dirtyRef.current];
      dirtyRef.current.clear();
      ids.forEach((id) => {
        const meta = conversations.find((c) => c.id === id);
        const client = supabase;
        if (!meta || !isUuid(id) || !session || !client) return;
        const msgs = (messagesByConvo[id] ?? []).filter((m) => !m.isError && (m.content.trim() || m.role === 'user'));

        const upload = async () => {
          const { error: cErr } = await client.from('conversations').upsert({
            id,
            user_id: session.user.id,
            title: meta.title,
            created_at: new Date(meta.createdAt).toISOString(),
            updated_at: new Date(meta.updatedAt).toISOString(),
            pinned: meta.pinned,
            archived: meta.archived,
          });
          if (cErr) throw cErr;
          if (msgs.length === 0) return;
          const { error: mErr } = await client.from('messages').upsert(
            msgs.map((m) => ({
              client_id: m.id,
              conversation_id: id,
              role: m.role,
              content: m.content,
              sources: m.sources ?? [],
              stopped: !!m.stopped,
              liked: m.liked ?? null,
              created_at: new Date(m.createdAt).toISOString(),
            })),
            { onConflict: 'client_id' },
          );
          if (mErr) throw mErr;
        };

        upload().catch((e) => {
          // Keep it for the next sync attempt; the phone copy is always safe.
          dirtyRef.current.add(id);
          console.warn('Chat history sync (upload) failed:', e);
        });
      });
    }, 800);
    return () => clearTimeout(t);
  }, [cloudOn, conversations, messagesByConvo, session]);

  const patchMessage = useCallback((convoId: string, msgId: string, patch: Partial<Message>) => {
    setMessagesByConvo((prev) => ({
      ...prev,
      [convoId]: (prev[convoId] ?? []).map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
    }));
  }, []);

  /** Progressive reveal: yields chunks of `text` until done or aborted. */
  const reveal = useCallback(
    async function* (text: string, signal: AbortSignal, chunkSize = 3) {
      const tokens = text.split(/(\s+)/); // keep whitespace so spacing renders naturally
      let buffer = '';
      for (let i = 0; i < tokens.length; i += chunkSize) {
        if (signal.aborted) {
          if (buffer) yield buffer;
          return;
        }
        buffer += tokens.slice(i, i + chunkSize).join('');
        yield buffer;
        await new Promise((r) => setTimeout(r, 28));
      }
    },
    [],
  );

  const runAssistantTurn = useCallback(
    async (convoId: string, historyForApi: { role: 'user' | 'assistant'; content: string }[], userText: string) => {
      const assistantId = uuid();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsGenerating(true);

      setMessagesByConvo((prev) => ({
        ...prev,
        [convoId]: [
          ...(prev[convoId] ?? []),
          { id: assistantId, role: 'assistant', content: '', sources: [], liked: null, createdAt: Date.now() },
        ],
      }));
      streamsRef.current.add(assistantId);

      try {
        // The Supabase access token lets the backend verify who is asking and
        // personalise the answer from their saved profile (never trusted blindly).
        const res = await sendChatMessage(
          { message: userText, history: historyForApi, customInstructions: settings.customInstructions },
          session?.access_token,
        );
        let revealed = '';
        for await (const chunk of reveal(res.answer, controller.signal)) {
          revealed = chunk;
          patchMessage(convoId, assistantId, { content: chunk });
        }
        const stoppedEarly = controller.signal.aborted && revealed.length < res.answer.length;
        patchMessage(convoId, assistantId, {
          content: stoppedEarly ? revealed : res.answer,
          sources: res.sources,
          followUps: stoppedEarly ? [] : res.followUps ?? [],
          suggestions: stoppedEarly ? [] : res.suggestions ?? [],
          topic: stoppedEarly ? null : res.topic ?? null,
          status: stoppedEarly ? undefined : res.status,
          stopped: stoppedEarly,
        });
      } catch (e) {
        let content: string;
        if (e instanceof ApiError && e.status === 429) {
          const resets = typeof e.body.resetsAt === 'string' ? new Date(e.body.resetsAt) : null;
          const when = resets
            ? `Your questions reset at ${resets.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST.`
            : 'Your questions reset tomorrow.';
          content = `${e.message} ${when} You can upgrade your plan in Profile to ask more.`;
        } else if (e instanceof ApiError && e.status === 401) {
          content = 'Please sign in again to ask Curio questions. Open Profile to sign in.';
        } else {
          content = `Something went wrong while reaching Curio. Check your connection and that the backend is running. (${e instanceof Error ? e.message : 'unknown error'})`;
        }
        patchMessage(convoId, assistantId, {
          content,
          isError: true,
          stopped: false,
        });
      } finally {
        streamsRef.current.delete(assistantId);
        abortRef.current = null;
        setIsGenerating(false);
        markDirty(convoId);
      }
    },
    [patchMessage, reveal, session, settings.customInstructions, markDirty],
  );

  const send = useCallback(
    async (text: string, attachments?: Attachment[]) => {
      const trimmed = text.trim();
      if (!trimmed || isGenerating) return;

      let convoId = activeId;
      const now = Date.now();

      if (!convoId) {
        convoId = uuid();
        const title = trimmed.length > 42 ? `${trimmed.slice(0, 42)}…` : trimmed;
        const newId = convoId;
        setConversations((prev) => [
          { id: newId, title, createdAt: now, updatedAt: now, pinned: false, archived: false },
          ...prev,
        ]);
        setActiveId(newId);
      }

      const historyForApi = (messagesByConvo[convoId] ?? [])
        .filter((m) => !m.isError && (m.role === 'user' || m.content))
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessagesByConvo((prev) => ({
        ...prev,
        [convoId!]: [
          ...(prev[convoId!] ?? []),
          { id: uuid(), role: 'user', content: trimmed, attachments, createdAt: Date.now() },
        ],
      }));
      setConversations((prev) =>
        prev.map((c) => (c.id === convoId ? { ...c, updatedAt: Date.now() } : c)),
      );

      const title = conversations.find((c) => c.id === convoId)?.title ?? trimmed;
      touchTrackedSession(convoId, title, trimmed);

      await runAssistantTurn(convoId, historyForApi, trimmed);
    },
    [activeId, isGenerating, messagesByConvo, runAssistantTurn, conversations, touchTrackedSession],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const regenerate = useCallback(async () => {
    if (!activeId || isGenerating) return;
    const msgs = messagesByConvo[activeId] ?? [];
    // Find last user message; drop everything after it and re-run.
    let lastUserIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;
    const userText = msgs[lastUserIdx].content;
    const historyForApi = msgs
      .slice(0, lastUserIdx)
      .filter((m) => !m.isError)
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessagesByConvo((prev) => ({ ...prev, [activeId]: prev[activeId].slice(0, lastUserIdx + 1) }));
    await runAssistantTurn(activeId, historyForApi, userText);
  }, [activeId, isGenerating, messagesByConvo, runAssistantTurn]);

  const newConversation = useCallback(() => {
    if (isGenerating) stop();
    setActiveId(null);
  }, [isGenerating, stop]);

  const openConversation = useCallback(
    (id: string) => {
      if (isGenerating) stop();
      setActiveId(id);
    },
    [isGenerating, stop],
  );

  const renameConversation = useCallback(
    (id: string, title: string) => {
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
      markDirty(id);
    },
    [markDirty],
  );

  const togglePin = useCallback(
    (id: string) => {
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)));
      markDirty(id);
    },
    [markDirty],
  );

  const toggleArchive = useCallback(
    (id: string) => {
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, archived: !c.archived } : c)));
      markDirty(id);
    },
    [markDirty],
  );

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setMessagesByConvo((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      dirtyRef.current.delete(id);
      if (activeId === id) setActiveId(null);
      if (session && supabase && isUuid(id)) {
        // Cascades to its messages (foreign key on delete cascade).
        supabase.from('conversations').delete().eq('id', id).then(({ error }) => {
          if (error) console.warn('Delete (cloud) failed:', error);
        });
      }
    },
    [activeId, session],
  );

  const likeMessage = useCallback(
    (id: string, value: 'up' | 'down') => {
      if (!activeId) return;
      setMessagesByConvo((prev) => ({
        ...prev,
        [activeId]: (prev[activeId] ?? []).map((m) =>
          m.id === id ? { ...m, liked: m.liked === value ? null : value } : m,
        ),
      }));
      markDirty(activeId);
    },
    [activeId, markDirty],
  );

  const clearAll = useCallback(() => {
    if (isGenerating) stop();
    const unpinnedIds = conversations.filter((c) => !c.pinned).map((c) => c.id);
    setConversations((prev) => prev.filter((c) => c.pinned));
    setMessagesByConvo((prev) => {
      const next: Record<string, Message[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (conversations.find((c) => c.id === k && c.pinned)) next[k] = v;
      }
      return next;
    });
    unpinnedIds.forEach((id) => dirtyRef.current.delete(id));
    if (session && supabase && unpinnedIds.length) {
      supabase
        .from('conversations')
        .delete()
        .in('id', unpinnedIds)
        .then(({ error }) => {
          if (error) console.warn('Clear (cloud) failed:', error);
        });
    }
    setActiveId(null);
  }, [conversations, isGenerating, stop, session]);

  const storageState: ChatContextValue['storageState'] = !persistOn
    ? 'off'
    : cloudOn
      ? 'synced'
      : 'device';

  const value: ChatContextValue = {
    conversations,
    activeId,
    activeMessages,
    isGenerating,
    mode,
    draft,
    setMode,
    setDraft,
    send,
    stop,
    regenerate,
    newConversation,
    openConversation,
    renameConversation,
    togglePin,
    toggleArchive,
    deleteConversation,
    likeMessage,
    clearAll,
    storageState,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
