/** Date helpers for chat-history grouping (Today / Previous 7 days / Older). */

export function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diffMs = now - timestamp;
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;

  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

  if (sameDay(date, today)) return `Today ${time}`;
  if (sameDay(date, yesterday)) return 'Yesterday';

  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export type HistoryGroup = 'today' | 'week' | 'older';

export function historyGroup(timestamp: number): HistoryGroup {
  const diffMs = Date.now() - timestamp;
  const diffDays = diffMs / 86_400_000;
  if (diffDays < 1) return 'today';
  if (diffDays <= 7) return 'week';
  return 'older';
}

export function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning.';
  if (hour < 17) return 'Good afternoon.';
  return 'Good evening.';
}
