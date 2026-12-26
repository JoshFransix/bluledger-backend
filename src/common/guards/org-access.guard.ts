import { Reflector } from '@nestjs/core';
import { ALLOW_VIEWER } from '../decorators/allow-viewer.decorator';
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { OrganizationsService } from '../../organizations/organizations.service';

@Injectable()
export class OrgAccessGuard implements CanActivate {
  constructor(
    private organizationsService: OrganizationsService,
    private reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const orgId = request.headers['x-org-id'];

    if (!orgId) {
      throw new BadRequestException('x-org-id header is required');
    }

    if (!user || !user.id) {
      throw new ForbiddenException('User not authenticated');
    }

    // Verify user has access to this organization
    const role = await this.organizationsService.getUserRole(orgId, user.id);

    if (!role) {
      throw new ForbiddenException('You do not have access to this organization');
    }

    const viewerAllowed =
      request.method === 'GET' || this.reflector.get<boolean>(ALLOW_VIEWER, context.getHandler());

    if (role === 'viewer' && !viewerAllowed) {
      throw new ForbiddenException('Viewers cannot make changes');
    }

    // Attach orgId to request for easy access in controllers
    request.organizationId = orgId;

    return true;
  }
}
