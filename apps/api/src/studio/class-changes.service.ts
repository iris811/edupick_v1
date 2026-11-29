import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ClassChangeType, ClassStatus, RosterStudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';
import { CreateClassChangeDto } from './dto/studio.dto';
import { classChangeMessage } from '../messaging/message-templates';
import { classChangeNotice, classChangeParts, dayOfWeekOf } from './class-change';
import { slotLabel } from './seats';
import { StudioService } from './studio.service';

const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const shiftDate = (date: string, days: number) =>
  new Date(new Date(`${date}T12:00:00+09:00`).getTime() + days * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 강사 사정·시설 점검·행사·기상 악화 등으로 그날 수업을 휴강하거나 장소·시간을 바꾸고, 그 반 학부모에게 바로 공지한다.
 * 공지는 반별 공지(sendBroadcast)를 그대로 써서 발송 실패·다시 보내기가 공지 화면에서 된다.
 */
@Injectable()
export class ClassChangesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly studio: StudioService,
  ) {}

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { ownerId: true, name: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    // 강사도 담당 반의 휴강·변경은 알릴 수 있다
    const access = await this.access.assert(userId, academyId, 'TEACHER');
    return { ...academy, access };
  }

  /** 그날 수업이 있는 반(시간표 요일 기준)과 이미 등록한 변경, 최근 쓴 장소 */
  async day(userId: string, academyId: string, date: string) {
    const { access } = await this.assertAcademy(userId, academyId);
    const dow = dayOfWeekOf(date);
    const [classes, changes, active, venues] = await Promise.all([
      this.prisma.class.findMany({
        where: { academyId, status: { not: ClassStatus.CLOSED }, ...(access.classIds ? { id: { in: access.classIds } } : {}) },
        select: {
          id: true,
          name: true,
          schedules: { select: { dayOfWeek: true, startTime: true, endTime: true }, orderBy: { startTime: 'asc' } },
        },
      }),
      this.prisma.classChange.findMany({ where: { academyId, date } }),
      this.prisma.rosterStudent.groupBy({
        by: ['classId'],
        where: { academyId, status: RosterStudentStatus.ACTIVE },
        _count: { _all: true },
      }),
      this.prisma.classChange.findMany({
        where: { academyId, venue: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { venue: true },
        take: 30,
      }),
    ]);
    const byClass = new Map(changes.map((change) => [change.classId, change]));
    const meeting = classes
      .map((klass) => ({ klass, slots: klass.schedules.filter((s) => s.dayOfWeek === dow) }))
      .filter((item) => item.slots.length > 0)
      .sort((a, b) => a.slots[0].startTime.localeCompare(b.slots[0].startTime));
    return {
      date,
      classes: meeting.map(({ klass, slots }) => ({
        classId: klass.id,
        name: klass.name,
        label: slotLabel(klass.name, klass.schedules),
        startTime: slots[0].startTime,
        endTime: slots[0].endTime,
        activeCount: active.find((row) => row.classId === klass.id)?._count._all ?? 0,
        change: byClass.get(klass.id) ?? null,
      })),
      recentVenues: [...new Set(venues.map((item) => item.venue as string))].slice(0, 5),
    };
  }

  async create(userId: string, academyId: string, dto: CreateClassChangeDto) {
    const academy = await this.assertAcademy(userId, academyId);
    const type = dto.type as ClassChangeType;
    if (type === ClassChangeType.VENUE && !dto.venue?.trim()) throw new BadRequestException('바뀐 장소를 적어 주세요.');
    if (type === ClassChangeType.TIME && !dto.newStartTime) throw new BadRequestException('바뀐 시간을 골라 주세요.');
    const ids = [...new Set(dto.classIds)];
    if (ids.length === 0) throw new BadRequestException('반을 하나 이상 골라 주세요.');

    const classes = await this.prisma.class.findMany({
      where: { id: { in: ids }, academyId },
      select: { id: true, name: true, schedules: { select: { dayOfWeek: true, startTime: true }, orderBy: { startTime: 'asc' } } },
    });
    if (classes.length !== ids.length) throw new BadRequestException('해당 학원의 반이 아닌 것이 있어요.');
    for (const id of ids) this.access.assertClass(academy.access, id);

    const dow = dayOfWeekOf(dto.date);
    const today = kstToday();
    const results: Array<{ classId: string; className: string; sent: number; failed: number; error?: string }> = [];
    for (const klass of classes) {
      const startTime = klass.schedules.find((s) => s.dayOfWeek === dow)?.startTime ?? null;
      const notice = classChangeNotice(
        {
          className: klass.name,
          date: dto.date,
          startTime,
          type,
          reason: dto.reason,
          venue: dto.venue,
          newStartTime: dto.newStartTime,
          makeupNote: type === ClassChangeType.CANCEL ? dto.makeupNote : null,
        },
        today,
      );
      let broadcastId: string | null = null;
      let sent = 0;
      let failed = 0;
      let error: string | undefined;
      try {
        const input = {
          className: klass.name,
          date: dto.date,
          startTime,
          type,
          reason: dto.reason,
          venue: dto.venue,
          newStartTime: dto.newStartTime,
          makeupNote: type === ClassChangeType.CANCEL ? dto.makeupNote : null,
        };
        const result = await this.studio.sendBroadcast(
          userId,
          academyId,
          { title: notice.title, content: notice.content, classId: klass.id },
          classChangeMessage({ academyName: academy.name, ...classChangeParts(input, today) }),
        );
        broadcastId = result.broadcastId;
        sent = result.sent;
        failed = result.failed;
      } catch (e) {
        // 재원생이 없는 반 등: 변경은 기록하고 발송만 건너뛴다
        error = e instanceof Error ? e.message : '보내지 못했어요.';
      }
      const data = {
        type,
        reason: dto.reason.trim(),
        venue: type === ClassChangeType.VENUE ? dto.venue!.trim() : null,
        newStartTime: type === ClassChangeType.TIME ? dto.newStartTime! : null,
        makeupNote: type === ClassChangeType.CANCEL ? dto.makeupNote?.trim() || null : null,
        broadcastId,
      };
      await this.prisma.classChange.upsert({
        where: { classId_date: { classId: klass.id, date: dto.date } },
        create: { academyId, classId: klass.id, date: dto.date, ...data },
        update: data,
      });
      results.push({ classId: klass.id, className: klass.name, sent, failed, error });
    }
    return { date: dto.date, type, results };
  }

  /** 최근·다가오는 수업 변경(앞뒤 30일) */
  async list(userId: string, academyId: string) {
    const { access } = await this.assertAcademy(userId, academyId);
    const today = kstToday();
    return this.prisma.classChange.findMany({
      where: { academyId, ...this.access.classFilter(access), date: { gte: shiftDate(today, -30), lte: shiftDate(today, 30) } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      include: { class: { select: { id: true, name: true } } },
    });
  }

  /** 변경 기록만 지운다(이미 보낸 공지는 되돌릴 수 없다) */
  async remove(userId: string, changeId: string) {
    const change = await this.prisma.classChange.findUnique({
      where: { id: changeId },
      include: { academy: { select: { ownerId: true } } },
    });
    if (!change) throw new NotFoundException('수업 변경을 찾을 수 없습니다.');
    const access = await this.access.assert(userId, change.academyId, 'TEACHER');
    this.access.assertClass(access, change.classId);
    await this.prisma.classChange.delete({ where: { id: changeId } });
    return { ok: true };
  }
}
