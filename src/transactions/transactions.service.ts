import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Transaction } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { GoalsService } from '../goals/goals.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { balanceChanges, monthBounds, monthOf } from './ledger';

type Db = Prisma.TransactionClient;
type Entry = Pick<Transaction, 'type' | 'fromAccountId' | 'toAccountId' | 'clientId'> & {
  amount: Decimal | number;
};

const LOW_BALANCE = 1000;

const RELATIONS = {
  fromAccount: { select: { id: true, name: true } },
  toAccount: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
};

const money = (amount: Decimal, currency: string) =>
  `${currency} ${amount.toNumber().toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

@Injectable()
export class TransactionsService {
  constructor(
    private prisma: PrismaService,
    private goals: GoalsService,
    private notifications: NotificationsService,
  ) {}

  async create(orgId: string, userId: string, dto: CreateTransactionDto) {
    return this.prisma.$transaction(async (db) => {
      const entry = {
        type: dto.type,
        amount: new Decimal(dto.amount),
        fromAccountId: dto.fromAccountId ?? null,
        toAccountId: dto.toAccountId ?? null,
        clientId: dto.clientId ?? null,
      };
      this.validateEntry(entry);
      await this.validateReferences(db, orgId, entry);

      const transaction = await db.transaction.create({
        data: {
          ...entry,
          organizationId: orgId,
          currency: dto.currency || 'USD',
          description: dto.description,
          date: dto.date ? new Date(dto.date) : new Date(),
          category: dto.category,
          tags: dto.tags || [],
        },
        include: RELATIONS,
      });

      await this.settle(db, orgId, null, transaction);
      await this.notifications.create(db, {
        organizationId: orgId,
        actorId: userId,
        kind: 'ENTRY',
        title: {
          INCOME: 'Income received',
          EXPENSE: 'Expense recorded',
          TRANSFER: 'Transfer made',
        }[transaction.type],
        message: `${transaction.description || transaction.category || 'No description'}, ${money(
          transaction.amount,
          transaction.currency,
        )}`,
      });

      return this.formatTransaction(transaction);
    });
  }

  async findAll(
    orgId: string,
    filters: {
      accountId?: string;
      type?: 'INCOME' | 'EXPENSE' | 'TRANSFER';
      startDate?: string;
      endDate?: string;
      category?: string;
    } = {},
  ) {
    const { accountId, type, startDate, endDate, category } = filters;
    const where: Prisma.TransactionWhereInput = { organizationId: orgId };

    if (accountId) {
      where.OR = [{ fromAccountId: accountId }, { toAccountId: accountId }];
    }
    if (type) {
      where.type = type;
    }
    if (startDate || endDate) {
      where.date = {
        ...(startDate && { gte: new Date(startDate) }),
        ...(endDate && { lte: new Date(endDate) }),
      };
    }
    if (category) {
      where.category = { contains: category, mode: 'insensitive' };
    }

    const transactions = await this.prisma.transaction.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      include: RELATIONS,
    });

    return transactions.map((transaction) => this.formatTransaction(transaction));
  }

  async findOne(orgId: string, transactionId: string) {
    return this.formatTransaction(await this.findOwn(this.prisma, orgId, transactionId));
  }

  async update(orgId: string, transactionId: string, dto: UpdateTransactionDto) {
    return this.prisma.$transaction(async (db) => {
      const existing = await this.findOwn(db, orgId, transactionId);
      const type = dto.type ?? existing.type;
      const pick = <T>(next: T | undefined, current: T) => (next === undefined ? current : next);

      // Changing the type drops the account and client the new type has no use for.
      const entry = {
        type,
        amount: dto.amount === undefined ? existing.amount : new Decimal(dto.amount),
        fromAccountId: type === 'INCOME' ? null : pick(dto.fromAccountId, existing.fromAccountId),
        toAccountId: type === 'EXPENSE' ? null : pick(dto.toAccountId, existing.toAccountId),
        clientId: type === 'INCOME' ? pick(dto.clientId, existing.clientId) : null,
      };
      this.validateEntry(entry);
      await this.validateReferences(db, orgId, entry, existing);

      const transaction = await db.transaction.update({
        where: { id: transactionId },
        data: {
          ...entry,
          currency: dto.currency,
          description: dto.description,
          category: dto.category,
          tags: dto.tags,
          date: dto.date ? new Date(dto.date) : undefined,
        },
        include: RELATIONS,
      });

      await this.settle(db, orgId, existing, transaction);
      return this.formatTransaction(transaction);
    });
  }

  async remove(orgId: string, transactionId: string) {
    return this.prisma.$transaction(async (db) => {
      const existing = await this.findOwn(db, orgId, transactionId);
      await db.transaction.delete({ where: { id: transactionId } });
      await this.settle(db, orgId, existing, null);
      return { message: 'Transaction deleted successfully' };
    });
  }

  /** Moves the balances and raises any alert this change sets off. */
  private async settle(
    db: Db,
    orgId: string,
    before: Transaction | null,
    after: Transaction | null,
  ) {
    for (const [accountId, change] of balanceChanges(before, after)) {
      const account = await db.account.update({
        where: { id: accountId },
        data: { balance: { increment: change } },
      });
      const previous = account.balance.minus(change);
      const crossed = previous.gte(LOW_BALANCE) && account.balance.lt(LOW_BALANCE);
      if (account.type === 'ASSET' && crossed) {
        await this.notifications.create(db, {
          organizationId: orgId,
          kind: 'LOW_BALANCE',
          title: 'Low balance',
          message: `${account.name} is down to ${money(account.balance, account.currency)}`,
        });
      }
    }

    if (after?.type === 'EXPENSE') await this.checkBudget(db, orgId, before, after);
  }

  private async checkBudget(db: Db, orgId: string, before: Transaction | null, after: Transaction) {
    const month = monthOf(after.date);
    if (month !== monthOf(new Date())) return;

    const budget = (await this.goals.forMonth(orgId, month, db))?.expenseBudget;
    if (!budget) return;

    const { _sum } = await db.transaction.aggregate({
      where: { organizationId: orgId, type: 'EXPENSE', date: monthBounds(month) },
      _sum: { amount: true },
    });
    const spent = _sum.amount ?? new Decimal(0);
    const alreadyCounted =
      before?.type === 'EXPENSE' && monthOf(before.date) === month ? before.amount : 0;
    const spentBefore = spent.minus(after.amount).plus(alreadyCounted);

    if (spentBefore.lte(budget) && spent.gt(budget)) {
      await this.notifications.create(db, {
        organizationId: orgId,
        kind: 'OVER_BUDGET',
        title: 'Over budget',
        message: `This month's expenses are ${money(spent, after.currency)}, over the ${money(
          budget,
          after.currency,
        )} budget`,
      });
    }
  }

  private async findOwn(db: Db, orgId: string, transactionId: string) {
    const transaction = await db.transaction.findFirst({
      where: { id: transactionId, organizationId: orgId },
      include: RELATIONS,
    });
    if (!transaction) {
      throw new NotFoundException(
        `Transaction with ID '${transactionId}' not found in your organization.`,
      );
    }
    return transaction;
  }

  /** References that did not change are left alone, so old entries on inactive accounts stay editable. */
  private async validateReferences(db: Db, orgId: string, entry: Entry, existing?: Entry) {
    for (const key of ['fromAccountId', 'toAccountId'] as const) {
      const id = entry[key];
      if (!id || id === existing?.[key]) continue;
      const account = await db.account.findFirst({ where: { id, organizationId: orgId } });
      if (!account) {
        throw new BadRequestException(`Account with ID '${id}' not found in your organization.`);
      }
      if (!account.isActive) {
        throw new BadRequestException(
          `Account '${account.name}' is inactive. Please activate the account before creating transactions.`,
        );
      }
    }

    if (entry.clientId && entry.clientId !== existing?.clientId) {
      const client = await db.client.findFirst({
        where: { id: entry.clientId, organizationId: orgId },
      });
      if (!client) {
        throw new BadRequestException(
          `Client with ID '${entry.clientId}' not found in your organization.`,
        );
      }
    }
  }

  private validateEntry({ type, amount, fromAccountId, toAccountId, clientId }: Entry) {
    if (new Decimal(amount).lte(0)) {
      throw new BadRequestException('Transaction amount must be greater than zero');
    }
    if (clientId && type !== 'INCOME') {
      throw new BadRequestException('Only income can be linked to a client.');
    }

    switch (type) {
      case 'INCOME':
        if (!toAccountId) {
          throw new BadRequestException('Income needs the account that receives it (toAccountId).');
        }
        if (fromAccountId) {
          throw new BadRequestException(
            'Income has no source account. Use a TRANSFER to move funds between accounts.',
          );
        }
        break;
      case 'EXPENSE':
        if (!fromAccountId) {
          throw new BadRequestException(
            'Expenses need the account they are paid from (fromAccountId).',
          );
        }
        if (toAccountId) {
          throw new BadRequestException(
            'Expenses have no destination account. Use a TRANSFER to move funds between accounts.',
          );
        }
        break;
      case 'TRANSFER':
        if (!fromAccountId || !toAccountId) {
          throw new BadRequestException(
            'Transfers need both a source (fromAccountId) and a destination (toAccountId).',
          );
        }
        if (fromAccountId === toAccountId) {
          throw new BadRequestException('Source and destination accounts must be different.');
        }
        break;
    }
  }

  private formatTransaction<T extends { amount: Decimal }>(transaction: T) {
    return { ...transaction, amount: transaction.amount.toString() };
  }
}
