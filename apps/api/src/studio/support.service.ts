import { Injectable } from '@nestjs/common';
import { SupportRequestCategory } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';
import { CreateSupportRequestDto } from './dto/studio.dto';

/**
 * 학원 → 운영팀 요청(데이터 수정·문의). 학원 선생님 누구나 보내고, 같은 학원 요청을 함께 본다.
 * 운영자는 /admin/requests에서 답한다.
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
  ) {}

  async create(userId: string, academyId: string, dto: CreateSupportRequestDto) {
    await this.access.assert(userId, academyId, 'TEACHER');
    return this.prisma.supportRequest.create({
      data: { academyId, userId, category: dto.category as SupportRequestCategory, content: dto.content.trim() },
      select: { id: true, category: true, content: true, status: true, createdAt: true },
    });
  }

  async list(userId: string, academyId: string) {
    await this.access.assert(userId, academyId, 'TEACHER');
    return this.prisma.supportRequest.findMany({
      where: { academyId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      // 내부 메모(adminNote)는 강사에게 보내지 않는다
      select: { id: true, category: true, content: true, status: true, reply: true, repliedAt: true, doneAt: true, createdAt: true, user: { select: { name: true } } },
    });
  }
}
