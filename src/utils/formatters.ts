import type { BillingCycle, Subscription, Task, TaskCompletion } from '../types/models';
import { getIsoWeekday, getLocalDateString } from './id';

const DAY_LABELS: Record<number, string> = {
  1: 'Isn',
  2: 'Sel',
  3: 'Rab',
  4: 'Kha',
  5: 'Jum',
  6: 'Sab',
  7: 'Aha',
};

export function formatDaysOfWeek(days: number[]): string {
  if (!days.length) return 'Setiap hari';
  return days
    .slice()
    .sort((a, b) => a - b)
    .map((d) => DAY_LABELS[d] ?? String(d))
    .join(', ');
}

export function formatMonthlyDays(days: number[]): string {
  if (!days.length) return 'Bulanan';
  const sorted = days.slice().sort((a, b) => a - b);
  return `Setiap ${sorted.map((d) => `${d}hb`).join(', ')}`;
}

export function isTaskScheduledForDate(task: Task, date: Date = new Date()): boolean {
  if (!task.isActive) return false;
  if (task.recurrenceType === 'daily' || task.recurrenceType === 'once') {
    return true;
  }
  if (task.recurrenceType === 'monthly') {
    if (task.daysOfWeek.length === 0) return true;
    const dayOfMonth = date.getDate();
    const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    return task.daysOfWeek.some((d) =>
      d > daysInMonth ? dayOfMonth === daysInMonth : d === dayOfMonth
    );
  }
  if (task.daysOfWeek.length === 0) return true;
  const weekday = getIsoWeekday(date);
  return task.daysOfWeek.includes(weekday);
}

export function normalizeMonthlyAmount(amount: number, cycle: BillingCycle): number {
  switch (cycle) {
    case 'weekly':
      return (amount * 52) / 12;
    case 'monthly':
      return amount;
    case 'quarterly':
      return amount / 3;
    case 'yearly':
      return amount / 12;
  }
}

