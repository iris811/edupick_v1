import { Injectable } from '@nestjs/common';
import { SupportRequestCategory } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { ConfigService } from '@nestjs/config';
import { AcademyAccessService } from './academy-access.service';
import { CreateSupportRequestDto } from './dto/studio.dto';

const CATEGORY_LABEL: Record<string, string> = {
  DATA_FIX: '데이터 수정',
  BILLING: '수납·청구',
  MESSAGING: '알림·문자',
  SHUTTLE: '차량',
  ACCOUNT: '계정·선생님',
  PLAN: '요금제',
  OTHER: '기타 문의',
};

/**
 * 학원 → 운영팀 요청(데이터 수정·문의). 학원 선생님 누구나 보내고, 같은 학원 요청을 함께 본다.
 * 운영자는 /admin/requests에서 답한다.
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  async create(userId: string, academyId: string, dto: CreateSupportRequestDto) {
    await this.access.assert(userId, academyId, 'TEACHER');
    const request = await this.prisma.supportRequest.create({
      data: { academyId, userId, category: dto.category as SupportRequestCategory, content: dto.content.trim() },
      select: { id: true, category: true, content: true, status: true, createdAt: true, academy: { select: { name: true } }, user: { select: { name: true } } },
    });
    // 운영자에게 메일(실패해도 요청은 저장된다). 학부모 번호 등은 넣지 않고, 내용은 학원이 쓴 그대로
    const base = (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
    void this.mail.notifyAdmins(
      `[에듀픽 요청] ${request.academy.name} · ${CATEGORY_LABEL[request.category] ?? request.category}`,
      [
        `${request.academy.name}에서 운영팀 요청이 왔어요.`,
        '',
        `- 종류: ${CATEGORY_LABEL[request.category] ?? request.category}`,
        `- 보낸 사람: ${request.user.name ?? '-'}`,
        '',
        request.content,
        '',
        `처리하기: ${base}/admin/requests?id=${request.id}`,
      ].join('\n'),
    );
    const { academy: _academy, user: _user, ...rest } = request;
    return rest;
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
