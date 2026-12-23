# Curio — Design System & UI/UX Specification

> The reference for every pixel in the app. Components read from tokens; nothing hard-codes style.
> Target: interaction quality of ChatGPT/DeepSeek mobile, with Curio's own identity.

---

## 1. Design philosophy

| Principle | In practice |
|---|---|
| Minimal & distraction-free | One accent color, no gradients/cards-for-decoration, whitespace does the structure |
| Conversational first | Chat is the root screen; everything else feeds it (tools prefill the composer) |
| Reading quality > chat aesthetics | AI answers render as **documents** (headings, lists, tables), not bubbles |
| Premium = restraint | Subtle borders (hairline), whisper shadows, 12–18px radii, Inter type scale |
| Honest states | Every interaction has defined loading / empty / error / stopped states — no fake UI |

## 2. Tokens (`mobile/theme/tokens.ts`)

**Color — light** (warm white base):

| Token | Value | Use |
|---|---|---|
| `background` | `#FBFBFC` | Screen background |
| `surface` | `#FFFFFF` | Bubbles-adjacent surfaces, sheets, cards |
| `fill` | `#F2F2F4` | Inputs, chips, icon wells |
| `textPrimary` | `#171717` | Body & headings |
| `textSecondary` | `#6E6E73` | Supporting text |
| `textTertiary` | `#9B9BA1` | Hints, timestamps |
| `border` | `#E9E9EC` | Hairline separators |
| `accent` | `#4F46E5` (default) | Primary actions, links, active states ONLY |
| `userBubble` | `#F0F0F3` | User message bubble |

**Color — dark** (deep charcoal, *not* inverted light):

| Token | Value |
|---|---|
| `background` | `#161618` |
| `surface` | `#1F1F22` |
| `fill` | `#2A2A2E` |
| `textPrimary` | `#F2F2F5` |
| `textSecondary` | `#A8A8B0` |
| `border` | `#2E2E34` |
| `accent` | accent lightened +18% for contrast |

**Accent palette** (user-selectable, Profile → Personalization): Indigo `#4F46E5` · Ocean `#2563EB` · Forest `#0E7A5F` · Rose `#C7375B` · Amber `#B45309`.

**Spacing** (4pt grid): `4 · 8 · 12 · 16 · 20 · 24 · 32`
**Radii**: `10 · 14 · 18 · 22 · pill` (composer floats at 22; bubbles 18 with 10 tail corner)
**Type** — Inter 400/500/600/700:

| Style | Size/Line | Weight |
|---|---|---|
| display | 28/34 | 700 |
| title | 22/28 | 600 |
| heading | 18/24 | 600 |
| body | 16/24 | 400 |
| bodyMedium | 16/24 | 500 |
| label | 14/20 | 500 |
| caption | 13/18 | 400 |
| micro | 11/16 | 600 (uppercase, +0.4 tracking) |

**Shadows**: exactly two — `subtle` (2dp/5%) and `floating` (6dp/8%). Used on composer, toasts, cards. Nowhere else.

## 3. Component inventory (`mobile/components/`)

| Component | Role |
|---|---|
| `ui.tsx` | IconButton · Chip · Avatar · Divider · SectionTitle · ScreenHeader · Row · Card |
| `Composer.tsx` | Floating input: [+] attachment sheet (image/document real; camera/voice staged) · expanding multiline · mic · **send ↔ stop morph** · attachment chips with remove |
| `MessageItem.tsx` | User bubble (right, compact) vs Assistant document flow + action toolbar (copy · like · dislike · read-aloud · regenerate · share) + stopped/error states |
| `Markdown.tsx` | Custom renderer: headings, **bold**/*italic*/~~strike~~, `code`, links, bullet/numbered lists, blockquotes, **fenced code blocks with COPY button**, tables, rules. Try/catch fallback — never crashes the answer. |
| `SourceCard.tsx` | Curio signature: Class · Subject · Chapter · Pages provenance card (populated by RAG in M3) |
| `ModelSelectorSheet.tsx` | Bottom sheet — response mode: Quick Answer / Deep Dive / Socratic |
| `Sidebar.tsx` | Drawer: search (live filter) · New chat · groups **Pinned / Today / Previous 7 days / Older / Archived** · long-press actions (rename, pin, share, archive, delete) · profile footer |
| `Toast.tsx` | Transient confirmations ("Copied to clipboard") |

