import { Injectable } from '@nestjs/common';
import { MonthlyGoal, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SetGoalDto } from './dto/set-goal.dto';

@Injectable()
export class GoalsService {
  constructor(private prisma: PrismaService) {}

  async findAll(orgId: string) {
    const goals = await this.prisma.monthlyGoal.findMany({
      where: { organizationId: orgId },
      orderBy: { month: 'asc' },
    });
    return goals.map((goal) => this.format(goal));
  }

  /** The goal in force for a month: its own, or the latest one before it. */
  forMonth(orgId: string, month: string, db: Prisma.TransactionClient = this.prisma) {
    return db.monthlyGoal.findFirst({
      where: { organizationId: orgId, month: { lte: month } },
      orderBy: { month: 'desc' },
    });
  }

  async set(orgId: string, month: string, dto: SetGoalDto) {
    const amounts = {
      revenueTarget: dto.revenueTarget ?? null,
      expenseBudget: dto.expenseBudget ?? null,
    };
    const goal = await this.prisma.monthlyGoal.upsert({
      where: { organizationId_month: { organizationId: orgId, month } },
      create: { organizationId: orgId, month, ...amounts },
      update: amounts,
    });
    return this.format(goal);
  }

  async remove(orgId: string, month: string) {
    await this.prisma.monthlyGoal.deleteMany({ where: { organizationId: orgId, month } });
    return { message: 'Goal removed' };
  }

  private format({ month, revenueTarget, expenseBudget }: MonthlyGoal) {
    return {
      month,
      revenueTarget: revenueTarget?.toString() ?? null,
      expenseBudget: expenseBudget?.toString() ?? null,
    };
  }
}
