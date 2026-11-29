import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, ClassChangeType, MessageKind, RosterStudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingService } from '../messaging/messaging.service';
import { absenceMessage } from '../messaging/message-templates';
import { friendlySendError, normalizePhone } from '../messaging/messaging.types';
import { NotifyAbsenceDto, SaveAttendanceDto } from './dto/studio.dto';
import { AcademyAccessService } from './academy-access.service';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 출결: 날짜(한국 시간 ‘YYYY-MM-DD’)별로 원생의 출석·지각·결석을 기록하고, 결석 학부모에게 알린다.
 * 체크하지 않은 원생은 기록이 없다(미체크).
 */
@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly access: AcademyAccessService,
  ) {}

  /** 출결은 강사도 쓴다(담당 반 원생만) */
  private async assertAcademy(userId: string, academyId: string) {
    const access = await this.access.assert(userId, academyId, 'TEACHER');
    const academy = await this.prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { id: true, name: true } });
    return { ...academy, access, classWhere: this.access.classFilter(access) };
  }

  /** 그날 출결: 재원생(휴원·퇴원 제외, 단 그날 기록이 있으면 포함) + 기록 */
  async getDay(userId: string, academyId: string, date: string) {
    const { classWhere } = await this.assertAcademy(userId, academyId);
    const [students, records, changes] = await Promise.all([
      this.prisma.rosterStudent.findMany({
        where: { academyId, ...classWhere, OR: [{ status: RosterStudentStatus.ACTIVE }, { attendances: { some: { date } } }] },
        select: { id: true, name: true, parentName: true, classId: true, class: { select: { id: true, name: true } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.attendance.findMany({ where: { academyId, date } }),
      this.prisma.classChange.findMany({
        where: { academyId, date },
        select: { id: true, classId: true, type: true, reason: true, venue: true, newStartTime: true },
      }),
    ]);
    const byStudent = new Map(records.map((record) => [record.studentId, record]));
    const cancelled = new Set(changes.filter((change) => change.type === ClassChangeType.CANCEL).map((change) => change.classId));
    const rows = students.map((student) => ({
      student,
      status: byStudent.get(student.id)?.status ?? null,
      notifiedAt: byStudent.get(student.id)?.notifiedAt ?? null,
      /** 그날 반이 휴강이면 true(출결 체크 대상 아님) */
      cancelled: Boolean(student.classId && cancelled.has(student.classId)),
    }));
    const count = (status: AttendanceStatus) => rows.filter((row) => row.status === status).length;
    return {
      date,
      rows,
      summary: {
        total: rows.length,
        present: count(AttendanceStatus.PRESENT),
        late: count(AttendanceStatus.LATE),
        absent: count(AttendanceStatus.ABSENT),
        unchecked: rows.filter((row) => !row.status && !row.cancelled).length,
        cancelled: rows.filter((row) => row.cancelled).length,
      },
      changes,
    };
  }

  /** 여러 원생의 출결을 한 번에 저장. status가 null이면 기록을 지운다 */
  async save(userId: string, academyId: string, dto: SaveAttendanceDto) {
    const { classWhere } = await this.assertAcademy(userId, academyId);
    if (!DATE_PATTERN.test(dto.date)) throw new BadRequestException('날짜 형식이 올바르지 않습니다.');
    const ids = dto.records.map((record) => record.studentId);
    const owned = await this.prisma.rosterStudent.count({ where: { academyId, ...classWhere, id: { in: ids } } });
    if (owned !== new Set(ids).size) throw new ForbiddenException('이 학원의 원생이 아닌 기록이 있습니다.');

    await this.prisma.$transaction(
      dto.records.map((record) =>
        record.status
          ? this.prisma.attendance.upsert({
              where: { studentId_date: { studentId: record.studentId, date: dto.date } },
              create: { academyId, studentId: record.studentId, date: dto.date, status: record.status },
              update: { status: record.status },
            })
          : this.prisma.attendance.deleteMany({ where: { studentId: record.studentId, date: dto.date } }),
      ),
    );
    return this.getDay(userId, academyId, dto.date);
  }

  /** 결석으로 기록된 원생의 학부모에게 알림(형제는 원생마다 따로 보낸다: 누가 결석했는지가 다르므로) */
  async notifyAbsence(userId: string, academyId: string, dto: NotifyAbsenceDto) {
    const academy = await this.assertAcademy(userId, academyId);
    const records = await this.prisma.attendance.findMany({
      where: { academyId, date: dto.date, studentId: { in: dto.studentIds }, status: AttendanceStatus.ABSENT, student: academy.classWhere },
      include: { student: { select: { id: true, name: true, parentPhone: true, classId: true } } },
    });
    const cancelledClassIds = new Set(
      (
        await this.prisma.classChange.findMany({
          where: { academyId, date: dto.date, type: ClassChangeType.CANCEL },
          select: { classId: true },
        })
      ).map((change) => change.classId),
    );
    const notifiable = records.filter((record) => !(record.student.classId && cancelledClassIds.has(record.student.classId)));
    if (notifiable.length === 0) throw new BadRequestException('결석으로 체크한 원생이 없습니다.');

    const skipped: Array<{ name: string; reason: string }> = [];
    const items = notifiable.flatMap((record) => {
      const phone = normalizePhone(record.student.parentPhone);
      if (!phone) {
        skipped.push({ name: record.student.name, reason: '연락처가 올바르지 않습니다.' });
        return [];
      }
      return [
        {
          kind: MessageKind.ATTENDANCE,
          studentId: record.student.id,
          message: {
            to: phone,
            ...this.messaging.compose(absenceMessage({ academyName: academy.name, studentName: record.student.name, date: dto.date })),
          },
        },
      ];
    });

    const outcomes = await this.messaging.dispatch(academyId, items);
    const sentIds = outcomes.filter((outcome) => outcome.ok).map((outcome) => outcome.item.studentId!);
    if (sentIds.length) {
      await this.prisma.attendance.updateMany({
        where: { academyId, date: dto.date, studentId: { in: sentIds } },
        data: { notifiedAt: new Date() },
      });
    }
    const nameOf = new Map(records.map((record) => [record.student.id, record.student.name]));
    return {
      sent: sentIds.length,
      failed: outcomes
        .filter((outcome) => !outcome.ok)
        .map((outcome) => ({ name: nameOf.get(outcome.item.studentId!) ?? '', reason: friendlySendError(outcome.error) })),
      skipped,
    };
  }

  /** 원생 한 명의 한 달 출결 요약(원생 정보 시트용) */
  async studentMonth(userId: string, studentId: string, month: string) {
    const student = await this.prisma.rosterStudent.findUnique({
      where: { id: studentId },
      select: { id: true, classId: true, academyId: true },
    });
    if (!student) throw new NotFoundException('원생을 찾을 수 없습니다.');
    const access = await this.access.assert(userId, student.academyId, 'TEACHER');
    this.access.assertClass(access, student.classId);
    const records = await this.prisma.attendance.findMany({
      where: { studentId, date: { startsWith: `${month}-` } },
      orderBy: { date: 'asc' },
      select: { date: true, status: true },
    });
    const count = (status: AttendanceStatus) => records.filter((record) => record.status === status).length;
    // 반이 휴강한 날(우천 등). 환불·보강 문의 때 근거로 보여 준다
    const cancelledDates = student.classId
      ? (
          await this.prisma.classChange.findMany({
            where: { classId: student.classId, type: ClassChangeType.CANCEL, date: { startsWith: `${month}-` } },
            orderBy: { date: 'asc' },
            select: { date: true },
          })
        ).map((change) => change.date)
      : [];
    return {
      month,
      cancelledDates,
      present: count(AttendanceStatus.PRESENT),
      late: count(AttendanceStatus.LATE),
      absent: count(AttendanceStatus.ABSENT),
      absentDates: records.filter((record) => record.status === AttendanceStatus.ABSENT).map((record) => record.date),
    };
  }
}
