/**
 * Study progress, session recording, and Explore topics.
 *
 *  • recordSession: classify → save session → add to today's minutes and the
 *    topic's running total → publish the topic to Explore at 2+ hours.
 *  • getProgress:   dashboard numbers (today, streak with freeze days, heatmap, trend, subjects).
 *  • getExplore:    admin-picked + auto-published topics, and what is popular across users.
 *
 * Days are Indian calendar days (IST), like the question limits.
 */
import { getAdmin } from './supabaseAdmin.js';
import { STUDY_SUBJECTS, classifyStudyTopic } from './gemini.js';

export const DAILY_GOAL_MINUTES = 120;      // today's ring target
export const PUBLISH_AFTER_SECONDS = 2 * 60 * 60; // a topic goes to Explore at 2+ hours
export const MIN_SESSION_SECONDS = 60;      // shorter sessions are not recorded
export const MAX_SESSION_SECONDS = 4 * 60 * 60;
const FREEZE_MISSES_PER_WEEK = 2;           // rest days that do not break a streak
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 86_400_000;

function istDay(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
function requireAdmin() {
  const admin = getAdmin();
  if (!admin) throw new Error('Supabase is not configured on the backend');
  return admin;
}

/** Title Case for display, and collapse spaces so "non  cooperation" and "Non Cooperation" match. */
export function normalizeTopic(raw: string): string {
  const cleaned = raw.replace(/[^\p{L}\p{N}\s\-&']/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return cleaned
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export interface SessionInput {
  kind: 'chat' | 'voice';
  conversationId?: string;
  title: string;
  firstQuestion: string;
  durationSeconds: number;
}

export async function recordSession(userId: string, input: SessionInput) {
  const admin = requireAdmin();
  const seconds = Math.min(Math.max(0, Math.round(input.durationSeconds)), MAX_SESSION_SECONDS);
  if (seconds < MIN_SESSION_SECONDS) return { saved: false as const, reason: 'too_short' as const };

  const classified = await classifyStudyTopic(input.title, input.firstQuestion);
  const subject = classified?.subject ?? 'Other';
  const topic = normalizeTopic(classified?.topic || input.title || 'General study');
  const now = new Date();

  const { error: sErr } = await admin.from('study_sessions').insert({
    user_id: userId,
    kind: input.kind,
    conversation_id: input.conversationId ?? null,
    subject,
    topic,
    duration_seconds: seconds,
    started_at: new Date(now.getTime() - seconds * 1000).toISOString(),
  });
  if (sErr) throw sErr;

  // Today's total (pre-calculated, so the dashboard never re-sums sessions)
  const day = istDay(now);
  const { data: dayRow } = await admin
    .from('daily_study').select('seconds').eq('user_id', userId).eq('day', day).maybeSingle();
  const { error: dErr } = await admin.from('daily_study').upsert(
    { user_id: userId, day, seconds: (dayRow?.seconds ?? 0) + seconds },
    { onConflict: 'user_id,day' },
  );
  if (dErr) throw dErr;

  // Topic running total → publish at 2+ hours
  const { data: tRow } = await admin
    .from('topic_totals').select('seconds, published_at')
    .eq('user_id', userId).eq('subject', subject).eq('topic', topic).maybeSingle();
  const total = (tRow?.seconds ?? 0) + seconds;
  const alreadyPublished = !!tRow?.published_at;
  const shouldPublish = total >= PUBLISH_AFTER_SECONDS && !alreadyPublished;
  const { error: tErr } = await admin.from('topic_totals').upsert(
    {
      user_id: userId,
      subject,
      topic,
      seconds: total,
      published_at: shouldPublish ? now.toISOString() : (tRow?.published_at ?? null),
    },
    { onConflict: 'user_id,subject,topic' },
  );
  if (tErr) throw tErr;

  if (shouldPublish) {
    const { error: pErr } = await admin
      .from('explore_topics')
      .upsert({ subject, topic, source: 'auto' }, { onConflict: 'subject,topic', ignoreDuplicates: true });
    if (pErr) console.error('Publishing topic to Explore failed:', pErr.message);
  }

  return { saved: true as const, subject, topic, topicMinutes: Math.round(total / 60), published: shouldPublish };
}

/**
 * Streak with freeze days. Today counts only once studied (otherwise the streak
 * is still alive from yesterday). A missed day is a freeze (rest day) while there
 * are at most FREEZE_MISSES_PER_WEEK misses in the 7 days ending on it; the first
 * miss beyond that allowance ends the streak.
 */
export function computeStreak(today: string, minutesOn: (day: string) => number) {
  let streak = 0; // counts real study days only
  const confirmed: number[] = []; // missed days later bridged by study (real freezes)
  let pending: number[] = [];     // missed days not yet bridged; discarded if the streak ends
  for (let i = minutesOn(today) > 0 ? 0 : 1; i < 400; i++) {
    const day = addDays(today, -i);
    const dayTs = Date.parse(`${day}T00:00:00Z`);
    if (minutesOn(day) > 0) {
      streak++;
      confirmed.push(...pending);
      pending = [];
      continue;
    }
    const inWeek = [...confirmed, ...pending].filter((m) => m > dayTs - 6 * DAY_MS).length + 1;
    if (inWeek > FREEZE_MISSES_PER_WEEK) break; // too many misses in a week: streak ends
    pending.push(dayTs);
  }
  const weekAgoTs = Date.parse(`${addDays(today, -6)}T00:00:00Z`);
  return { streak, freezesUsedThisWeek: confirmed.filter((m) => m >= weekAgoTs).length };
}

export interface ProgressData {
  today: { minutes: number; goalMinutes: number };
  streak: { days: number; freezesUsedThisWeek: number };
  totalMinutes: number;
  weekMinutes: number;
  heatmap: { day: string; minutes: number }[];   // last 28 days, oldest first
  trend: { day: string; minutes: number }[];     // last 7 days, oldest first
  subjects: { subject: string; minutes: number }[];
  topics: { subject: string; topic: string; minutes: number; published: boolean }[];
}

export async function getProgress(userId: string): Promise<ProgressData> {
  const admin = requireAdmin();
  const today = istDay(new Date());
  const since = addDays(today, -400);

  const [{ data: days, error: dErr }, { data: topicRows, error: tErr }] = await Promise.all([
    admin.from('daily_study').select('day, seconds').eq('user_id', userId).gte('day', since),
    admin.from('topic_totals').select('subject, topic, seconds, published_at').eq('user_id', userId),
  ]);
  if (dErr) throw dErr;
  if (tErr) throw tErr;

  const minutesByDay = new Map<string, number>();
  for (const r of days ?? []) minutesByDay.set(r.day as string, Math.round((r.seconds as number) / 60));
  const minutesOn = (d: string) => minutesByDay.get(d) ?? 0;

  const { streak, freezesUsedThisWeek } = computeStreak(today, minutesOn);

  const heatmap = Array.from({ length: 28 }, (_, i) => {
    const day = addDays(today, -(27 - i));
    return { day, minutes: minutesOn(day) };
  });
  const trend = heatmap.slice(-7);
  const weekMinutes = trend.reduce((s, d) => s + d.minutes, 0);
  const totalMinutes = [...minutesByDay.values()].reduce((s, m) => s + m, 0);

  const subjectMap = new Map<string, number>();
  for (const t of topicRows ?? []) {
    subjectMap.set(t.subject as string, (subjectMap.get(t.subject as string) ?? 0) + Math.round((t.seconds as number) / 60));
  }
  const topics = (topicRows ?? [])
    .map((t) => ({
      subject: t.subject as string,
      topic: t.topic as string,
      minutes: Math.round((t.seconds as number) / 60),
      published: !!t.published_at,
    }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 10);

  return {
    today: { minutes: minutesOn(today), goalMinutes: DAILY_GOAL_MINUTES },
    streak: { days: streak, freezesUsedThisWeek },
    totalMinutes,
    weekMinutes,
    heatmap,
    trend,
    subjects: [...subjectMap.entries()].map(([subject, minutes]) => ({ subject, minutes })).sort((a, b) => b.minutes - a.minutes),
    topics,
  };
}

export interface ExploreTopic {
  subject: string;
  topic: string;
  source: 'auto' | 'admin';
  note: string | null;
  learners?: number;
  minutes?: number;
}

export async function getExplore(): Promise<{ curated: ExploreTopic[]; popular: ExploreTopic[] }> {
  const admin = requireAdmin();

  const { data: pinned, error: pErr } = await admin
    .from('explore_topics')
    .select('subject, topic, source, note')
    .order('published_at', { ascending: false })
    .limit(30);
  if (pErr) throw pErr;
  const curated: ExploreTopic[] = (pinned ?? []).map((r) => ({
    subject: r.subject as string,
    topic: r.topic as string,
    source: r.source as 'auto' | 'admin',
    note: (r.note as string | null) ?? null,
  }));

  // Popular now: topics studied by 2+ different learners in the last 30 days (privacy floor)
  const { data: recent, error: rErr } = await admin
    .from('study_sessions')
    .select('subject, topic, user_id, duration_seconds')
    .gte('started_at', new Date(Date.now() - 30 * DAY_MS).toISOString())
    .limit(10000);
  if (rErr) throw rErr;

  const agg = new Map<string, { subject: string; topic: string; users: Set<string>; seconds: number }>();
  for (const r of recent ?? []) {
    const key = `${r.subject}|${r.topic}`;
    const entry = agg.get(key) ?? { subject: r.subject as string, topic: r.topic as string, users: new Set<string>(), seconds: 0 };
    entry.users.add(r.user_id as string);
    entry.seconds += r.duration_seconds as number;
    agg.set(key, entry);
  }
  const popular: ExploreTopic[] = [...agg.values()]
    .filter((e) => e.users.size >= 2)
    .sort((a, b) => b.users.size - a.users.size || b.seconds - a.seconds)
    .slice(0, 10)
    .map((e) => ({
      subject: e.subject,
      topic: e.topic,
      source: 'auto' as const,
      note: null,
      learners: e.users.size,
      minutes: Math.round(e.seconds / 60),
    }));

  return { curated, popular };
}

export { STUDY_SUBJECTS };
