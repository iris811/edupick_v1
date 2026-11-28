import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  MessageKind,
  RosterStudentStatus,
  SeatOfferResponse,
  SeatOfferStatus,
  WaitlistStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingService } from '../messaging/messaging.service';
import { enrollConfirmMessage, seatOfferMessage } from '../messaging/message-templates';
import { friendlySendError, normalizePhone } from '../messaging/messaging.types';
import { AddWaitlistDto, CreateSeatOfferDto, EnrollWaitlistDto, UpdateWaitlistDto } from './dto/studio.dto';
import { deadlineLabel, openSeats, slotLabel } from './seats';

const HOUR = 60 * 60 * 1000;
const scheduleSelect = { select: { dayOfWeek: true, startTime: true }, orderBy: { startTime: 'asc' } } as const;

/**
 * 대기자 관리: 타임(반)별 정원·대기 순번, 빈자리 동시 안내와 선착순 수락, 원생 등록.
 * 수락은 SeatOffer.remaining을 조건부로 줄여서(남은 자리가 있을 때만) 동시에 눌러도 정원을 넘지 않는다.
 */
@Injectable()
export class WaitlistService {
  private readonly logger = new Logger(WaitlistService.name);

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

  private async loadOwnedClass(userId: string, classId: string) {
    const klass = await this.prisma.class.findUnique({
      where: { id: classId },
      include: { academy: { select: { id: true, name: true, ownerId: true } }, schedules: scheduleSelect },
    });
    if (!klass) throw new NotFoundException('반을 찾을 수 없습니다.');
    if (klass.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');
    return klass;
  }

  private async loadOwnedEntry(userId: string, entryId: string) {
    const entry = await this.prisma.waitlistEntry.findUnique({
      where: { id: entryId },
      include: { academy: { select: { ownerId: true, name: true } }, class: { include: { schedules: scheduleSelect } } },
    });
    if (!entry) throw new NotFoundException('대기자를 찾을 수 없습니다.');
    if (entry.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');
    return entry;
  }

  /** 타임별 정원·재원생·대기·빈자리·안내 상태 */
  async slots(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    await this.expireOffers();
    const [classes, active, waiting, accepted, offers] = await Promise.all([
      this.prisma.class.findMany({
        where: { academyId, status: { not: 'CLOSED' } },
        select: { id: true, name: true, maxStudents: true, monthlyFee: true, schedules: scheduleSelect },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.rosterStudent.groupBy({ by: ['classId'], where: { academyId, status: RosterStudentStatus.ACTIVE, classId: { not: null } }, _count: { _all: true } }),
      this.prisma.waitlistEntry.groupBy({ by: ['classId'], where: { academyId, status: WaitlistStatus.WAITING }, _count: { _all: true } }),
      this.prisma.waitlistEntry.groupBy({ by: ['classId'], where: { academyId, status: WaitlistStatus.ACCEPTED }, _count: { _all: true } }),
      this.prisma.seatOffer.findMany({
        where: { academyId, status: SeatOfferStatus.OPEN },
        select: { id: true, classId: true, seats: true, remaining: true, expiresAt: true, _count: { select: { recipients: true } } },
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
        openSeats: openSeats({ capacity: klass.maxStudents, activeCount, acceptedPending, offering: offer?.remaining ?? 0 }),
        offer: offer
          ? { id: offer.id, seats: offer.seats, remaining: offer.remaining, expiresAt: offer.expiresAt, recipients: offer._count.recipients }
          : null,
      };
    });
  }

  /** 한 타임의 대기자(순번순)와 최근 안내 응답 */
  async listEntries(userId: string, classId: string) {
    await this.loadOwnedClass(userId, classId);
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { classId, status: { in: [WaitlistStatus.WAITING, WaitlistStatus.ACCEPTED] } },
      orderBy: { createdAt: 'asc' },
      include: {
        recipients: {
          orderBy: { offer: { createdAt: 'desc' } },
          take: 1,
          select: { token: true, response: true, respondedAt: true, sentAt: true, sendError: true, offer: { select: { status: true, createdAt: true } } },
        },
      },
    });
    let position = 0;
    return entries.map(({ recipients, ...entry }) => ({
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

  /** 빈자리 안내: 대기자에게 동시에 문자를 보내고, 링크에서 먼저 수락한 사람부터 배정한다 */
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
      orderBy: { createdAt: 'asc' },
    });
    if (entries.length === 0) throw new BadRequestException('안내할 대기자가 없어요.');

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
    return { offerId: offer.id, seats, expiresAt, sent: outcomes.length - failed.length, failed };
  }

  async closeOffer(userId: string, offerId: string) {
    const offer = await this.prisma.seatOffer.findUnique({ where: { id: offerId }, include: { academy: { select: { ownerId: true } } } });
    if (!offer) throw new NotFoundException('안내를 찾을 수 없습니다.');
    if (offer.academy.ownerId !== userId) throw new ForbiddenException('권한이 없습니다.');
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

    const startDate = dto.startDate ? new Date(`${dto.startDate}T00:00:00+09:00`) : null;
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
    const expired = offer.status === SeatOfferStatus.OPEN && offer.expiresAt <= new Date();
    return {
      academy: offer.academy,
      childName: entry.childName,
      slot: slotLabel(offer.class.name, offer.class.schedules),
      expiresAt: offer.expiresAt,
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
    if (!accept) {
      await this.prisma.seatOfferRecipient.update({ where: { id: recipient.id }, data: { response: SeatOfferResponse.DECLINE, respondedAt: now } });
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
    return this.publicView(await this.loadRecipient(token));
  }

  /** 마감 시간이 지난 안내를 닫는다(10분마다, 그리고 조회할 때) */
  @Cron('*/10 * * * *')
  async expireOffers() {
    const result = await this.prisma.seatOffer.updateMany({
      where: { status: SeatOfferStatus.OPEN, expiresAt: { lte: new Date() } },
      data: { status: SeatOfferStatus.EXPIRED, closedAt: new Date() },
    });
    if (result.count) this.logger.log(`마감된 빈자리 안내 ${result.count}건`);
    return result.count;
  }
}

