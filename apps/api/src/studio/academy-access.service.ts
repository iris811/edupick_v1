import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AcademyRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * 학원 권한 한 곳에서 판단한다.
 * - OWNER: 학원을 만든 사람(Academy.ownerId). 모든 화면 + 구성원 관리
 * - MANAGER: 원장과 같은 화면(수납·차량·대기·설정). 강사만 초대·관리할 수 있다
 * - TEACHER: 담당 반(Class.instructorId)의 출결·원생 보기·공지·수업 변경만
 */
export type Need = 'TEACHER' | 'MANAGER' | 'OWNER';

const RANK: Record<AcademyRole, number> = { TEACHER: 1, MANAGER: 2, OWNER: 3 };

export interface AcademyAccess {
  academyId: string;
  role: AcademyRole;
  /** TEACHER면 담당 반 id 목록, 아니면 null(모든 반) */
  classIds: string[] | null;
}

export const FORBIDDEN_TEXT: Record<Need, string> = {
  TEACHER: '이 학원에 대한 권한이 없습니다.',
  MANAGER: '학원 관리자·관리자만 할 수 있어요.',
  OWNER: '학원 관리자만 할 수 있어요.',
};

@Injectable()
export class AcademyAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** 권한이 없으면 null */
  async find(userId: string, academyId: string): Promise<AcademyAccess | null> {
    const academy = await this.prisma.academy.findUnique({
      where: { id: academyId },
      select: { ownerId: true, members: { where: { userId }, select: { role: true } } },
    });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    const role: AcademyRole | null = academy.ownerId === userId ? AcademyRole.OWNER : (academy.members[0]?.role ?? null);
    if (!role) return null;
    if (role !== AcademyRole.TEACHER) return { academyId, role, classIds: null };
    const classes = await this.prisma.class.findMany({ where: { academyId, instructorId: userId }, select: { id: true } });
    return { academyId, role, classIds: classes.map((item) => item.id) };
  }

  async assert(userId: string, academyId: string, need: Need = 'MANAGER'): Promise<AcademyAccess> {
    const access = await this.find(userId, academyId);
    if (!access) throw new ForbiddenException(FORBIDDEN_TEXT.TEACHER);
    if (RANK[access.role] < RANK[need]) throw new ForbiddenException(FORBIDDEN_TEXT[need]);
    return access;
  }

  /** 강사는 담당 반만. classId가 없으면(반 미지정·전체) 강사는 안 된다 */
  assertClass(access: AcademyAccess, classId: string | null | undefined) {
    if (access.classIds === null) return;
    if (!classId || !access.classIds.includes(classId)) throw new ForbiddenException('담당 반이 아니에요.');
  }

  /** prisma where에 붙이는 반 조건(강사면 담당 반만) */
  classFilter(access: AcademyAccess): { classId?: { in: string[] } } {
    return access.classIds === null ? {} : { classId: { in: access.classIds } };
  }

  /** 사용자가 속한 학원 id와 역할(만든 학원 + 초대받은 학원) */
  async memberships(userId: string) {
    const [owned, joined] = await Promise.all([
      this.prisma.academy.findMany({ where: { ownerId: userId }, select: { id: true } }),
      this.prisma.academyMember.findMany({ where: { userId }, select: { academyId: true, role: true } }),
    ]);
    const map = new Map<string, AcademyRole>();
    for (const item of joined) map.set(item.academyId, item.role);
    for (const item of owned) map.set(item.id, AcademyRole.OWNER);
    return map;
  }
}
