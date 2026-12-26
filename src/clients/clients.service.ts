import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClientDto, UpdateClientDto } from './dto/client.dto';

const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class ClientsService {
  constructor(private prisma: PrismaService) {}

  findAll(orgId: string) {
    return this.prisma.client.findMany({
      where: { organizationId: orgId },
      orderBy: { name: 'asc' },
    });
  }

  create(orgId: string, dto: CreateClientDto) {
    return this.uniqueName(dto.name, () =>
      this.prisma.client.create({ data: { ...dto, organizationId: orgId } }),
    );
  }

  async update(orgId: string, clientId: string, dto: UpdateClientDto) {
    await this.findOwn(orgId, clientId);
    return this.uniqueName(dto.name, () =>
      this.prisma.client.update({ where: { id: clientId }, data: dto }),
    );
  }

  async remove(orgId: string, clientId: string) {
    const client = await this.findOwn(orgId, clientId);
    const payments = await this.prisma.transaction.count({ where: { clientId } });
    if (payments > 0) {
      throw new BadRequestException(
        `${client.name} has ${payments} payment(s) on record. Deactivate the client instead.`,
      );
    }
    await this.prisma.client.delete({ where: { id: clientId } });
    return { message: 'Client deleted' };
  }

  private async findOwn(orgId: string, clientId: string) {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, organizationId: orgId },
    });
    if (!client) throw new NotFoundException('Client not found');
    return client;
  }

  private async uniqueName<T>(name: string | undefined, write: () => Promise<T>) {
    try {
      return await write();
    } catch (error) {
      if (isDuplicate(error)) {
        throw new ConflictException(`You already have a client called ${name}.`);
      }
      throw error;
    }
  }
}
