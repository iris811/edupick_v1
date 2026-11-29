import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  MessageKind,
  RosterStudentStatus,
  SeatOfferMode,
  SeatOfferResponse,
  SeatOfferStatus,
  WaitlistStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';
import { MessagingService } from '../messaging/messaging.service';
import { enrollConfirmMessage, seatOfferMessage } from '../messaging/message-templates';
import { friendlySendError, normalizePhone } from '../messaging/messaging.types';
import { AddWaitlistDto, CreateSeatOfferDto, EnrollWaitlistDto, MoveWaitlistDto, UpdateWaitlistDto } from './dto/studio.dto';
import { addActiveHours, isQuietHour, nextActiveTime } from './seat-queue';
import { deadlineLabel, openSeats, slotLabel } from './seats';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const scheduleSelect = { select: { dayOfWeek: true, startTime: true }, orderBy: { startTime: 'asc' } } as const;
/** 순번대로 안내는 아무리 길어도 이 기간 뒤에는 닫는다 */
const SEQUENTIAL_MAX_DAYS = 7;

/**
 * 대기자 관리: 타임(반)별 정원·대기 순번, 빈자리 안내, 원생 등록.
 * - 동시 안내: 대기자 모두에게 한 번에 보내고 먼저 수락한 분부터 배정한다.
 * - 순번대로: 앞 순번 한 명에게 보내고, 거절하거나 응답 시간이 지나면 다음 순번에게 자동으로 넘긴다(밤 10시~아침 8시는 쉼).
 * 수락은 SeatOffer.remaining을 조건부로 줄여서(남은 자리가 있을 때만) 동시에 눌러도 정원을 넘지 않는다.
 */
@Injectable()
export class WaitlistService {
  private readonly logger = new Logger(WaitlistService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly messaging: MessagingService,
  ) {}

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { id: true, name: true, ownerId: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    await this.access.assert(userId, academyId, 'MANAGER');
    return academy;
  }

  private async loadOwnedClass(userId: string, classId: string) {
    const klass = await this.prisma.class.findUnique({
      where: { id: classId },
      include: { academy: { select: { id: true, name: true, ownerId: true } }, schedules: scheduleSelect },
    });
    if (!klass) throw new NotFoundException('반을 찾을 수 없습니다.');
    await this.access.assert(userId, klass.academyId, 'MANAGER');
    return klass;
  }

  private async loadOwnedEntry(userId: string, entryId: string) {
    const entry = await this.prisma.waitlistEntry.findUnique({
      where: { id: entryId },
      include: { academy: { select: { ownerId: true, name: true } }, class: { include: { schedules: scheduleSelect } } },
    });
    if (!entry) throw new NotFoundException('대기자를 찾을 수 없습니다.');
    await this.access.assert(userId, entry.academyId, 'MANAGER');
    return entry;
  }

  /** 타임별 정원·재원생·대기·빈자리·안내 상태 */
  async slots(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    return this.slotsForAcademy(academyId);
  }

