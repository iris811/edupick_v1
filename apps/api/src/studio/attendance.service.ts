import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, MessageKind, RosterStudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingService } from '../messaging/messaging.service';
import { absenceMessage } from '../messaging/message-templates';
import { friendlySendError, normalizePhone } from '../messaging/messaging.types';
import { NotifyAbsenceDto, SaveAttendanceDto } from './dto/studio.dto';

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
  ) {}

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { id: true, name: true, ownerId: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    if (academy.ownerId !== userId) throw new ForbiddenException('이 학원에 대한 권한이 없습니다.');
    return academy;
  }

  /** 그날 출결: 재원생(휴원·퇴원 제외, 단 그날 기록이 있으면 포함) + 기록 */
  async getDay(userId: string, academyId: string, date: string) {
    await this.assertAcademy(userId, academyId);
    const [students, records] = await Promise.all([
      this.prisma.rosterStudent.findMany({
        where: { academyId, OR: [{ status: RosterStudentStatus.ACTIVE }, { attendances: { some: { date } } }] },
        select: { id: true, name: true, parentName: true, classId: true, class: { select: { id: true, name: true } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.attendance.findMany({ where: { academyId, date } }),
    ]);
    const byStudent = new Map(records.map((record) => [record.studentId, record]));
    const rows = students.map((student) => ({
      student,
      status: byStudent.get(student.id)?.status ?? null,
      notifiedAt: byStudent.get(student.id)?.notifiedAt ?? null,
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
        unchecked: rows.filter((row) => !row.status).length,
      },
    };
  }

  /** 여러 원생의 출결을 한 번에 저장. status가 null이면 기록을 지운다 */
  async save(userId: string, academyId: string, dto: SaveAttendanceDto) {
    await this.assertAcademy(userId, academyId);
    if (!DATE_PATTERN.test(dto.date)) throw new BadRequestException('날짜 형식이 올바르지 않습니다.');
    const ids = dto.records.map((record) => record.studentId);
    const owned = await this.prisma.rosterStudent.count({ where: { academyId, id: { in: ids } } });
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
      where: { academyId, date: dto.date, studentId: { in: dto.studentIds }, status: AttendanceStatus.ABSENT },
      include: { student: { select: { id: true, name: true, parentPhone: true } } },
    });
    if (records.length === 0) throw new BadRequestException('결석으로 체크한 원생이 없습니다.');

    const skipped: Array<{ name: string; reason: string }> = [];
    const items = records.flatMap((record) => {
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
            text: absenceMessage({ academyName: academy.name, studentName: record.student.name, date: dto.date }).smsText,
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
      select: { id: true, academy: { select: { ownerId: true } } },
    });
    if (!student) throw new NotFoundException('원생을 찾을 수 없습니다.');
    if (student.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');
    const records = await this.prisma.attendance.findMany({
      where: { studentId, date: { startsWith: `${month}-` } },
      orderBy: { date: 'asc' },
      select: { date: true, status: true },
    });
    const count = (status: AttendanceStatus) => records.filter((record) => record.status === status).length;
    return {
      month,
      present: count(AttendanceStatus.PRESENT),
      late: count(AttendanceStatus.LATE),
      absent: count(AttendanceStatus.ABSENT),
      absentDates: records.filter((record) => record.status === AttendanceStatus.ABSENT).map((record) => record.date),
    };
  }
}
