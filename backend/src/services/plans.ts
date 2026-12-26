/**
 * Plans and daily usage limits — the ONLY place limits are decided.
 *
 * The app shows whatever this file says (via GET /api/plans), and the chat
 * route enforces it. Change the numbers here; nothing else needs to move.
 *
 * "Day" means the Indian calendar day (midnight IST), since Curio's students
 * are in India.
 */
import { getAdmin, serviceKeyRole } from './supabaseAdmin.js';

export type PlanKey = 'free' | 'go' | 'pro';

/** A plan-store failure with a message the student or operator can act on. */
export class PlanStoreError extends Error {
  kind: 'setup' | 'unavailable';
  constructor(kind: 'setup' | 'unavailable', message: string) {
    super(message);
    this.kind = kind;
  }
}

const SETUP_MESSAGE =
  'Database setup is incomplete. In Supabase → SQL Editor, run database/003_plans_and_usage.sql, then try again.';
const UNAVAILABLE_MESSAGE = 'Could not check your plan. Try again in a moment.';

/** Postgres error 42P01 = "relation does not exist" → the SQL file was never run. */
function toPlanStoreError(err: { code?: string; message?: string }): PlanStoreError {
  console.error('Plan store error:', err.code ?? '', err.message ?? err);
  if (err.code === '42P01') return new PlanStoreError('setup', SETUP_MESSAGE);
  if (err.code === '42501') {
    return new PlanStoreError(
      'setup',
      serviceKeyRole() === 'anon' || serviceKeyRole() === 'publishable'
        ? 'Wrong key in backend/.env: SUPABASE_SERVICE_ROLE_KEY holds the public (anon) key. Replace it with the service_role secret key from Supabase → Project Settings → API, then restart the backend.'
        : 'Permission denied on the plan tables. Run database/003_plans_and_usage.sql in Supabase (it grants the backend access), then try again.',
    );
  }
  // Show the real reason on the phone so it can be fixed in one step.
  const detail = [err.code, err.message].filter(Boolean).join(': ');
  return new PlanStoreError('unavailable', detail ? `${UNAVAILABLE_MESSAGE} Reason: ${detail}` : UNAVAILABLE_MESSAGE);
}

export interface PlanInfo {
  key: PlanKey;
  name: string;
  dailyQuestions: number;
  highlight: boolean;
  features: string[];
}

export const PLANS: Record<PlanKey, PlanInfo> = {
  free: {
    key: 'free',
    name: 'Free',
    dailyQuestions: 3,
    highlight: false,
    features: ['3 questions a day', 'Chats saved on this phone and in your account'],
  },
  go: {
    key: 'go',
    name: 'Go',
    dailyQuestions: 60,
    highlight: true,
    features: ['60 questions a day', 'Everything in Free', 'Best value for regular study'],
  },
  pro: {
    key: 'pro',
    name: 'Pro',
    dailyQuestions: 200,
    highlight: false,
    features: ['200 questions a day', 'Everything in Go', 'For exam preparation marathons'],
  },
};

export interface PlanState {
  plan: PlanKey;
  name: string;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string; // ISO time of the next IST midnight
}

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/** Start of the current IST day, as a UTC Date. */
export function startOfIstDay(now = new Date()): Date {
  const shifted = now.getTime() + IST_OFFSET_MS;
  const dayStartShifted = Math.floor(shifted / 86_400_000) * 86_400_000;
  return new Date(dayStartShifted - IST_OFFSET_MS);
}

export function nextIstMidnight(now = new Date()): Date {
  return new Date(startOfIstDay(now).getTime() + 86_400_000);
}

/** Current plan + today's usage for a user. Missing rows mean Free. */
export async function getPlanState(userId: string): Promise<PlanState> {
  const admin = getAdmin();
  if (!admin) throw new Error('Supabase is not configured on the backend');

  const { data: row, error: planErr } = await admin
    .from('user_plans')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle();
  if (planErr) throw toPlanStoreError(planErr);

  const plan: PlanKey = row?.plan === 'go' || row?.plan === 'pro' ? row.plan : 'free';

  const { count, error: usageErr } = await admin
    .from('usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', startOfIstDay().toISOString());
  if (usageErr) throw toPlanStoreError(usageErr);

  const used = count ?? 0;
  const limit = PLANS[plan].dailyQuestions;
  return {
    plan,
    name: PLANS[plan].name,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsAt: nextIstMidnight().toISOString(),
  };
}

/** Records one answered question. Called only after a successful answer. */
export async function recordUsage(userId: string): Promise<void> {
  const admin = getAdmin();
  if (!admin) return;
  const { error } = await admin.from('usage_events').insert({ user_id: userId, kind: 'chat' });
  if (error) console.error('Recording usage failed (answer was still delivered):', error.message);
}
