import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BusDirection, BusEventType, ClassChangeType, MessageKind, MessageStatus, RosterStudentStatus } from '@prisma/client';
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { DispatchItem, MessagingService } from '../messaging/messaging.service';
import { shuttleArrivingMessage, shuttleSetupMessage } from '../messaging/message-templates';
import { normalizePhone } from '../messaging/messaging.types';
import { AcademyAccessService } from './academy-access.service';
import { BusEventDto, BusFinishDto, BusRouteDto, PushSubscribeDto, ShuttleNotifyDto, VehicleDto } from './dto/studio.dto';
import { busPushText, clockLabel, kstToday, runsOn, stillOnBoard } from './bus';
import { PushService } from './push.service';

const SESSION_TTL = 16 * 3600_000;
const newToken = () => randomBytes(18).toString('base64url');

function hashPin(pin: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`;
}

function checkPin(pin: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = scryptSync(pin, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

/**
 * 차량(셔틀) 알림 1단계. 위치정보는 쓰지 않는다.
 * - 강사: 차량·노선(방향·요일·출발 시각·정류장·탈 원생) 설정, 인솔 교사 링크+PIN, 학부모 알림 링크
 * - 인솔 교사(/shuttle/[guideToken], PIN): 오늘 운행 → 정류장마다 탔어요·안 탔어요·내렸어요, 곧 도착 알리기, 운행 끝(안 내린 아이 경고)
 * - 학부모(/r/[shuttleToken]): 오늘 승하차 현황, 웹 푸시 알림 받기(무료)
 * 그날 반이 휴강이면 그 반 원생은 운행 명단에서 ‘휴강’으로 빠진다.
 */
@Injectable()
export class BusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly config: ConfigService,
    private readonly push: PushService,
    private readonly messaging: MessagingService,
  ) {}

  private webBase() {
    return (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  private secret() {
    return this.config.get<string>('JWT_SECRET') ?? 'edupick-dev-secret';
  }

  // ─── 강사 ───

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { id: true, ownerId: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    await this.access.assert(userId, academyId, 'MANAGER');
    return academy;
  }

  private async ownedVehicle(userId: string, vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { academy: { select: { ownerId: true } } } });
    if (!vehicle) throw new NotFoundException('차량을 찾을 수 없습니다.');
    await this.access.assert(userId, vehicle.academyId, 'MANAGER');
    return vehicle;
  }

  private async ownedRoute(userId: string, routeId: string) {
    const route = await this.prisma.busRoute.findUnique({ where: { id: routeId }, include: { academy: { select: { ownerId: true } } } });
    if (!route) throw new NotFoundException('노선을 찾을 수 없습니다.');
    await this.access.assert(userId, route.academyId, 'MANAGER');
    return route;
  }

  /** 차량 화면: 알림 설정, 차량, 노선(정류장·원생), 오늘 운행 요약 */
  async overview(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    const today = kstToday();
    const [academy, vehicles, routes] = await Promise.all([
      this.prisma.academy.findUniqueOrThrow({
        where: { id: academyId },
        select: { shuttleNotifyBoard: true, shuttleNotifyAlight: true, shuttleNotifyArriving: true, shuttleKakaoFallback: true },
      }),
      this.prisma.vehicle.findMany({ where: { academyId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.busRoute.findMany({
        where: { academyId },
        orderBy: [{ departTime: 'asc' }],
        include: {
          stops: {
            orderBy: { order: 'asc' },
            include: {
              riders: {
                include: {
                  student: { select: { id: true, name: true, status: true, shuttleGuideSentAt: true, _count: { select: { pushSubscriptions: true } } } },
                },
              },
            },
          },
          runs: { where: { date: today }, include: { events: { select: { type: true, studentId: true, at: true } } } },
        },
      }),
    ]);
    // 알림을 켜지 않은 원생(노선 여러 개를 타도 한 번만 센다)
    const riders = new Map<string, { name: string; subscribed: boolean; guidedAt: Date | null }>();
    for (const route of routes)
      for (const stop of route.stops)
        for (const { student } of stop.riders)
          if (student.status === RosterStudentStatus.ACTIVE)
            riders.set(student.id, { name: student.name, subscribed: student._count.pushSubscriptions > 0, guidedAt: student.shuttleGuideSentAt });
    const unsubscribed = [...riders.values()].filter((rider) => !rider.subscribed);
    const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+09:00`);
    const kakaoThisMonth = await this.prisma.messageLog.count({
      where: { academyId, kind: MessageKind.SHUTTLE, status: MessageStatus.SENT, createdAt: { gte: monthStart } },
    });
    return {
      notify: {
        board: academy.shuttleNotifyBoard,
        alight: academy.shuttleNotifyAlight,
        arriving: academy.shuttleNotifyArriving,
        kakaoFallback: academy.shuttleKakaoFallback,
      },
      pushReady: Boolean(this.push.publicKey()),
      /** 알림 켜기 안내: 알림 안 켠 원생, 그중 안내를 받은 적 없는 원생, 이번 달 차량 카톡(곧 도착·안내) 건수 */
      setup: {
        unsubscribed: unsubscribed.length,
        notGuided: unsubscribed.filter((rider) => !rider.guidedAt).length,
        unsubscribedNames: unsubscribed.map((rider) => rider.name),
        kakaoThisMonth,
      },
      vehicles: vehicles.map((vehicle) => ({ id: vehicle.id, name: vehicle.name, note: vehicle.note, guideUrl: `${this.webBase()}/shuttle/${vehicle.guideToken}` })),
      routes: routes.map(({ runs, stops, ...route }) => {
        const run = runs[0] ?? null;
        const riderCount = stops.reduce((sum, stop) => sum + stop.riders.length, 0);
        // 알림을 켠 학부모(기기 하나 이상 구독)가 있는 원생 수
        const subscribedCount = stops.reduce((sum, stop) => sum + stop.riders.filter((rider) => rider.student._count.pushSubscriptions > 0).length, 0);
        return {
          ...route,
          stops: stops.map((stop) => ({
            id: stop.id,
            order: stop.order,
            name: stop.name,
            time: stop.time,
            riders: stop.riders.map((rider) => ({ studentId: rider.student.id, name: rider.student.name, status: rider.student.status })),
          })),
          riderCount,
          subscribedCount,
          runsToday: runsOn(route.days, today),
          today: run
            ? {
                startedAt: run.startedAt,
                finishedAt: run.finishedAt,
                boarded: run.events.filter((event) => event.type === BusEventType.BOARD).length,
                alighted: run.events.filter((event) => event.type === BusEventType.ALIGHT).length,
                onBoard: stillOnBoard(run.events).length,
              }
            : null,
        };
      }),
    };
  }

  async createVehicle(userId: string, academyId: string, dto: VehicleDto) {
    await this.assertAcademy(userId, academyId);
    const pin = String(randomInt(0, 10000)).padStart(4, '0');
    const vehicle = await this.prisma.vehicle.create({
      data: { academyId, name: dto.name.trim(), note: dto.note?.trim() || null, guideToken: newToken(), guidePinHash: hashPin(pin) },
    });
    return { id: vehicle.id, name: vehicle.name, guideUrl: `${this.webBase()}/shuttle/${vehicle.guideToken}`, pin };
  }

  async updateVehicle(userId: string, vehicleId: string, dto: VehicleDto) {
    await this.ownedVehicle(userId, vehicleId);
    return this.prisma.vehicle.update({ where: { id: vehicleId }, data: { name: dto.name.trim(), note: dto.note?.trim() || null }, select: { id: true, name: true, note: true } });
  }

  /** 링크와 PIN을 새로 만든다(예전 링크·PIN으로는 들어올 수 없다). PIN은 이때만 보여 준다 */
  async resetGuideAccess(userId: string, vehicleId: string) {
    await this.ownedVehicle(userId, vehicleId);
    const pin = String(randomInt(0, 10000)).padStart(4, '0');
    const vehicle = await this.prisma.vehicle.update({ where: { id: vehicleId }, data: { guideToken: newToken(), guidePinHash: hashPin(pin) } });
    return { guideUrl: `${this.webBase()}/shuttle/${vehicle.guideToken}`, pin };
  }

  async removeVehicle(userId: string, vehicleId: string) {
    await this.ownedVehicle(userId, vehicleId);
    await this.prisma.vehicle.delete({ where: { id: vehicleId } });
    return { ok: true };
  }

  private async validateRoute(academyId: string, dto: BusRouteDto) {
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: dto.vehicleId, academyId } });
    if (!vehicle) throw new BadRequestException('해당 학원의 차량이 아니에요.');
    if (dto.days.length === 0) throw new BadRequestException('운행 요일을 하나 이상 골라 주세요.');
    if (dto.stops.length === 0) throw new BadRequestException('정류장을 하나 이상 넣어 주세요.');
    const ids = dto.stops.flatMap((stop) => stop.studentIds);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('한 원생은 노선에서 한 정류장만 고를 수 있어요.');
    const owned = await this.prisma.rosterStudent.count({ where: { academyId, id: { in: ids } } });
    if (owned !== ids.length) throw new BadRequestException('이 학원 원생이 아닌 아이가 있어요.');
  }

  private async writeStops(routeId: string, dto: BusRouteDto) {
    await this.prisma.busStop.deleteMany({ where: { routeId } });
    for (const [index, stop] of dto.stops.entries()) {
      await this.prisma.busStop.create({
        data: {
          routeId,
          order: index,
          name: stop.name.trim(),
          time: stop.time ?? null,
          riders: { create: stop.studentIds.map((studentId) => ({ routeId, studentId })) },
        },
      });
    }
  }

  async createRoute(userId: string, academyId: string, dto: BusRouteDto) {
    await this.assertAcademy(userId, academyId);
    await this.validateRoute(academyId, dto);
    const route = await this.prisma.busRoute.create({
      data: { academyId, vehicleId: dto.vehicleId, name: dto.name.trim(), direction: dto.direction as BusDirection, days: dto.days, departTime: dto.departTime },
    });
    await this.writeStops(route.id, dto);
    return { id: route.id };
  }

  /** 노선 고치기(정류장·원생은 통째로 바꾼다. 오늘 기록은 그대로) */
  async updateRoute(userId: string, routeId: string, dto: BusRouteDto) {
    const route = await this.ownedRoute(userId, routeId);
    await this.validateRoute(route.academyId, dto);
    await this.prisma.busRoute.update({
      where: { id: routeId },
      data: { vehicleId: dto.vehicleId, name: dto.name.trim(), direction: dto.direction as BusDirection, days: dto.days, departTime: dto.departTime },
    });
    await this.writeStops(routeId, dto);
    return { id: routeId };
  }

  async removeRoute(userId: string, routeId: string) {
    await this.ownedRoute(userId, routeId);
    await this.prisma.busRoute.delete({ where: { id: routeId } });
    return { ok: true };
  }

  async updateNotify(userId: string, academyId: string, dto: ShuttleNotifyDto) {
    await this.assertAcademy(userId, academyId);
    await this.prisma.academy.update({
      where: { id: academyId },
      data: {
        shuttleNotifyBoard: dto.board,
        shuttleNotifyAlight: dto.alight,
        shuttleNotifyArriving: dto.arriving,
        ...(dto.kakaoFallback === undefined ? {} : { shuttleKakaoFallback: dto.kakaoFallback }),
      },
    });
    return dto;
  }

  /**
   * 차량 알림 켜기 안내(알림톡, 승인 전·실패 시 문자). 노선을 타는 재원생 중 알림을 켜지 않은 학부모에게.
   * 기본은 안내를 받은 적 없는 학부모만, resend면 알림 안 켠 학부모 모두.
   */
  async sendSetupGuide(userId: string, academyId: string, resend = false) {
    await this.assertAcademy(userId, academyId);
    const academy = await this.prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { name: true } });
    const students = await this.prisma.rosterStudent.findMany({
      where: {
        academyId,
        status: RosterStudentStatus.ACTIVE,
        busRiders: { some: {} },
        pushSubscriptions: { none: {} },
        ...(resend ? {} : { shuttleGuideSentAt: null }),
      },
      select: { id: true, name: true, parentPhone: true, shuttleToken: true },
      orderBy: { name: 'asc' },
    });
    const items: DispatchItem[] = [];
    const skipped: string[] = [];
    for (const student of students) {
      const to = normalizePhone(student.parentPhone);
      if (!to) {
        skipped.push(student.name);
        continue;
      }
      const token = student.shuttleToken ?? (await this.ensureShuttleToken(student.id));
      items.push({
        kind: MessageKind.SHUTTLE,
        studentId: student.id,
        message: { to, ...this.messaging.compose(shuttleSetupMessage({ academyName: academy.name, studentName: student.name, url: `${this.webBase()}/r/${token}` })) },
      });
    }
    const outcomes = await this.messaging.dispatch(academyId, items);
    const sentIds = outcomes.filter((outcome) => outcome.ok).map((outcome) => outcome.item.studentId!);
    if (sentIds.length) await this.prisma.rosterStudent.updateMany({ where: { id: { in: sentIds } }, data: { shuttleGuideSentAt: new Date() } });
    const nameOf = new Map(students.map((student) => [student.id, student.name]));
    return {
      sent: sentIds.map((id) => nameOf.get(id)!),
      failed: outcomes.filter((outcome) => !outcome.ok).map((outcome) => nameOf.get(outcome.item.studentId!)!),
      skipped,
    };
  }

  private async ensureShuttleToken(studentId: string) {
    const token = newToken();
    await this.prisma.rosterStudent.update({ where: { id: studentId }, data: { shuttleToken: token } });
    return token;
  }

  /** 학부모 차량 알림 링크(없으면 만든다) */
  async studentLink(userId: string, studentId: string) {
    const student = await this.prisma.rosterStudent.findUnique({ where: { id: studentId }, include: { academy: { select: { ownerId: true } } } });
    if (!student) throw new NotFoundException('원생을 찾을 수 없습니다.');
    await this.access.assert(userId, student.academyId, 'MANAGER');
    let token = student.shuttleToken;
    if (!token) {
      token = newToken();
      await this.prisma.rosterStudent.update({ where: { id: studentId }, data: { shuttleToken: token } });
    }
    const subscriptions = await this.prisma.pushSubscription.count({ where: { studentId } });
    return { url: `${this.webBase()}/r/${token}`, subscribed: subscriptions > 0 };
  }

  // ─── 인솔 교사(링크 + PIN) ───

  private sign(payload: Record<string, unknown>) {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${createHmac('sha256', this.secret()).update(body).digest('base64url')}`;
  }

  private async guideVehicle(guideToken: string, session?: string) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { guideToken }, include: { academy: { select: { id: true, name: true } } } });
    if (!vehicle) throw new NotFoundException('운행 링크를 찾을 수 없어요. 학원에 새 링크를 받아 주세요.');
    if (session !== undefined) {
      const [body, sig] = (session ?? '').split('.');
      const expected = body ? createHmac('sha256', this.secret()).update(body).digest('base64url') : '';
      const valid = Boolean(body && sig) && expected.length === sig.length && timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
      const payload = valid ? JSON.parse(Buffer.from(body, 'base64url').toString()) : null;
      if (!payload || payload.v !== vehicle.id || payload.t !== guideToken || payload.exp < Date.now()) {
        throw new UnauthorizedException('PIN을 다시 넣어 주세요.');
      }
    }
    return vehicle;
  }

  async guideSession(guideToken: string, pin: string) {
    const vehicle = await this.guideVehicle(guideToken);
    if (!checkPin(pin, vehicle.guidePinHash)) throw new UnauthorizedException('PIN이 맞지 않아요.');
    return {
      session: this.sign({ v: vehicle.id, t: guideToken, exp: Date.now() + SESSION_TTL }),
      vehicle: { name: vehicle.name },
      academy: { name: vehicle.academy.name },
    };
  }

  /** 오늘 이 차량이 도는 노선과 정류장별 원생(휴강·휴원 표시), 운행 기록 */
  async guideToday(guideToken: string, session: string) {
    const vehicle = await this.guideVehicle(guideToken, session);
    const today = kstToday();
    const routes = await this.prisma.busRoute.findMany({
      where: { vehicleId: vehicle.id },
      orderBy: { departTime: 'asc' },
      include: {
        stops: {
          orderBy: { order: 'asc' },
          include: { riders: { include: { student: { select: { id: true, name: true, status: true, classId: true, parentName: true } } } } },
        },
        runs: { where: { date: today }, include: { events: { orderBy: { at: 'asc' } } } },
      },
    });
    const cancelled = new Set(
      (await this.prisma.classChange.findMany({ where: { academyId: vehicle.academyId, date: today, type: ClassChangeType.CANCEL }, select: { classId: true } })).map(
        (change) => change.classId,
      ),
    );
    return {
      date: today,
      vehicle: { name: vehicle.name },
      academy: { name: vehicle.academy.name },
      routes: routes
        .filter((route) => runsOn(route.days, today))
        .map(({ runs, stops, ...route }) => {
          const run = runs[0] ?? null;
          return {
            id: route.id,
            name: route.name,
            direction: route.direction,
            departTime: route.departTime,
            run: run ? { id: run.id, startedAt: run.startedAt, finishedAt: run.finishedAt, events: run.events } : null,
            stops: stops.map((stop) => ({
              id: stop.id,
              name: stop.name,
              time: stop.time,
              riders: stop.riders.map((rider) => ({
                studentId: rider.student.id,
                name: rider.student.name,
                // 그날 반이 휴강이거나 휴원·퇴원이면 태우지 않는다
                skipReason:
                  rider.student.status !== RosterStudentStatus.ACTIVE
                    ? '휴원'
                    : rider.student.classId && cancelled.has(rider.student.classId)
                      ? '휴강'
                      : null,
              })),
            })),
          };
        }),
    };
  }

  private async guideRun(guideToken: string, session: string, runId: string) {
    const vehicle = await this.guideVehicle(guideToken, session);
    const run = await this.prisma.busRun.findUnique({
      where: { id: runId },
      include: { route: { include: { stops: { orderBy: { order: 'asc' }, include: { riders: true } } } }, events: true },
    });
    if (!run || run.route.vehicleId !== vehicle.id) throw new NotFoundException('운행을 찾을 수 없어요.');
    return { vehicle, run };
  }

  async startRun(guideToken: string, session: string, routeId: string) {
    const vehicle = await this.guideVehicle(guideToken, session);
    const route = await this.prisma.busRoute.findUnique({ where: { id: routeId } });
    if (!route || route.vehicleId !== vehicle.id) throw new NotFoundException('노선을 찾을 수 없어요.');
    const date = kstToday();
    return this.prisma.busRun.upsert({ where: { routeId_date: { routeId, date } }, create: { routeId, date }, update: {} });
  }

  /** 탔어요·안 탔어요·내렸어요·곧 도착 기록 + 학부모 웹 푸시 */
  async recordEvent(guideToken: string, session: string, runId: string, dto: BusEventDto) {
    const { vehicle, run } = await this.guideRun(guideToken, session, runId);
    if (run.finishedAt) throw new BadRequestException('끝난 운행이에요.');
    const type = dto.type as BusEventType;
    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: vehicle.academyId },
      select: { name: true, shuttleNotifyBoard: true, shuttleNotifyAlight: true, shuttleNotifyArriving: true, shuttleKakaoFallback: true },
    });

    // 알릴 원생: 곧 도착은 그 정류장 원생 모두, 나머지는 한 명
    let targets: Array<{ studentId: string; stopId: string }>;
    if (type === BusEventType.ARRIVING) {
      const stop = run.route.stops.find((item) => item.id === dto.stopId);
      if (!stop) throw new BadRequestException('정류장을 골라 주세요.');
      targets = stop.riders.map((rider) => ({ studentId: rider.studentId, stopId: stop.id }));
    } else {
      const rider = run.route.stops.flatMap((stop) => stop.riders).find((item) => item.studentId === dto.studentId);
      if (!rider) throw new BadRequestException('이 노선을 타는 원생이 아니에요.');
      targets = [{ studentId: rider.studentId, stopId: rider.stopId }];
    }

    const notifyOn =
      type === BusEventType.ARRIVING ? academy.shuttleNotifyArriving : type === BusEventType.ALIGHT ? academy.shuttleNotifyAlight : academy.shuttleNotifyBoard;
    const at = new Date();
    const results: Array<{ id: string; studentId: string | null; pushSent: number; kakaoSent?: number }> = [];
    if (type === BusEventType.ARRIVING) {
      // 같은 운행에서 이 정류장 ‘곧 도착’을 이미 눌렀으면 카톡은 다시 보내지 않는다(웹 푸시는 다시 간다)
      const alreadyArrived = run.events.some((item) => item.type === BusEventType.ARRIVING && item.stopId === dto.stopId);
      const event = await this.prisma.busEvent.create({ data: { runId, type, stopId: dto.stopId, at } });
      let pushSent = 0;
      const missed: Array<{ studentId: string; stopId: string }> = [];
      if (notifyOn) {
        for (const target of targets) {
          const sent = await this.pushEvent(academy.name, vehicle.name, run.route.direction, type, target, run.route.stops, at);
          pushSent += sent;
          if (!sent) missed.push(target);
        }
        await this.prisma.busEvent.update({ where: { id: event.id }, data: { pushSent } });
      }
      const kakaoSent =
        notifyOn && academy.shuttleKakaoFallback && !alreadyArrived && missed.length
          ? await this.kakaoArriving(vehicle.academyId, academy.name, vehicle.name, run.route.direction, missed, run.route.stops, at)
          : 0;
      results.push({ id: event.id, studentId: null, pushSent, kakaoSent });
    } else {
      const target = targets[0];
      const event = await this.prisma.busEvent.create({ data: { runId, type, studentId: target.studentId, stopId: target.stopId, at } });
      const pushSent = notifyOn ? await this.pushEvent(academy.name, vehicle.name, run.route.direction, type, target, run.route.stops, at) : 0;
      if (pushSent) await this.prisma.busEvent.update({ where: { id: event.id }, data: { pushSent } });
      results.push({ id: event.id, studentId: target.studentId, pushSent });
    }
    return { events: results };
  }

  private async pushEvent(
    academyName: string,
    vehicleName: string,
    direction: BusDirection,
    type: BusEventType,
    target: { studentId: string; stopId: string },
    stops: Array<{ id: string; name: string }>,
    at: Date,
  ) {
    const student = await this.prisma.rosterStudent.findUnique({ where: { id: target.studentId }, select: { name: true, shuttleToken: true } });
    if (!student) return 0;
    const text = busPushText({
      academyName,
      studentName: student.name,
      vehicleName,
      direction,
      type,
      stopName: stops.find((stop) => stop.id === target.stopId)?.name ?? null,
      at,
    });
    return this.push.sendToStudent(target.studentId, {
      ...text,
      url: student.shuttleToken ? `/r/${student.shuttleToken}` : '/',
      tag: `bus-${target.studentId}`,
    });
  }

  /** 웹 푸시를 받지 못한 학부모에게 ‘곧 도착’ 알림톡(문자 대체 없음). 승인된 템플릿이 없으면 보내지 않는다 */
  private async kakaoArriving(
    academyId: string,
    academyName: string,
    vehicleName: string,
    direction: BusDirection,
    targets: Array<{ studentId: string; stopId: string }>,
    stops: Array<{ id: string; name: string }>,
    at: Date,
  ) {
    const students = await this.prisma.rosterStudent.findMany({
      where: { id: { in: targets.map((target) => target.studentId) }, status: RosterStudentStatus.ACTIVE },
      select: { id: true, name: true, parentPhone: true, shuttleToken: true },
    });
    const items: DispatchItem[] = [];
    for (const student of students) {
      const to = normalizePhone(student.parentPhone);
      if (!to) continue;
      const stopId = targets.find((target) => target.studentId === student.id)!.stopId;
      const token = student.shuttleToken ?? (await this.ensureShuttleToken(student.id));
      const composed = this.messaging.composeAlimtalkOnly(
        shuttleArrivingMessage({
          academyName,
          studentName: student.name,
          direction,
          stopName: stops.find((stop) => stop.id === stopId)?.name ?? '정류장',
          vehicleName,
          time: clockLabel(at),
          url: `${this.webBase()}/r/${token}`,
        }),
      );
      if (composed) items.push({ kind: MessageKind.SHUTTLE, studentId: student.id, message: { to, ...composed } });
    }
    if (!items.length) return 0;
    const outcomes = await this.messaging.dispatch(academyId, items);
    return outcomes.filter((outcome) => outcome.ok).length;
  }

  /** 잘못 누른 기록 되돌리기(운행 중에만). 이미 간 알림은 되돌릴 수 없다 */
  async undoEvent(guideToken: string, session: string, runId: string, eventId: string) {
    const { run } = await this.guideRun(guideToken, session, runId);
    if (run.finishedAt) throw new BadRequestException('끝난 운행이에요.');
    const event = run.events.find((item) => item.id === eventId);
    if (!event) throw new NotFoundException('기록을 찾을 수 없어요.');
    await this.prisma.busEvent.delete({ where: { id: eventId } });
    return { ok: true, pushSent: event.pushSent };
  }

  /** 운행 끝: 등원은 탄 아이를 모두 학원 도착으로 내릴 수 있다. 안 내린 아이가 있으면 확인을 받는다 */
  async finishRun(guideToken: string, session: string, runId: string, dto: BusFinishDto) {
    const { run } = await this.guideRun(guideToken, session, runId);
    if (run.finishedAt) return { finished: true, onBoard: [] as string[] };
    if (dto.alightAll && run.route.direction === BusDirection.PICKUP) {
      for (const studentId of stillOnBoard(run.events)) {
        await this.recordEvent(guideToken, session, runId, { type: 'ALIGHT', studentId });
      }
    }
    const events = await this.prisma.busEvent.findMany({ where: { runId } });
    const onBoardIds = stillOnBoard(events);
    if (onBoardIds.length && !dto.force) {
      const names = await this.prisma.rosterStudent.findMany({ where: { id: { in: onBoardIds } }, select: { name: true } });
      return { finished: false, onBoard: names.map((item) => item.name) };
    }
    await this.prisma.busRun.update({ where: { id: runId }, data: { finishedAt: new Date() } });
    await this.prisma.busEvent.create({ data: { runId, type: BusEventType.FINISH } });
    return { finished: true, onBoard: [] as string[] };
  }

  // ─── 학부모(/r/[shuttleToken]) ───

  private async rider(token: string) {
    const student = await this.prisma.rosterStudent.findUnique({
      where: { shuttleToken: token },
      select: { id: true, name: true, academy: { select: { name: true, phone: true } } },
    });
    if (!student) throw new NotFoundException('차량 알림 링크를 찾을 수 없어요. 학원에 문의해 주세요.');
    return student;
  }

  async rideStatus(token: string) {
    const student = await this.rider(token);
    const today = kstToday();
    const riders = await this.prisma.busRider.findMany({
      where: { studentId: student.id },
      include: {
        stop: { select: { name: true, time: true } },
        route: { include: { vehicle: { select: { name: true } }, runs: { where: { date: today }, include: { events: { where: { OR: [{ studentId: student.id }, { type: BusEventType.ARRIVING }] }, orderBy: { at: 'asc' } } } } } },
      },
    });
    const subscribed = await this.prisma.pushSubscription.count({ where: { studentId: student.id } });
    return {
      academy: student.academy,
      studentName: student.name,
      pushPublicKey: this.push.publicKey(),
      subscribedDevices: subscribed,
      routes: riders
        .sort((a, b) => a.route.departTime.localeCompare(b.route.departTime))
        .map((rider) => {
          const run = rider.route.runs[0] ?? null;
          return {
            name: rider.route.name,
            direction: rider.route.direction,
            vehicleName: rider.route.vehicle.name,
            days: rider.route.days,
            departTime: rider.route.departTime,
            stopName: rider.stop.name,
            stopTime: rider.stop.time,
            runsToday: runsOn(rider.route.days, today),
            today: run
              ? {
                  startedAt: run.startedAt,
                  finishedAt: run.finishedAt,
                  // 내 아이 기록 + 내 정류장 ‘곧 도착’만
                  events: run.events
                    .filter((event) => event.studentId === student.id || event.stopId === rider.stopId)
                    .map((event) => ({ type: event.type, at: event.at })),
                }
              : null,
          };
        }),
    };
  }

  async subscribe(token: string, dto: PushSubscribeDto) {
    const student = await this.rider(token);
    if (!this.push.publicKey()) throw new BadRequestException('지금은 알림을 받을 수 없어요.');
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: { studentId: student.id, endpoint: dto.endpoint, p256dh: dto.keys.p256dh, auth: dto.keys.auth },
      update: { studentId: student.id, p256dh: dto.keys.p256dh, auth: dto.keys.auth },
    });
    return { subscribed: true };
  }

  async unsubscribe(token: string, endpoint: string) {
    const student = await this.rider(token);
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, studentId: student.id } });
    return { subscribed: false };
  }

  /** 알림 시험(이 링크의 기기 모두에게) */
  async testPush(token: string) {
    const student = await this.rider(token);
    const sent = await this.push.sendToStudent(student.id, {
      title: `[${student.academy.name}] 차량 알림`,
      body: `${student.name} 학생 차량 알림이 이 휴대폰으로 와요.`,
      url: `/r/${token}`,
      tag: 'bus-test',
    });
    return { sent };
  }
}