export function addDaysToIso(isoDate: string, deltaDays: number): string {
  const parts = isoDate.trim().split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Computes consecutive-day streak for a daily task.
 * Keeps yesterday's streak alive until end of today so the user is motivated not to break it.
 */
export function calculateDailyStreak(
  taskId: string,
  completions: TaskCompletion[],
  todayIso: string = getLocalDateString()
): number {
  const completedDates = new Set<string>();
  for (const c of completions) {
    if (c.taskId === taskId && c.status === 'completed' && !c.deletedAt) {
      completedDates.add(c.scheduledDate);
    }
  }
  if (completedDates.size === 0) return 0;

  let cursor = completedDates.has(todayIso)
    ? todayIso
    : addDaysToIso(todayIso, -1);

  if (!completedDates.has(cursor)) return 0;

  let streak = 0;
  while (completedDates.has(cursor) && streak < 3650) {
    streak += 1;
    cursor = addDaysToIso(cursor, -1);
  }
  return streak;
}

export function isSubscriptionExpired(
  sub: Subscription,
  todayIso: string = getLocalDateString()
): boolean {
  return Boolean(sub.endDate && todayIso > sub.endDate);
}

export function isSubscriptionActiveOnDate(
  sub: Subscription,
  refDateIso: string = getLocalDateString()
): boolean {
  if (sub.status !== 'active') return false;
  if (sub.startDate && refDateIso < sub.startDate) return false;
  if (sub.endDate && refDateIso > sub.endDate) return false;
  return true;
}

export function isSubscriptionActiveInRange(
  sub: Subscription,
  startDateIso: string,
  endDateIso: string
): boolean {
  if (sub.status !== 'active') return false;
  if (sub.startDate && sub.startDate > endDateIso) return false;
  if (sub.endDate && sub.endDate < startDateIso) return false;
  return true;
}

export function getActiveSubscriptionsForRange(
  subs: Subscription[],
  startDateIso: string,
  endDateIso: string
): Subscription[] {
  const latestBySeries = new Map<string, Subscription>();
  for (const sub of subs) {
    if (sub.startDate && sub.startDate > endDateIso) continue;
    if (sub.endDate && sub.endDate < startDateIso) continue;

    const key = sub.seriesId || sub.id;
    const prev = latestBySeries.get(key);
    if (!prev) {
      latestBySeries.set(key, sub);
    } else {
      const prevStart = prev.startDate ?? '0000-00-00';
      const curStart = sub.startDate ?? '0000-00-00';
      if (
        curStart > prevStart ||
        (curStart === prevStart && sub.updatedAt >= prev.updatedAt)
      ) {
        latestBySeries.set(key, sub);
      }
    }
  }

  return Array.from(latestBySeries.values()).filter((s) => s.status === 'active');
}

export function isSubscriptionActiveInMonth(
  sub: Subscription,
  yearMonthPrefix: string
): boolean {
  if (sub.status !== 'active') return false;
  const monthStart = `${yearMonthPrefix}-01`;
  const monthEnd = `${yearMonthPrefix}-31`;
  if (sub.startDate && sub.startDate > monthEnd) return false;
  if (sub.endDate && sub.endDate < monthStart) return false;
  return true;
}

/**
 * Returns active commitments for a given YYYY-MM month, deduplicating forward-split versions
 * sharing the same seriesId so mid-month updates never double-count.
 */
export function getActiveSubscriptionsForMonth(
  subs: Subscription[],
  yearMonthPrefix: string
): Subscription[] {
  const monthStart = `${yearMonthPrefix}-01`;
  const monthEnd = `${yearMonthPrefix}-31`;

  const latestBySeries = new Map<string, Subscription>();
  for (const sub of subs) {
    if (sub.startDate && sub.startDate > monthEnd) continue;
    if (sub.endDate && sub.endDate < monthStart) continue;

    const key = sub.seriesId || sub.id;
    const prev = latestBySeries.get(key);
    if (!prev) {
      latestBySeries.set(key, sub);
    } else {
      const prevStart = prev.startDate ?? '0000-00-00';
      const curStart = sub.startDate ?? '0000-00-00';
      if (
        curStart > prevStart ||
        (curStart === prevStart && sub.updatedAt >= prev.updatedAt)
      ) {
        latestBySeries.set(key, sub);
      }
    }
  }

  return Array.from(latestBySeries.values()).filter((s) => s.status === 'active');
}

function addMonthsClamped(year: number, monthIndex: number, day: number, addMonths: number): string {
  const totalMonths = year * 12 + monthIndex + addMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = totalMonths % 12;
  const maxDay = new Date(nextYear, nextMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, maxDay);
  return `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function getNextBillingDateForSub(
  sub: Subscription,
  todayIso: string = getLocalDateString()
): string | null {
  if (sub.status !== 'active') return null;
  if (sub.endDate && todayIso > sub.endDate) return null;
  if (!sub.startDate) return null;

  const parts = sub.startDate.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const [startY, startM, startD] = parts;

  let candidate = sub.startDate;
  if (candidate < todayIso) {
    if (sub.billingCycle === 'weekly') {
      const startObj = new Date(startY, startM - 1, startD);
      const [ty, tm, td] = todayIso.split('-').map(Number);
      const todayObj = new Date(ty, tm - 1, td);
      const diffDays = Math.floor((todayObj.getTime() - startObj.getTime()) / (1000 * 60 * 60 * 24));
      const weeksToAdd = Math.ceil(Math.max(0, diffDays) / 7);
      const nextObj = new Date(startY, startM - 1, startD + weeksToAdd * 7);
      candidate = `${nextObj.getFullYear()}-${String(nextObj.getMonth() + 1).padStart(2, '0')}-${String(
        nextObj.getDate()
      ).padStart(2, '0')}`;
    } else {
      const stepMonths =
        sub.billingCycle === 'monthly'
          ? 1
          : sub.billingCycle === 'quarterly'
          ? 3
          : 12;
      let steps = 0;
      while (candidate < todayIso && steps < 600) {
        steps += 1;
        candidate = addMonthsClamped(startY, startM - 1, startD, steps * stepMonths);
      }
    }
  }

  if (sub.endDate && candidate > sub.endDate) return null;
  return candidate;
}

export function calculateSubscriptionTotals(
  subs: Subscription[],
  refDateIso: string = getLocalDateString(),
  exactDateFilter: boolean = false
): {
  monthlyTotal: number;
  yearlyTotal: number;
} {
  const activeSubs = exactDateFilter
    ? subs.filter((s) => isSubscriptionActiveOnDate(s, refDateIso))
    : getActiveSubscriptionsForMonth(subs, refDateIso.slice(0, 7));

  const monthlyTotal = activeSubs.reduce(
    (sum, s) => sum + normalizeMonthlyAmount(s.amount, s.billingCycle),
    0
  );
  return {
    monthlyTotal,
    yearlyTotal: monthlyTotal * 12,
  };
}

export function calculateSubscriptionTotalsForRange(
  subs: Subscription[],
  startDateIso: string,
  endDateIso: string
): {
  monthlyTotal: number;
  yearlyTotal: number;
} {
  const activeSubs = getActiveSubscriptionsForRange(subs, startDateIso, endDateIso);
  const monthlyTotal = activeSubs.reduce(
    (sum, s) => sum + normalizeMonthlyAmount(s.amount, s.billingCycle),
    0
  );
  return {
    monthlyTotal,
    yearlyTotal: monthlyTotal * 12,
  };
}

/**
 * Converts stored ISO date (YYYY-MM-DD) or legacy DD-MM-YYYY to system-wide DD/MM/YYYY.
 */
export function formatDisplayDate(dateStr: string): string {
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  return trimmed;
}

/**
 * Formats an ISO timestamp into DD/MM/YYYY HH:mm.
 */
export function formatDisplayDateTime(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const y = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${d}/${m}/${y} ${hh}:${mm}`;
}

/**
 * Converts user-entered DD-MM-YYYY (or YYYY-MM-DD) to ISO YYYY-MM-DD for SQLite/PostgreSQL storage.
 */
export function parseDisplayDateToIso(input: string): string | null {
  const trimmed = input.trim();
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return trimmed;
  }
  return null;
}

