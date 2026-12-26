import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OrgId } from '../common/decorators/org-id.decorator';
import { OrgAccessGuard } from '../common/guards/org-access.guard';
import { ClientsService } from './clients.service';
import { CreateClientDto, UpdateClientDto } from './dto/client.dto';

@ApiTags('clients')
@Controller('clients')
@UseGuards(JwtAuthGuard, OrgAccessGuard)
@ApiBearerAuth()
@ApiSecurity('x-org-id')
export class ClientsController {
  constructor(private clientsService: ClientsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all clients for organization' })
  findAll(@OrgId() orgId: string) {
    return this.clientsService.findAll(orgId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a client' })
  create(@OrgId() orgId: string, @Body() dto: CreateClientDto) {
    return this.clientsService.create(orgId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a client' })
  update(@OrgId() orgId: string, @Param('id') id: string, @Body() dto: UpdateClientDto) {
    return this.clientsService.update(orgId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a client with no payments' })
  remove(@OrgId() orgId: string, @Param('id') id: string) {
    return this.clientsService.remove(orgId, id);
  }
}
