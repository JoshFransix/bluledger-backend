import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllowViewer } from '../common/decorators/allow-viewer.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { OrgId } from '../common/decorators/org-id.decorator';
import { OrgAccessGuard } from '../common/guards/org-access.guard';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard, OrgAccessGuard)
@ApiBearerAuth()
@ApiSecurity('x-org-id')
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get the latest notifications and how many are unread' })
  findAll(@OrgId() orgId: string, @CurrentUser('id') userId: string) {
    return this.notificationsService.findForUser(orgId, userId);
  }

  @Post('read')
  @HttpCode(200)
  @AllowViewer()
  @ApiOperation({ summary: 'Mark every notification as read' })
  markAllRead(@OrgId() orgId: string, @CurrentUser('id') userId: string) {
    return this.notificationsService.markRead(orgId, userId);
  }

  @Post(':id/read')
  @HttpCode(200)
  @AllowViewer()
  @ApiOperation({ summary: 'Mark one notification as read' })
  markRead(@OrgId() orgId: string, @CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.notificationsService.markRead(orgId, userId, id);
  }
}
