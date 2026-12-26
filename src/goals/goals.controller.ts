import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  PipeTransform,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OrgId } from '../common/decorators/org-id.decorator';
import { OrgAccessGuard } from '../common/guards/org-access.guard';
import { SetGoalDto } from './dto/set-goal.dto';
import { GoalsService } from './goals.service';

class MonthPipe implements PipeTransform<string, string> {
  transform(value: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
      throw new BadRequestException('Month must look like 2026-01');
    }
    return value;
  }
}

@ApiTags('goals')
@Controller('goals')
@UseGuards(JwtAuthGuard, OrgAccessGuard)
@ApiBearerAuth()
@ApiSecurity('x-org-id')
export class GoalsController {
  constructor(private goalsService: GoalsService) {}

  @Get()
  @ApiOperation({ summary: 'Get monthly revenue targets and expense budgets, oldest first' })
  findAll(@OrgId() orgId: string) {
    return this.goalsService.findAll(orgId);
  }

  @Put(':month')
  @ApiOperation({ summary: 'Set the target and budget from a month onwards' })
  set(@OrgId() orgId: string, @Param('month', MonthPipe) month: string, @Body() dto: SetGoalDto) {
    return this.goalsService.set(orgId, month, dto);
  }

  @Delete(':month')
  @ApiOperation({ summary: 'Remove the goal that starts in a month' })
  remove(@OrgId() orgId: string, @Param('month', MonthPipe) month: string) {
    return this.goalsService.remove(orgId, month);
  }
}
