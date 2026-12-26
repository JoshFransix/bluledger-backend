import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ClientsController } from './clients.controller';
import { ClientsService } from './clients.service';

@Module({
  imports: [OrganizationsModule],
  controllers: [ClientsController],
  providers: [ClientsService],
})
export class ClientsModule {}
