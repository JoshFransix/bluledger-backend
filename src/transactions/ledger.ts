import { Transaction } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

type Entry = Pick<Transaction, 'type' | 'amount' | 'fromAccountId' | 'toAccountId'>;

/** What each account gains or loses when one entry replaces another. */
export function balanceChanges(before: Entry | null, after: Entry | null): Map<string, Decimal> {
  const changes = new Map<string, Decimal>();
  const add = (accountId: string | null, amount: Decimal) => {
    if (!accountId) return;
    changes.set(accountId, (changes.get(accountId) ?? new Decimal(0)).plus(amount));
  };

  for (const [entry, sign] of [
    [before, -1],
    [after, 1],
  ] as const) {
    if (!entry) continue;
    const amount = new Decimal(entry.amount).times(sign);
    if (entry.type !== 'INCOME') add(entry.fromAccountId, amount.negated());
    if (entry.type !== 'EXPENSE') add(entry.toAccountId, amount);
  }

  for (const [accountId, change] of changes) {
    if (change.isZero()) changes.delete(accountId);
  }
  return changes;
}

export const monthOf = (date: Date) => date.toISOString().slice(0, 7);

/** The first moment of a YYYY-MM month and of the one after it, in UTC. */
export function monthBounds(month: string): { gte: Date; lt: Date } {
  const [year, number] = month.split('-').map(Number);
  return { gte: new Date(Date.UTC(year, number - 1)), lt: new Date(Date.UTC(year, number)) };
}
