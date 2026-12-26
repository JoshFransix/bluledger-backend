import { Decimal } from '@prisma/client/runtime/library';
import { balanceChanges, monthBounds } from './ledger';

const entry = (
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER',
  amount: number,
  fromAccountId: string | null,
  toAccountId: string | null,
) => ({ type, amount: new Decimal(amount), fromAccountId, toAccountId });

const plain = (changes: Map<string, Decimal>) =>
  Object.fromEntries([...changes].map(([id, change]) => [id, change.toNumber()]));

describe('balanceChanges', () => {
  it('adds income and takes away expenses', () => {
    expect(plain(balanceChanges(null, entry('INCOME', 50, null, 'a')))).toEqual({ a: 50 });
    expect(plain(balanceChanges(null, entry('EXPENSE', 50, 'a', null)))).toEqual({ a: -50 });
  });

  it('moves a transfer between two accounts', () => {
    expect(plain(balanceChanges(null, entry('TRANSFER', 50, 'a', 'b')))).toEqual({ a: -50, b: 50 });
  });

  it('gives the money back when an entry is deleted', () => {
    expect(plain(balanceChanges(entry('EXPENSE', 50, 'a', null), null))).toEqual({ a: 50 });
  });

  it('applies only the difference when an entry is edited', () => {
    expect(
      plain(balanceChanges(entry('EXPENSE', 50, 'a', null), entry('EXPENSE', 80, 'a', null))),
    ).toEqual({ a: -30 });
    expect(
      plain(balanceChanges(entry('EXPENSE', 50, 'a', null), entry('INCOME', 50, null, 'b'))),
    ).toEqual({ a: 50, b: 50 });
  });

  it('leaves out accounts that end up unchanged', () => {
    const same = entry('INCOME', 0.1, null, 'a');
    expect(balanceChanges(same, same).size).toBe(0);
  });
});

describe('monthBounds', () => {
  it('rolls over at the end of the year', () => {
    const { gte, lt } = monthBounds('2026-12');
    expect(gte.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(lt.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