export function daysUntilDate(dateStr: string): number {
  const iso = parseDisplayDateToIso(dateStr) ?? dateStr;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 999;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function formatCurrency(amount: number, currency: string = 'MYR'): string {
  const prefix = currency === 'MYR' ? 'RM' : currency;
  return `${prefix} ${amount.toFixed(2)}`;
}


/**
 * Returns the canonical billing period key for tracking whether a subscription
 * has been paid in its current billing cycle:
 * - If the subscription has a start/billing date (e.g. 25hb), anchors directly
 *   to the active due date (e.g. "2026-12-25"), so it resets right after 25hb
 *   for the next 25hb cycle (monthly, yearly, quarterly, weekly).
 * - If no start date is set ("Sentiasa ada"), falls back to calendar period.
 */
export function getSubscriptionCycleKey(
  sub: Subscription,
  referenceIso: string = getLocalDateString()
): string {
  const nextDueIso = getNextBillingDateForSub(sub, referenceIso);
  if (nextDueIso) {
    return nextDueIso;
  }

  const [yStr, mStr, dStr] = referenceIso.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;
  const d = Number(dStr) || 1;

  if (sub.billingCycle === 'yearly') {
    return `${y}`;
  }
  if (sub.billingCycle === 'quarterly') {
    const q = Math.floor((m - 1) / 3) + 1;
    return `${y}-Q${q}`;
  }
  if (sub.billingCycle === 'weekly') {
    const date = new Date(y, m - 1, d);
    const startOfYear = new Date(y, 0, 1);
    const diffDays = Math.floor((date.getTime() - startOfYear.getTime()) / 86_400_000);
    const week = Math.floor((diffDays + startOfYear.getDay()) / 7) + 1;
    return `${y}-W${String(week).padStart(2, '0')}`;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}
