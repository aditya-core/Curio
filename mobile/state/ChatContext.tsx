/**
 * ChatContext — conversations, messages, and the streaming state machine.
 *
 * Streaming model (matches the ChatGPT/DeepSeek UX):
 *   idle → generating (text reveals progressively, Stop button visible)
 *        → completed | stopped (partial text kept, marked) | error (retry offered)
 *
 * Today the "stream" is a progressive reveal of the backend/mock reply
 * (word-by-word). When the backend adds SSE streaming (roadmap), the same
 * state machine drives real token chunks — no UI changes needed.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { sendChatMessage, type Attachment } from '../services/api';
import type { Source } from '../types';
import { useAuth } from './AuthContext';
import type { StudyMode } from './SettingsContext';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: Source[];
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
}

const ChatContext = createContext<ChatContextValue | null>(null);

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Seed history so the sidebar shows its full grouping design (Today / 7 days / Older). */
function seedConversations(): ConversationMeta[] {
  const now = Date.now();
  return [
    { id: 'c1', title: 'Why did the Non-Cooperation Movement end?', createdAt: now - 2 * HOUR, updatedAt: now - 2 * HOUR, pinned: true, archived: false },
    { id: 'c2', title: 'Rivers and early civilisations', createdAt: now - 5 * HOUR, updatedAt: now - 5 * HOUR, pinned: false, archived: false },
    { id: 'c3', title: 'Federalism in India — basics', createdAt: now - 1 * DAY, updatedAt: now - 1 * DAY, pinned: false, archived: false },
    { id: 'c4', title: 'How do mountains affect climate?', createdAt: now - 3 * DAY, updatedAt: now - 3 * DAY, pinned: true, archived: false },
    { id: 'c5', title: 'Partition — causes and consequences', createdAt: now - 6 * DAY, updatedAt: now - 6 * DAY, pinned: false, archived: false },
    { id: 'c6', title: 'What makes a resource renewable?', createdAt: now - 12 * DAY, updatedAt: now - 12 * DAY, pinned: false, archived: false },
    { id: 'c7', title: 'Democracy vs other systems', createdAt: now - 20 * DAY, updatedAt: now - 20 * DAY, pinned: false, archived: false },
    { id: 'c8', title: 'Soil types in India', createdAt: now - 2 * DAY, updatedAt: now - 2 * DAY, pinned: false, archived: true },
  ];
}

const seedMessages: Record<string, Message[]> = {
  c1: [
    { id: 'm1', role: 'user', content: 'Why did the Non-Cooperation Movement end?', createdAt: Date.now() - 2 * HOUR },
    {
      id: 'm2',
      role: 'assistant',
      content:
        'The Non-Cooperation Movement (1920–22) ended mainly after the **Chauri Chaura incident** in February 1922, when a protest turned violent and a police station was burned.\n\nGandhiji believed the movement was not yet ready for a nationwide, non-violent mass struggle, so he called it off.\n\n- Violent turn at Chauri Chaura\n- Gandhi\'s commitment to non-violence\n- The movement was suspended, not a failure — it built mass participation\n\nWant to explore what happened next?',
      sources: [],
      liked: null,
      createdAt: Date.now() - 2 * HOUR + 30_000,
    },
  ],
};

export function ChatProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<ConversationMeta[]>(seedConversations);
  const [messagesByConvo, setMessagesByConvo] = useState<Record<string, Message[]>>(seedMessages);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [mode, setMode] = useState<StudyMode>('quick');
  const [draft, setDraft] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const streamsRef = useRef<Set<string>>(new Set());
  const { session } = useAuth();

  const activeMessages = useMemo(
    () => (activeId ? (messagesByConvo[activeId] ?? []) : []),
    [activeId, messagesByConvo],
  );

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
      const assistantId = uid();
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
        const res = await sendChatMessage({ message: userText, history: historyForApi }, session?.access_token);
        let revealed = '';
        for await (const chunk of reveal(res.answer, controller.signal)) {
          revealed = chunk;
          patchMessage(convoId, assistantId, { content: chunk });
        }
        const stoppedEarly = controller.signal.aborted && revealed.length < res.answer.length;
        patchMessage(convoId, assistantId, {
          content: stoppedEarly ? revealed : res.answer,
          sources: res.sources,
          stopped: stoppedEarly,
        });
      } catch (e) {
        patchMessage(convoId, assistantId, {
          content: `Something went wrong while reaching Curio. Check your connection and that the backend is running. (${e instanceof Error ? e.message : 'unknown error'})`,
          isError: true,
          stopped: false,
        });
      } finally {
        streamsRef.current.delete(assistantId);
        abortRef.current = null;
        setIsGenerating(false);
      }
    },
    [patchMessage, reveal, session],
  );

  const send = useCallback(
    async (text: string, attachments?: Attachment[]) => {
      const trimmed = text.trim();
      if (!trimmed || isGenerating) return;

      let convoId = activeId;
      const now = Date.now();

      if (!convoId) {
        convoId = uid();
        const title = trimmed.length > 42 ? `${trimmed.slice(0, 42)}…` : trimmed;
        setConversations((prev) => [
          { id: convoId!, title, createdAt: now, updatedAt: now, pinned: false, archived: false },
          ...prev,
        ]);
        setActiveId(convoId);
      }

      const historyForApi = (messagesByConvo[convoId] ?? [])
        .filter((m) => !m.isError && (m.role === 'user' || m.content))
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessagesByConvo((prev) => ({
        ...prev,
        [convoId!]: [
          ...(prev[convoId!] ?? []),
          { id: uid(), role: 'user', content: trimmed, attachments, createdAt: Date.now() },
        ],
      }));
      setConversations((prev) =>
        prev.map((c) => (c.id === convoId ? { ...c, updatedAt: Date.now() } : c)),
      );

      await runAssistantTurn(convoId, historyForApi, trimmed);
    },
    [activeId, isGenerating, messagesByConvo, runAssistantTurn],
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

  const renameConversation = useCallback((id: string, title: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
  }, []);

  const togglePin = useCallback((id: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)));
  }, []);

  const toggleArchive = useCallback((id: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, archived: !c.archived } : c)));
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setMessagesByConvo((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (activeId === id) setActiveId(null);
    },
    [activeId],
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
    },
    [activeId],
  );

  const clearAll = useCallback(() => {
    if (isGenerating) stop();
    setConversations((prev) => prev.filter((c) => c.pinned));
    setMessagesByConvo((prev) => {
      const next: Record<string, Message[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (conversations.find((c) => c.id === k && c.pinned)) next[k] = v;
      }
      return next;
    });
    setActiveId(null);
  }, [conversations, isGenerating, stop]);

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
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
