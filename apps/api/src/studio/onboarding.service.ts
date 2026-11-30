import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AcademyRole, JoinRequestStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { demoProfile, DEMO_KINDS, seedAcademy } from '../scripts/demo-seed';
import { AcademyAccessService } from './academy-access.service';

const digitsOf = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '');
const squash = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, '').toLowerCase();
/** ‘서울 서초구 서초대로 123’ → ‘서울 서초구’(상대 학원 주소는 동네까지만 보여 준다) */
const areaOf = (address: string) => address.trim().split(/\s+/).slice(0, 2).join(' ');

/**
 * 처음 가입한 사람의 학원 시작:
 * - 같은 학원이 이미 있는지(학원 전화 또는 이름+주소) → 합류 요청 → 학원 관리자·관리자가 승인
 * - 처음 설정 마법사 단계 저장
 * - 체험 학원으로 둘러보기(가짜 데이터, 발송은 기록만)
 */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
  ) {}

  /** 같은 학원 같아 보이는 곳(체험 학원·내가 이미 속한 학원은 빼고). 상대 학원은 이름과 동네만 */
  async duplicates(userId: string, query: { name?: string; phone?: string; address?: string }) {
    const phone = digitsOf(query.phone);
    const name = squash(query.name);
    const address = squash(query.address);
    if (phone.length < 8 && !(name && address)) return [];
    const mine = await this.access.memberships(userId);
    const candidates = await this.prisma.academy.findMany({
      where: {
        isDemo: false,
        id: { notIn: [...mine.keys()] },
        OR: [
          ...(phone.length >= 8 ? [{ phone: { contains: phone.slice(-4) } }] : []),
          ...(query.name?.trim() ? [{ name: { contains: query.name.trim(), mode: 'insensitive' as const } }] : []),
        ],
      },
      select: { id: true, name: true, phone: true, address: true },
      take: 50,
    });
    return candidates
      .filter((academy) => (phone.length >= 8 && digitsOf(academy.phone) === phone) || (name && address && squash(academy.name) === name && squash(academy.address) === address))
      .map((academy) => ({ id: academy.id, name: academy.name, area: areaOf(academy.address) }));
  }

  /** 마법사 다음 단계(2~5) 저장, null이면 끝 */
  async setStep(userId: string, academyId: string, step: number | null) {
    await this.access.assert(userId, academyId, 'MANAGER');
    await this.prisma.academy.update({ where: { id: academyId }, data: { onboardingStep: step } });
    return { onboardingStep: step };
  }

  // ─── 합류 요청 ───

  async requestJoin(userId: string, academyId: string, title?: string, message?: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { id: true, name: true, isDemo: true } });
    if (!academy || academy.isDemo) throw new NotFoundException('학원을 찾을 수 없어요.');
    if (await this.access.find(userId, academyId)) throw new ConflictException('이미 이 학원 선생님이에요.');
    const pending = await this.prisma.academyJoinRequest.findFirst({ where: { academyId, userId, status: JoinRequestStatus.PENDING } });
    if (pending) return { id: pending.id, academyName: academy.name, status: pending.status };
    const request = await this.prisma.academyJoinRequest.create({
      data: { academyId, userId, title: title?.trim() || null, message: message?.trim() || null },
    });
    return { id: request.id, academyName: academy.name, status: request.status };
  }

  /** 내가 보낸 합류 요청(승인되면 바로 그 학원을 쓴다) */
  async myJoinRequests(userId: string) {
    const rows = await this.prisma.academyJoinRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, status: true, role: true, createdAt: true, decidedAt: true, academy: { select: { id: true, name: true } } },
    });
    return rows.map(({ academy, ...row }) => ({ ...row, academyId: academy.id, academyName: academy.name }));
  }

  /** 학원에 온 합류 요청(학원 관리자·관리자) */
  async academyJoinRequests(userId: string, academyId: string) {
    await this.access.assert(userId, academyId, 'MANAGER');
    const rows = await this.prisma.academyJoinRequest.findMany({
      where: { academyId, status: JoinRequestStatus.PENDING },
      orderBy: { createdAt: 'asc' },
      select: { id: true, title: true, message: true, createdAt: true, user: { select: { name: true, email: true } } },
    });
    return rows.map(({ user, ...row }) => ({ ...row, name: user.name, email: user.email }));
  }

  async decideJoinRequest(userId: string, requestId: string, approve: boolean, role: AcademyRole = AcademyRole.TEACHER) {
    const request = await this.prisma.academyJoinRequest.findUnique({ where: { id: requestId } });
    if (!request || request.status !== JoinRequestStatus.PENDING) throw new NotFoundException('처리할 합류 요청을 찾을 수 없어요.');
    const me = await this.access.assert(userId, request.academyId, 'MANAGER');
    if (!approve) {
      await this.prisma.academyJoinRequest.update({ where: { id: requestId }, data: { status: JoinRequestStatus.REJECTED, decidedBy: userId, decidedAt: new Date() } });
      return { ok: true, status: JoinRequestStatus.REJECTED };
    }
    if (role === AcademyRole.OWNER) throw new BadRequestException('학원 관리자로는 승인할 수 없어요. 승인한 뒤 ‘학원 관리자 넘기기’를 써 주세요.');
    if (role === AcademyRole.MANAGER && me.role !== AcademyRole.OWNER) throw new ForbiddenException('관리자로 승인하는 것은 학원 관리자만 할 수 있어요.');
    const already = await this.access.find(request.userId, request.academyId);
    await this.prisma.$transaction([
      ...(already ? [] : [this.prisma.academyMember.create({ data: { academyId: request.academyId, userId: request.userId, role, title: request.title } })]),
      this.prisma.academyJoinRequest.update({ where: { id: requestId }, data: { status: JoinRequestStatus.APPROVED, role, decidedBy: userId, decidedAt: new Date() } }),
      this.prisma.user.update({ where: { id: request.userId }, data: { role: Role.INSTRUCTOR } }),
    ]);
    return { ok: true, status: JoinRequestStatus.APPROVED };
  }

  // ─── 체험 학원 ───

  demoKinds() {
    return DEMO_KINDS;
  }

  /** 이 사람 전용 체험 학원(종류마다 하나). 이미 있으면 그 학원을 돌려준다 */
  async createDemo(userId: string, kind: string) {
    const profile = demoProfile(kind);
    if (!profile) throw new BadRequestException('체험 학원 종류를 골라 주세요.');
    const name = `[체험] ${profile.academy.name}`;
    const existing = await this.prisma.academy.findFirst({ where: { ownerId: userId, isDemo: true, name }, select: { id: true } });
    if (existing) return { academyId: existing.id, created: false };
    const owner = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true } });
    // 3개월치 예시가 자연스럽도록 학원은 120일 전에 만든 것처럼 둔다
    const summary = await seedAcademy(this.prisma, profile, { id: owner.id, createdAt: new Date(Date.now() - 120 * 86_400_000) }, new Date(), { name });
    await this.prisma.user.update({ where: { id: userId }, data: { role: Role.INSTRUCTOR } });
    return { academyId: summary.academyId, created: true };
  }

  /** 체험 학원 지우기(내가 만든 체험 학원만) */
  async removeDemo(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { ownerId: true, isDemo: true } });
    if (!academy || academy.ownerId !== userId || !academy.isDemo) throw new NotFoundException('지울 체험 학원을 찾을 수 없어요.');
    await this.prisma.academy.delete({ where: { id: academyId } });
    return { ok: true };
  }
}
