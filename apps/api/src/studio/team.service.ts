import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AcademyRole, Role } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';

const INVITE_DAYS = 7;
export const ROLE_LABEL: Record<AcademyRole, string> = { OWNER: '학원 관리자', MANAGER: '관리자', TEACHER: '강사' };

/**
 * 한 학원을 여러 선생님이 함께 쓴다.
 * - 학원 관리자(OWNER)·관리자(MANAGER)가 초대 링크를 만들고, 선생님이 로그인한 뒤 링크를 열어 들어온다.
 * - 강사(TEACHER)는 담당 반(Class.instructorId)만 본다. 반 배정은 이 화면에서 한다.
 * - 관리자는 강사만 초대·관리할 수 있다. 관리자 초대·역할 변경은 학원 관리자만.
 */
@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly access: AcademyAccessService,
  ) {}

  private inviteUrl(code: string) {
    const base = (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
    return `${base}/team/${code}`;
  }

  async list(userId: string, academyId: string) {
    const me = await this.access.assert(userId, academyId, 'MANAGER');
    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: academyId },
      select: {
        ownerTitle: true,
        owner: { select: { id: true, name: true, email: true } },
        members: { include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'asc' } },
        classes: { where: { status: { not: 'CLOSED' } }, select: { id: true, name: true, instructorId: true }, orderBy: { createdAt: 'asc' } },
        teamInvites: { where: { usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } },
      },
    });
    const classesOf = (id: string) => academy.classes.filter((item) => item.instructorId === id).map((item) => item.id);
    const people = [
      { memberId: null as string | null, ...academy.owner, role: AcademyRole.OWNER, title: academy.ownerTitle },
      ...academy.members
        .filter((member) => member.userId !== academy.owner.id)
        .map((member) => ({ memberId: member.id, ...member.user, role: member.role, title: member.title })),
    ];
    return {
      myRole: me.role,
      members: people.map((person) => ({ ...person, classIds: classesOf(person.id) })),
      classes: academy.classes.map((item) => ({ id: item.id, name: item.name, instructorId: item.instructorId })),
      invites: academy.teamInvites.map((invite) => ({
        id: invite.id,
        role: invite.role,
        url: this.inviteUrl(invite.code),
        expiresAt: invite.expiresAt,
      })),
    };
  }

  async createInvite(userId: string, academyId: string, role: AcademyRole) {
    const me = await this.access.assert(userId, academyId, 'MANAGER');
    if (role === AcademyRole.OWNER) throw new BadRequestException('학원 관리자는 초대할 수 없어요. 들어온 뒤 ‘학원 관리자 넘기기’를 써 주세요.');
    if (role === AcademyRole.MANAGER && me.role !== AcademyRole.OWNER) throw new ForbiddenException('관리자 초대는 학원 관리자만 할 수 있어요.');
    const invite = await this.prisma.academyInvite.create({
      data: {
        academyId,
        role,
        code: randomBytes(9).toString('base64url'),
        createdById: userId,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
      },
    });
    return { id: invite.id, role: invite.role, url: this.inviteUrl(invite.code), expiresAt: invite.expiresAt };
  }

  async revokeInvite(userId: string, inviteId: string) {
    const invite = await this.prisma.academyInvite.findUnique({ where: { id: inviteId } });
    if (!invite) throw new NotFoundException('초대 링크를 찾을 수 없어요.');
    await this.access.assert(userId, invite.academyId, 'MANAGER');
    await this.prisma.academyInvite.delete({ where: { id: inviteId } });
    return { ok: true };
  }

  /** 초대 링크 화면(로그인 전에도 볼 수 있다) */
  async inviteInfo(code: string) {
    const invite = await this.prisma.academyInvite.findUnique({
      where: { code },
      include: { academy: { select: { name: true, ownerTitle: true, owner: { select: { name: true } } } } },
    });
    if (!invite) throw new NotFoundException('초대 링크를 찾을 수 없어요. 학원에 새 링크를 받아 주세요.');
    const status = invite.usedAt ? 'USED' : invite.expiresAt < new Date() ? 'EXPIRED' : 'OPEN';
    return { academyId: invite.academyId, academyName: invite.academy.name, ownerName: invite.academy.owner.name, ownerTitle: invite.academy.ownerTitle, role: invite.role, roleLabel: ROLE_LABEL[invite.role], status, expiresAt: invite.expiresAt };
  }

  async accept(userId: string, code: string) {
    const invite = await this.prisma.academyInvite.findUnique({ where: { code }, include: { academy: { select: { id: true, name: true, ownerId: true } } } });
    if (!invite) throw new NotFoundException('초대 링크를 찾을 수 없어요. 학원에 새 링크를 받아 주세요.');
    const existing = await this.access.find(userId, invite.academyId);
    if (existing) return { academyId: invite.academyId, academyName: invite.academy.name, role: existing.role, already: true };
    if (invite.usedAt) throw new BadRequestException('이미 사용한 초대 링크예요. 학원에 새 링크를 받아 주세요.');
    if (invite.expiresAt < new Date()) throw new BadRequestException('기한이 지난 초대 링크예요. 학원에 새 링크를 받아 주세요.');

    await this.prisma.$transaction([
      this.prisma.academyMember.create({ data: { academyId: invite.academyId, userId, role: invite.role } }),
      this.prisma.academyInvite.update({ where: { id: invite.id }, data: { usedAt: new Date(), usedById: userId } }),
      // 학부모로 가입한 계정이면 선생님 화면을 쓰도록 바꾼다
      this.prisma.user.update({ where: { id: userId }, data: { role: Role.INSTRUCTOR } }),
    ]);
    return { academyId: invite.academyId, academyName: invite.academy.name, role: invite.role, already: false };
  }

  private async loadMember(userId: string, memberId: string) {
    const member = await this.prisma.academyMember.findUnique({ where: { id: memberId } });
    if (!member) throw new NotFoundException('선생님을 찾을 수 없어요.');
    // 본인이 나가는 것은 누구나 할 수 있다
    if (member.userId === userId) return { member, me: null };
    const me = await this.access.assert(userId, member.academyId, 'MANAGER');
    if (me.role !== AcademyRole.OWNER && member.role !== AcademyRole.TEACHER) throw new ForbiddenException('관리자는 학원 관리자만 바꿀 수 있어요.');
    return { member, me };
  }

  async updateRole(userId: string, memberId: string, role: AcademyRole) {
    const { member, me } = await this.loadMember(userId, memberId);
    if (!me) throw new ForbiddenException('내 역할은 바꿀 수 없어요.');
    if (role === AcademyRole.OWNER) throw new BadRequestException('학원 관리자로는 바꿀 수 없어요. ‘학원 관리자 넘기기’를 써 주세요.');
    if (role === AcademyRole.MANAGER && me.role !== AcademyRole.OWNER) throw new ForbiddenException('관리자 지정은 학원 관리자만 할 수 있어요.');
    return this.prisma.academyMember.update({ where: { id: member.id }, data: { role } });
  }

  async remove(userId: string, memberId: string) {
    const { member } = await this.loadMember(userId, memberId);
    await this.prisma.$transaction([
      // 담당하던 반은 ‘담당 없음’으로
      this.prisma.class.updateMany({ where: { academyId: member.academyId, instructorId: member.userId }, data: { instructorId: null } }),
      this.prisma.academyMember.delete({ where: { id: member.id } }),
    ]);
    return { ok: true };
  }

  /**
   * 학원 관리자 넘기기: 학원 관리자만, 이 학원 선생님(관리자·강사)에게. 넘긴 사람은 관리자로 남는다.
   * 되돌리려면 새 학원 관리자가 다시 넘겨야 한다.
   */
  async transferOwner(userId: string, academyId: string, targetUserId: string) {
    await this.access.assert(userId, academyId, 'OWNER');
    if (targetUserId === userId) throw new BadRequestException('이미 학원 관리자예요.');
    const target = await this.prisma.academyMember.findUnique({
      where: { academyId_userId: { academyId, userId: targetUserId } },
      include: { user: { select: { name: true } } },
    });
    if (!target) throw new BadRequestException('이 학원 선생님에게만 넘길 수 있어요. 먼저 초대해 주세요.');
    await this.prisma.$transaction([
      this.prisma.academy.update({ where: { id: academyId }, data: { ownerId: targetUserId } }),
      this.prisma.academyMember.delete({ where: { id: target.id } }),
      this.prisma.academyMember.upsert({
        where: { academyId_userId: { academyId, userId } },
        create: { academyId, userId, role: AcademyRole.MANAGER },
        update: { role: AcademyRole.MANAGER },
      }),
      // 쓰지 않은 관리자 초대 링크는 새 학원 관리자가 다시 정하도록 지운다
      this.prisma.academyInvite.deleteMany({ where: { academyId, usedAt: null, role: AcademyRole.MANAGER } }),
    ]);
    return { ownerName: target.user.name };
  }

  /** 선생님의 담당 반을 정한다(반마다 담당은 한 명. 다른 선생님 반을 고르면 옮겨 온다) */
  async setClasses(userId: string, academyId: string, teacherId: string, classIds: string[]) {
    await this.access.assert(userId, academyId, 'MANAGER');
    const target = await this.access.find(teacherId, academyId);
    if (!target) throw new BadRequestException('이 학원 선생님이 아니에요.');
    const ids = [...new Set(classIds)];
    const count = await this.prisma.class.count({ where: { academyId, id: { in: ids } } });
    if (count !== ids.length) throw new BadRequestException('해당 학원의 반이 아닌 것이 있어요.');
    await this.prisma.$transaction([
      this.prisma.class.updateMany({ where: { academyId, instructorId: teacherId, id: { notIn: ids } }, data: { instructorId: null } }),
      this.prisma.class.updateMany({ where: { academyId, id: { in: ids } }, data: { instructorId: teacherId } }),
    ]);
    return { classIds: ids };
  }

  /** 이 학원에서 내 직함(원장·실장·강사·직접 쓴 말). 학원 관리자는 학원에, 선생님은 자기 멤버 정보에 저장 */
  async setMyTitle(userId: string, academyId: string, title: string) {
    const me = await this.access.assert(userId, academyId, 'TEACHER');
    const value = title.trim() || null;
    if (me.role === AcademyRole.OWNER) await this.prisma.academy.update({ where: { id: academyId }, data: { ownerTitle: value } });
    else await this.prisma.academyMember.update({ where: { academyId_userId: { academyId, userId } }, data: { title: value } });
    return { title: value };
  }
}