  /** 권한 확인 없이 타임 현황(공개 신청 화면도 쓴다) */
  async slotsForAcademy(academyId: string) {
    // 화면을 열 때도 순번대로 안내를 최신으로(크론 5분을 기다리지 않게)
    const sequential = await this.prisma.seatOffer.findMany({
      where: { academyId, status: SeatOfferStatus.OPEN, mode: SeatOfferMode.SEQUENTIAL },
      select: { id: true },
    });
    for (const offer of sequential) await this.advanceSequential(offer.id);
    await this.expireOffers();
    const [classes, active, waiting, accepted, fresh, offers] = await Promise.all([
      this.prisma.class.findMany({
        where: { academyId, status: { not: 'CLOSED' } },
        select: {
          id: true,
          name: true,
          maxStudents: true,
          monthlyFee: true,
          schedules: { select: { dayOfWeek: true, startTime: true, endTime: true }, orderBy: { startTime: 'asc' } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.rosterStudent.groupBy({ by: ['classId'], where: { academyId, status: RosterStudentStatus.ACTIVE, classId: { not: null } }, _count: { _all: true } }),
      this.prisma.waitlistEntry.groupBy({ by: ['classId'], where: { academyId, status: WaitlistStatus.WAITING }, _count: { _all: true } }),
      this.prisma.waitlistEntry.groupBy({ by: ['classId'], where: { academyId, status: WaitlistStatus.ACCEPTED }, _count: { _all: true } }),
      this.prisma.waitlistEntry.groupBy({
        by: ['classId'],
        where: { academyId, status: WaitlistStatus.WAITING, source: 'PUBLIC', seenAt: null },
        _count: { _all: true },
      }),
      this.prisma.seatOffer.findMany({
        where: { academyId, status: SeatOfferStatus.OPEN },
        select: {
          id: true,
          classId: true,
          seats: true,
          remaining: true,
          expiresAt: true,
          mode: true,
          stepHours: true,
          recipients: {
            orderBy: { queueOrder: 'asc' },
            select: { sentAt: true, expiresAt: true, response: true, sendError: true, entry: { select: { childName: true } } },
          },
        },
      }),
    ]);
    const count = (rows: Array<{ classId: string | null; _count: { _all: number } }>, id: string) =>
      rows.find((row) => row.classId === id)?._count._all ?? 0;

    return classes.map((klass) => {
      const offer = offers.find((item) => item.classId === klass.id) ?? null;
      const activeCount = count(active, klass.id);
      const acceptedPending = count(accepted, klass.id);
      return {
        classId: klass.id,
        name: klass.name,
        label: slotLabel(klass.name, klass.schedules),
        capacity: klass.maxStudents,
        monthlyFee: klass.monthlyFee,
        activeCount,
        waitingCount: count(waiting, klass.id),
        acceptedPending,
        /** 학부모가 링크로 새로 신청했고 강사가 아직 안 본 수 */
        newApplications: count(fresh, klass.id),
        openSeats: openSeats({ capacity: klass.maxStudents, activeCount, acceptedPending, offering: offer?.remaining ?? 0 }),
        schedules: klass.schedules,
        offer: offer ? this.offerSummary(offer) : null,
      };
    });
  }

  /** 한 타임의 대기자(순번순)와 최근 안내 응답 */
  async listEntries(userId: string, classId: string) {
    await this.loadOwnedClass(userId, classId);
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { classId, status: { in: [WaitlistStatus.WAITING, WaitlistStatus.ACCEPTED] } },
      orderBy: [{ sortAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        recipients: {
          orderBy: { offer: { createdAt: 'desc' } },
          take: 1,
          select: {
            token: true,
            response: true,
            respondedAt: true,
            sentAt: true,
            sendError: true,
            expiresAt: true,
            offer: { select: { status: true, createdAt: true, mode: true } },
          },
        },
      },
    });
    const unseen = entries.filter((entry) => entry.source === 'PUBLIC' && !entry.seenAt).map((entry) => entry.id);
    if (unseen.length) await this.prisma.waitlistEntry.updateMany({ where: { id: { in: unseen } }, data: { seenAt: new Date() } });
    let position = 0;
    return entries.map(({ recipients, ...entry }) => ({
      isNew: unseen.includes(entry.id),
      ...entry,
      position: entry.status === WaitlistStatus.WAITING ? ++position : null,
      lastOffer: recipients[0] ?? null,
    }));
  }

  async addEntry(userId: string, academyId: string, dto: AddWaitlistDto) {
    await this.assertAcademy(userId, academyId);
    const klass = await this.loadOwnedClass(userId, dto.classId);
    if (klass.academyId !== academyId) throw new BadRequestException('해당 학원의 반이 아닙니다.');
    const phone = normalizePhone(dto.parentPhone);
    if (!phone) throw new BadRequestException('휴대폰 번호 형식이 올바르지 않습니다.');
    const childName = dto.childName.trim();
    const duplicate = await this.prisma.waitlistEntry.findFirst({
      where: { classId: dto.classId, childName, parentPhone: phone, status: { in: [WaitlistStatus.WAITING, WaitlistStatus.ACCEPTED] } },
    });
    if (duplicate) throw new BadRequestException('이미 이 타임에 대기 중인 아이예요.');
    return this.prisma.waitlistEntry.create({
      data: {
        academyId,
        classId: dto.classId,
        childName,
        parentName: dto.parentName?.trim() || null,
        parentPhone: phone,
        note: dto.note?.trim() || null,
      },
    });
  }

  async updateEntry(userId: string, entryId: string, dto: UpdateWaitlistDto) {
    const entry = await this.loadOwnedEntry(userId, entryId);
    if (entry.status === WaitlistStatus.ENROLLED) throw new BadRequestException('이미 원생으로 등록된 대기자예요.');
    let parentPhone: string | undefined;
    if (dto.parentPhone !== undefined) {
      const normalized = normalizePhone(dto.parentPhone);
      if (!normalized) throw new BadRequestException('휴대폰 번호 형식이 올바르지 않습니다.');
      parentPhone = normalized;
    }
    return this.prisma.waitlistEntry.update({
      where: { id: entryId },
      data: {
        parentPhone,
        note: dto.note === undefined ? undefined : dto.note.trim() || null,
        status: dto.status,
        acceptedAt: dto.status === 'WAITING' ? null : undefined,
      },
    });
  }

  /** 순번대로 안내 진행 상황(강사 화면용) */
  private offerSummary(offer: {
    id: string;
    seats: number;
    remaining: number;
    expiresAt: Date;
    mode: SeatOfferMode;
    stepHours: number | null;
    recipients: Array<{ sentAt: Date | null; expiresAt: Date | null; response: SeatOfferResponse | null; sendError: string | null; entry: { childName: string } }>;
  }) {
    const now = new Date();
    const progress = offer.recipients.map((recipient) => ({
      childName: recipient.entry.childName,
      expiresAt: recipient.expiresAt,
      state: recipient.response
        ? recipient.response
        : recipient.sendError
          ? 'FAILED'
          : !recipient.sentAt
            ? 'QUEUED'
            : offer.mode === SeatOfferMode.SEQUENTIAL && recipient.expiresAt && recipient.expiresAt <= now
              ? 'NO_RESPONSE'
              : 'WAITING_REPLY',
    }));
    const current = progress.find((item) => item.state === 'WAITING_REPLY') ?? null;
    return {
      id: offer.id,
      seats: offer.seats,
      remaining: offer.remaining,
      mode: offer.mode,
      stepHours: offer.stepHours,
      // 동시: 응답 마감, 순번대로: 지금 차례인 사람의 마감
      expiresAt: offer.mode === SeatOfferMode.SEQUENTIAL ? (current?.expiresAt ?? null) : offer.expiresAt,
      recipients: offer.recipients.length,
      current,
      progress,
    };
  }

  /** 대기 순서 바꾸기: 바로 앞(위로)·뒤(아래로) 대기자와 순번을 바꾼다 */
  async moveEntry(userId: string, entryId: string, dto: MoveWaitlistDto) {
    const entry = await this.loadOwnedEntry(userId, entryId);
    if (entry.status !== WaitlistStatus.WAITING) throw new BadRequestException('대기 중인 아이만 순서를 바꿀 수 있어요.');
    const list = await this.prisma.waitlistEntry.findMany({
      where: { classId: entry.classId, status: WaitlistStatus.WAITING },
      orderBy: [{ sortAt: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, sortAt: true },
    });
    const index = list.findIndex((item) => item.id === entryId);
    const other = list[dto.direction === 'up' ? index - 1 : index + 1];
    if (!other) return { moved: false };
    const mine = list[index];
    // 같은 시각이면 1ms 차이를 둬서 순서가 확실히 바뀌게 한다
    const sameTime = mine.sortAt.getTime() === other.sortAt.getTime();
    const mineNext = sameTime ? new Date(other.sortAt.getTime() + (dto.direction === 'up' ? -1 : 1)) : other.sortAt;
    await this.prisma.$transaction([
      this.prisma.waitlistEntry.update({ where: { id: mine.id }, data: { sortAt: mineNext } }),
      this.prisma.waitlistEntry.update({ where: { id: other.id }, data: { sortAt: mine.sortAt } }),
    ]);
    return { moved: true };
  }

  /** 빈자리 안내: 동시(선착순) 또는 순번대로 한 명씩 */
  async createOffer(userId: string, classId: string, dto: CreateSeatOfferDto) {
    const klass = await this.loadOwnedClass(userId, classId);
    await this.expireOffers();
    const open = await this.prisma.seatOffer.findFirst({ where: { classId, status: SeatOfferStatus.OPEN } });
    if (open) throw new BadRequestException('이미 안내 중인 빈자리가 있어요. 마감한 뒤 다시 보내 주세요.');

    const slot = (await this.slots(userId, klass.academyId)).find((item) => item.classId === classId);
    const available = slot?.openSeats ?? 0;
    if (available <= 0) throw new BadRequestException('지금 이 타임에는 빈자리가 없어요.');
    const seats = dto.seats ?? available;
    if (seats > available) throw new BadRequestException(`빈자리는 ${available}자리예요.`);

    const entries = await this.prisma.waitlistEntry.findMany({
      where: { classId, status: WaitlistStatus.WAITING, ...(dto.entryIds?.length ? { id: { in: dto.entryIds } } : {}) },
      orderBy: [{ sortAt: 'asc' }, { createdAt: 'asc' }],
    });
    if (entries.length === 0) throw new BadRequestException('안내할 대기자가 없어요.');

    const mode = dto.mode === 'SEQUENTIAL' ? SeatOfferMode.SEQUENTIAL : SeatOfferMode.SIMULTANEOUS;
    // 다음 안내의 기본값으로 기억
    await this.prisma.academy.update({
      where: { id: klass.academyId },
      data: { seatOfferMode: mode, seatOfferHours: dto.expiresInHours },
    });

    if (mode === SeatOfferMode.SEQUENTIAL) {
      const offer = await this.prisma.seatOffer.create({
        data: {
          academyId: klass.academyId,
          classId,
          seats,
          remaining: seats,
          mode,
          stepHours: dto.expiresInHours,
          expiresAt: new Date(Date.now() + SEQUENTIAL_MAX_DAYS * DAY),
          recipients: {
            create: entries.map((entry, index) => ({ entryId: entry.id, token: randomBytes(18).toString('base64url'), queueOrder: index })),
          },
        },
      });
      const advanced = await this.advanceSequential(offer.id);
      return {
        offerId: offer.id,
        seats,
        mode,
        queued: entries.length,
        current: advanced.sentTo,
        expiresAt: advanced.expiresAt,
        // 밤이라 아직 안 보냈으면 아침에 보낼 시각
        scheduledAt: advanced.sentTo ? null : nextActiveTime(new Date()),
        sent: advanced.sentTo ? 1 : 0,
        failed: advanced.failed,
      };
    }

    const expiresAt = new Date(Date.now() + dto.expiresInHours * HOUR);
    const offer = await this.prisma.seatOffer.create({
      data: {
        academyId: klass.academyId,
        classId,
        seats,
        remaining: seats,
        expiresAt,
        recipients: {
          create: entries.map((entry) => ({ entryId: entry.id, token: randomBytes(18).toString('base64url') })),
        },
      },
      include: { recipients: true },
    });

    const label = slotLabel(klass.name, klass.schedules);
    const deadline = deadlineLabel(expiresAt);
    const recipientOf = new Map(offer.recipients.map((recipient) => [recipient.entryId, recipient]));
    const outcomes = await this.messaging.dispatch(
      klass.academyId,
      entries.map((entry) => ({
        kind: MessageKind.WAITLIST,
        message: (() => {
          const m = seatOfferMessage({
            academyName: klass.academy.name,
            childName: entry.childName,
            slot: label,
            deadline,
            url: this.messaging.waitlistUrl(recipientOf.get(entry.id)!.token),
          });
          return { to: entry.parentPhone, ...this.messaging.compose(m) };
        })(),
      })),
    );

    const now = new Date();
    const failed: Array<{ name: string; reason: string }> = [];
    await this.prisma.$transaction(
      outcomes.map((outcome, index) => {
        const entry = entries[index];
        if (!outcome.ok) failed.push({ name: entry.childName, reason: friendlySendError(outcome.error) });
        return this.prisma.seatOfferRecipient.update({
          where: { id: recipientOf.get(entry.id)!.id },
          data: outcome.ok ? { sentAt: now } : { sendError: friendlySendError(outcome.error) },
        });
      }),
    );
    return { offerId: offer.id, seats, mode, expiresAt, sent: outcomes.length - failed.length, failed };
  }

  /**
   * 순번대로 안내를 한 단계 진행한다: 지금 차례가 없고(거절·응답 시간 끝·실패) 자리가 남았으면 다음 순번에게 보낸다.
   * 밤 10시~아침 8시에는 보내지 않는다(아침에 크론이 이어 간다). 동시에 불려도 한 사람에게 두 번 가지 않게 차례를 먼저 잡는다.
   */
  async advanceSequential(offerId: string) {
    const failed: Array<{ name: string; reason: string }> = [];
    for (let guard = 0; guard < 200; guard++) {
      const now = new Date();
      const offer = await this.prisma.seatOffer.findUnique({
        where: { id: offerId },
        include: {
          academy: { select: { name: true } },
          class: { select: { name: true, schedules: scheduleSelect } },
          recipients: { orderBy: { queueOrder: 'asc' }, include: { entry: true } },
        },
      });
      if (!offer || offer.status !== SeatOfferStatus.OPEN || offer.mode !== SeatOfferMode.SEQUENTIAL) return { sentTo: null, expiresAt: null, failed };
      if (offer.remaining <= 0) {
        await this.prisma.seatOffer.updateMany({ where: { id: offerId, status: SeatOfferStatus.OPEN }, data: { status: SeatOfferStatus.FILLED, closedAt: now } });
        return { sentTo: null, expiresAt: null, failed };
      }
      const active = offer.recipients.find((r) => r.sentAt && !r.respondedAt && r.expiresAt && r.expiresAt > now);
      if (active) return { sentTo: null, expiresAt: active.expiresAt, failed };
      if (isQuietHour(now)) return { sentTo: null, expiresAt: null, failed };
      const next = offer.recipients.find((r) => !r.sentAt && !r.sendError && r.entry.status === WaitlistStatus.WAITING);
      if (!next) {
        // 안내할 사람이 더 없다: 남은 자리는 다시 빈자리로
        await this.prisma.seatOffer.updateMany({ where: { id: offerId, status: SeatOfferStatus.OPEN }, data: { status: SeatOfferStatus.EXPIRED, closedAt: now } });
        return { sentTo: null, expiresAt: null, failed };
      }
      const expiresAt = addActiveHours(now, offer.stepHours ?? 2);
      // 차례를 먼저 잡는다(크론과 거절 처리가 겹쳐도 한 번만 보냄)
      const claimed = await this.prisma.seatOfferRecipient.updateMany({
        where: { id: next.id, sentAt: null, sendError: null },
        data: { sentAt: now, expiresAt },
      });
      if (claimed.count === 0) continue;
      const message = seatOfferMessage({
        academyName: offer.academy.name,
        childName: next.entry.childName,
        slot: slotLabel(offer.class.name, offer.class.schedules),
        deadline: deadlineLabel(expiresAt),
        url: this.messaging.waitlistUrl(next.token),
        sequential: true,
      });
      const [outcome] = await this.messaging.dispatch(offer.academyId, [
        { kind: MessageKind.WAITLIST, message: { to: next.entry.parentPhone, ...this.messaging.compose(message) } },
      ]);
      if (outcome.ok) return { sentTo: next.entry.childName, expiresAt, failed };
      // 보내지 못했으면 실패로 남기고 다음 순번으로
      const reason = friendlySendError(outcome.error);
      failed.push({ name: next.entry.childName, reason });
      await this.prisma.seatOfferRecipient.update({ where: { id: next.id }, data: { sentAt: null, expiresAt: null, sendError: reason } });
    }
    return { sentTo: null, expiresAt: null, failed };
  }

  async closeOffer(userId: string, offerId: string) {
    const offer = await this.prisma.seatOffer.findUnique({ where: { id: offerId }, include: { academy: { select: { ownerId: true } } } });
    if (!offer) throw new NotFoundException('안내를 찾을 수 없습니다.');
    await this.access.assert(userId, offer.academyId, 'MANAGER');
    if (offer.status !== SeatOfferStatus.OPEN) return { status: offer.status };
    await this.prisma.seatOffer.update({ where: { id: offerId }, data: { status: SeatOfferStatus.CLOSED, closedAt: new Date() } });
    return { status: SeatOfferStatus.CLOSED };
  }

  /** 수락했지만 아직 원생으로 등록하지 않은 대기자(홈 ‘오늘 할 일’) */
  async pendingAccepted(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { academyId, status: WaitlistStatus.ACCEPTED },
      orderBy: { acceptedAt: 'asc' },
      include: { class: { select: { id: true, name: true, monthlyFee: true, schedules: scheduleSelect } } },
    });
    return entries.map((entry) => ({ ...entry, slot: slotLabel(entry.class.name, entry.class.schedules) }));
  }

  /** 수락한 대기자를 원생으로 등록하고 확정 문자를 보낸다. 같은 아이의 다른 타임 대기는 정리한다 */
  async enroll(userId: string, entryId: string, dto: EnrollWaitlistDto) {
    const entry = await this.loadOwnedEntry(userId, entryId);
    if (entry.status === WaitlistStatus.ENROLLED) throw new BadRequestException('이미 원생으로 등록됐어요.');
    if (entry.status === WaitlistStatus.CANCELLED) throw new BadRequestException('대기에서 빠진 아이예요.');

    const startDate = new Date(`${dto.startDate}T00:00:00+09:00`);
    const { student, cancelledOthers } = await this.prisma.$transaction(async (tx) => {
      const student = await tx.rosterStudent.create({
        data: {
          academyId: entry.academyId,
          classId: entry.classId,
          name: entry.childName,
          parentName: entry.parentName,
          parentPhone: entry.parentPhone,
          monthlyFee: dto.monthlyFee ?? null,
          startDate,
          memo: entry.note,
        },
      });
      await tx.waitlistEntry.update({
        where: { id: entryId },
        data: { status: WaitlistStatus.ENROLLED, enrolledAt: new Date(), studentId: student.id, acceptedAt: entry.acceptedAt ?? new Date() },
      });
      const others = await tx.waitlistEntry.updateMany({
        where: {
          academyId: entry.academyId,
          id: { not: entryId },
          childName: entry.childName,
          parentPhone: entry.parentPhone,
          status: { in: [WaitlistStatus.WAITING, WaitlistStatus.ACCEPTED] },
        },
        data: { status: WaitlistStatus.CANCELLED },
      });
      return { student, cancelledOthers: others.count };
    });

    const message = enrollConfirmMessage({
      academyName: entry.academy.name,
      childName: entry.childName,
      slot: slotLabel(entry.class.name, entry.class.schedules),
      startDate: dto.startDate ?? null,
    });
    const [outcome] = await this.messaging.dispatch(entry.academyId, [
      { kind: MessageKind.WAITLIST, studentId: student.id, message: { to: entry.parentPhone, ...this.messaging.compose(message) } },
    ]);
    return {
      studentId: student.id,
      cancelledOthers,
      confirmSent: Boolean(outcome?.ok),
      confirmError: outcome && !outcome.ok ? friendlySendError(outcome.error) : null,
    };
  }

  // ─── 학부모 응답(로그인 없음) ───

  private async loadRecipient(token: string) {
    const recipient = await this.prisma.seatOfferRecipient.findUnique({
      where: { token },
      include: {
        entry: true,
        offer: {
          include: {
            academy: { select: { name: true, phone: true } },
            class: { select: { name: true, schedules: scheduleSelect } },
          },
        },
      },
    });
    if (!recipient) throw new NotFoundException('안내를 찾을 수 없습니다.');
    return recipient;
  }

  private publicView(recipient: Awaited<ReturnType<WaitlistService['loadRecipient']>>) {
    const { offer, entry } = recipient;
    const now = new Date();
    const sequential = offer.mode === SeatOfferMode.SEQUENTIAL;
    // 순번대로: 내 응답 시간이 지났으면 이 안내는 나에게 끝난 것
    const turnOver = sequential && Boolean(recipient.expiresAt && recipient.expiresAt <= now);
    const expired = offer.status === SeatOfferStatus.OPEN && (offer.expiresAt <= now || turnOver);
    return {
      academy: offer.academy,
      childName: entry.childName,
      slot: slotLabel(offer.class.name, offer.class.schedules),
      mode: offer.mode,
      expiresAt: sequential ? recipient.expiresAt : offer.expiresAt,
      turnOver,
      offerStatus: expired ? SeatOfferStatus.EXPIRED : offer.status,
      response: recipient.response,
      respondedAt: recipient.respondedAt,
      /** 이 아이가 지금 대기 중인지(거절하거나 늦어도 순번 유지) */
      stillWaiting: entry.status === WaitlistStatus.WAITING,
      enrolled: entry.status === WaitlistStatus.ENROLLED,
    };
  }

  async getPublic(token: string) {
    return this.publicView(await this.loadRecipient(token));
  }

  async respond(token: string, accept: boolean) {
    const recipient = await this.loadRecipient(token);
    // 이미 답했으면 같은 결과를 돌려준다(두 번 눌러도 안전)
    if (recipient.response) return this.publicView(recipient);
    if (recipient.entry.status !== WaitlistStatus.WAITING) return this.publicView(recipient);

    const now = new Date();
    const sequential = recipient.offer.mode === SeatOfferMode.SEQUENTIAL;
    if (sequential && (!recipient.sentAt || !recipient.expiresAt || recipient.expiresAt <= now)) {
      // 내 차례가 아니거나 응답 시간이 지났다: 순번은 그대로
      return this.publicView(recipient);
    }
    if (!accept) {
      await this.prisma.seatOfferRecipient.update({ where: { id: recipient.id }, data: { response: SeatOfferResponse.DECLINE, respondedAt: now } });
      if (sequential) await this.advanceSequential(recipient.offerId);
      return this.publicView(await this.loadRecipient(token));
    }

    await this.prisma.$transaction(async (tx) => {
      // 남은 자리가 있을 때만 한 자리를 가져간다(동시에 눌러도 정원을 넘지 않음)
      const claimed = await tx.seatOffer.updateMany({
        where: { id: recipient.offerId, status: SeatOfferStatus.OPEN, remaining: { gt: 0 }, expiresAt: { gt: now } },
        data: { remaining: { decrement: 1 } },
      });
      if (claimed.count === 0) {
        await tx.seatOfferRecipient.update({ where: { id: recipient.id }, data: { response: SeatOfferResponse.LATE, respondedAt: now } });
        return;
      }
      await tx.seatOfferRecipient.update({ where: { id: recipient.id }, data: { response: SeatOfferResponse.ACCEPT, respondedAt: now } });
      await tx.waitlistEntry.update({ where: { id: recipient.entryId }, data: { status: WaitlistStatus.ACCEPTED, acceptedAt: now } });
      await tx.seatOffer.updateMany({
        where: { id: recipient.offerId, remaining: 0, status: SeatOfferStatus.OPEN },
        data: { status: SeatOfferStatus.FILLED, closedAt: now },
      });
    });
    // 순번대로이고 자리가 더 남았으면 다음 순번으로
    if (sequential) await this.advanceSequential(recipient.offerId);
    return this.publicView(await this.loadRecipient(token));
  }

  /** 5분마다: 순번대로 안내를 다음 순번으로 넘기고(응답 시간 끝·아침 8시 재개), 마감이 지난 안내를 닫는다 */
  @Cron('*/5 * * * *')
  async tick() {
    const sequential = await this.prisma.seatOffer.findMany({
      where: { status: SeatOfferStatus.OPEN, mode: SeatOfferMode.SEQUENTIAL },
      select: { id: true },
    });
    for (const offer of sequential) {
      try {
        await this.advanceSequential(offer.id);
      } catch (error) {
        this.logger.error(`순번대로 안내 진행 실패 ${offer.id}`, error as Error);
      }
    }
    await this.expireOffers();
  }

  /** 마감 시간이 지난 안내를 닫는다(크론과 조회할 때) */
  async expireOffers() {
    const result = await this.prisma.seatOffer.updateMany({
      where: { status: SeatOfferStatus.OPEN, expiresAt: { lte: new Date() } },
      data: { status: SeatOfferStatus.EXPIRED, closedAt: new Date() },
    });
    if (result.count) this.logger.log(`마감된 빈자리 안내 ${result.count}건`);
    return result.count;
  }
}