## 4. Screens & states

| Screen | States implemented |
|---|---|
| **Chat** | First-time welcome (time-aware greeting + 4 prompt starters) · empty conversation · active conversation · AI generating (typing dots → progressive reveal) · **generation stopped** (partial kept + badge) · error + retry · keyboard-safe composer |
| **Explore** | Subject cards (History/Geography/PolSci) · 6 learning tools that **open a new chat with prompt prefilled** |
| **Library** | Filter chips (All/Files/Saved/Shared) · live search · compact file rows · long-press delete · empty state per filter |
| **Profile** | Account (not-signed-in state) · **working** theme Light/Dark/System + accent swatches + class level 8–12 + custom instructions + enter-to-send + haptics + chat-history toggle · danger-zone "delete all" with confirm · About |
| **Sidebar** | Full history grouping · search-no-results state · empty-history state |
| **Global** | Branded font-loading screen · toasts · safe-area-aware chrome |

## 5. Interaction & motion

- Drawer: smooth slide (React Navigation drawer) with 320px width + overlay scrim
- Bottom sheets (model selector, attachments): native slide + fade backdrop
- Send button **morphs into a stop square** while generating
- Haptics: light impact on send/attachment actions, selection on toolbar (all gated by the Haptics setting)
- Auto-scroll: follows generation **only when the user is near the bottom** — scrolling up is never hijacked
- Tab bar hides while the keyboard is up; keyboard `resize` mode keeps the composer above the keyboard

## 6. Curio identity within the familiar pattern

| ChatGPT/DeepSeek pattern | Curio's adaptation |
|---|---|
| Model picker (GPT-4o / R1 …) | **Mode picker** — Quick Answer / Deep Dive / Socratic (the choice that matters for a student) |
| Sources / citations | **Source cards** — Class · Subject · Chapter · Pages (our trust thesis; live with RAG) |
| Generic starter prompts | NCERT-shaped starters (chapters, follow-ups, quiz me) |
| Web/research tools | Subject-first toolset (Explain, Summarize, Compare, Quiz, Timeline, Everyday connections) |
| Settings → model defaults | **Class level 8–12** + custom learning instructions |

## 7. What is wired vs staged (honest status)

| Feature | Status |
|---|---|
| Full chat shell, streaming UX, stop, regenerate, error/retry | ✅ live (stream = progressive reveal; swaps to real SSE tokens when backend adds it) |
| Theme / accent / settings persistence | ✅ live (AsyncStorage) |
| Attachments: image & document pick → chips | ✅ live (sending to backend staged with file-upload milestone) |
| History: rename / pin / archive / delete / search | ✅ live (local state; syncs with accounts milestone) |
| Markdown: headings, lists, quotes, code+copy, tables | ✅ live |
| Math rendering (KaTeX) | 🔜 staged (renderer slot reserved) |
| Voice input, camera, read-aloud | 🔜 staged (visible affordances, honest "coming soon") |
| Accounts / sync / sharing | 🔜 staged |
| Source cards populated | 🔜 with M3 RAG (component shipped) |

## 8. File map

```
mobile/
  theme/tokens.ts            — all colors, spacing, radii, type, shadows, accents
  theme/ThemeProvider.tsx    — resolves theme (settings + system appearance)
  state/SettingsContext.tsx  — persisted preferences + study modes
  state/ChatContext.tsx      — conversations, streaming state machine, stop/regenerate
  navigation/RootNavigator.tsx — Drawer → Tabs (Chat · Explore · Library · Profile)
  components/ …              — see inventory above
  screens/                   — ChatScreen, ExploreScreen, LibraryScreen, ProfileScreen
```
