import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BusDirection, BusEventType, ClassChangeType, MessageKind, MessageStatus, RosterStudentStatus } from '@prisma/client';
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { DispatchItem, MessagingService } from '../messaging/messaging.service';
import { shuttleMessage } from '../messaging/message-templates';
import { normalizePhone } from '../messaging/messaging.types';
import { AcademyAccessService } from './academy-access.service';
import { BusEventDto, BusFinishDto, BusRouteDto, ShuttleNotifyDto, VehicleDto } from './dto/studio.dto';
import { clockLabel, kstToday, messagesPerRider, notifyKey, runsOn, stillOnBoard } from './bus';
import { assertPlan, planAllows } from './plan';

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
 * 차량(셔틀). **PLUS 요금제 기능**(plan.ts). 차량 위치는 서버로 보내지 않는다.
 * - 강사: 차량·노선(방향·요일·출발 시각·정류장(지도 위치)·탈 원생) 설정, 인솔 교사 링크+PIN, 학부모 현황 링크
 * - 인솔 교사(/shuttle/[guideToken], PIN): 오늘 운행 → 정류장마다 탔어요·안 탔어요·내렸어요, 곧 도착 알리기, 운행 끝(안 내린 아이 경고)
 * - 학부모: 누를 때마다 카카오 알림톡(앱 설치·알림 켜기 없음, 문자 대체 없음). 버튼은 /r/[shuttleToken] 오늘 승하차 현황
 * 그날 반이 휴강이면 그 반 원생은 운행 명단에서 ‘휴강’으로 빠진다.
 */
@Injectable()
export class BusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly config: ConfigService,
    private readonly messaging: MessagingService,
  ) {}

  private webBase() {
    return (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  private secret() {
    return this.config.get<string>('JWT_SECRET') ?? 'edupick-dev-secret';
  }

  // ─── 강사 ───

  private static readonly PLAN_MESSAGE = '차량 기능은 PLUS 요금제에서 쓸 수 있어요.';

  private async assertAcademy(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { id: true, ownerId: true, plan: true } });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    await this.access.assert(userId, academyId, 'MANAGER');
    assertPlan(academy.plan, 'SHUTTLE', BusService.PLAN_MESSAGE);
    return academy;
  }

  private async ownedVehicle(userId: string, vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { academy: { select: { plan: true } } } });
    if (!vehicle) throw new NotFoundException('차량을 찾을 수 없습니다.');
    await this.access.assert(userId, vehicle.academyId, 'MANAGER');
    assertPlan(vehicle.academy.plan, 'SHUTTLE', BusService.PLAN_MESSAGE);
    return vehicle;
  }

  private async ownedRoute(userId: string, routeId: string) {
    const route = await this.prisma.busRoute.findUnique({ where: { id: routeId }, include: { academy: { select: { plan: true } } } });
    if (!route) throw new NotFoundException('노선을 찾을 수 없습니다.');
    await this.access.assert(userId, route.academyId, 'MANAGER');
    assertPlan(route.academy.plan, 'SHUTTLE', BusService.PLAN_MESSAGE);
    return route;
  }

  /** 차량 화면: 알림 설정, 차량, 노선(정류장·지도 위치·원생), 오늘 운행 요약, 이번 달 차량 카톡 건수 */
  async overview(userId: string, academyId: string) {
    await this.assertAcademy(userId, academyId);
    const today = kstToday();
    const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+09:00`);
    const [academy, vehicles, routes, kakaoThisMonth] = await Promise.all([
      this.prisma.academy.findUniqueOrThrow({
        where: { id: academyId },
        select: { lat: true, lng: true, address: true, shuttleNotifyBoard: true, shuttleNotifyAlight: true, shuttleNotifyArriving: true },
      }),
      this.prisma.vehicle.findMany({ where: { academyId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.busRoute.findMany({
        where: { academyId },
        orderBy: [{ departTime: 'asc' }],
        include: {
          stops: {
            orderBy: { order: 'asc' },
            include: { riders: { include: { student: { select: { id: true, name: true, status: true } } } } },
          },
          runs: { where: { date: today }, include: { events: { select: { type: true, studentId: true, at: true } } } },
        },
      }),
      this.prisma.messageLog.count({ where: { academyId, kind: MessageKind.SHUTTLE, status: MessageStatus.SENT, createdAt: { gte: monthStart } } }),
    ]);
    const notify = { board: academy.shuttleNotifyBoard, alight: academy.shuttleNotifyAlight, arriving: academy.shuttleNotifyArriving };
    return {
      notify,
      /** 학원 위치(지도 가운데·출발/도착점) */
      academy: { lat: academy.lat, lng: academy.lng, address: academy.address },
      /** 이번 달 차량 카톡(성공) 건수와, 원생 한 명이 한 번 운행할 때 최대 몇 건인지(켜 둔 알림 기준) */
      kakao: { thisMonth: kakaoThisMonth, perRiderPerRun: messagesPerRider(notify) },
      vehicles: vehicles.map((vehicle) => ({ id: vehicle.id, name: vehicle.name, note: vehicle.note, guideUrl: `${this.webBase()}/shuttle/${vehicle.guideToken}` })),
      routes: routes.map(({ runs, stops, ...route }) => {
        const run = runs[0] ?? null;
        const riderCount = stops.reduce((sum, stop) => sum + stop.riders.filter((rider) => rider.student.status === RosterStudentStatus.ACTIVE).length, 0);
        return {
          ...route,
          stops: stops.map((stop) => ({
            id: stop.id,
            order: stop.order,
            name: stop.name,
            time: stop.time,
            lat: stop.lat,
            lng: stop.lng,
            address: stop.address,
            riders: stop.riders.map((rider) => ({ studentId: rider.student.id, name: rider.student.name, status: rider.student.status })),
          })),
          riderCount,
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
          // 위치는 둘 다 있을 때만
          lat: stop.lat !== undefined && stop.lng !== undefined ? stop.lat : null,
          lng: stop.lat !== undefined && stop.lng !== undefined ? stop.lng : null,
          address: stop.address?.trim() || null,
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
      },
    });
    return dto;
  }

  private async ensureShuttleToken(studentId: string) {
    const token = newToken();
    await this.prisma.rosterStudent.update({ where: { id: studentId }, data: { shuttleToken: token } });
    return token;
  }

  /** 학부모 차량 현황 링크(없으면 만든다). 승하차 카톡 버튼과 같은 화면 */
  async studentLink(userId: string, studentId: string) {
    const student = await this.prisma.rosterStudent.findUnique({ where: { id: studentId }, include: { academy: { select: { plan: true } } } });
    if (!student) throw new NotFoundException('원생을 찾을 수 없습니다.');
    await this.access.assert(userId, student.academyId, 'MANAGER');
    assertPlan(student.academy.plan, 'SHUTTLE', BusService.PLAN_MESSAGE);
    const token = student.shuttleToken ?? (await this.ensureShuttleToken(studentId));
    return { url: `${this.webBase()}/r/${token}` };
  }

  // ─── 인솔 교사(링크 + PIN) ───

  private sign(payload: Record<string, unknown>) {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${createHmac('sha256', this.secret()).update(body).digest('base64url')}`;
  }

  private async guideVehicle(guideToken: string, session?: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { guideToken },
      include: { academy: { select: { id: true, name: true, plan: true, lat: true, lng: true } } },
    });
    if (!vehicle) throw new NotFoundException('운행 링크를 찾을 수 없어요. 학원에 새 링크를 받아 주세요.');
    assertPlan(vehicle.academy.plan, 'SHUTTLE', '이 학원은 지금 차량 운행 화면을 쓰지 않아요. 학원에 확인해 주세요.');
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
      academy: { name: vehicle.academy.name, lat: vehicle.academy.lat, lng: vehicle.academy.lng },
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
              lat: stop.lat,
              lng: stop.lng,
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

  /** 탔어요·안 탔어요·내렸어요·곧 도착 기록 + 학부모 카카오 알림톡 */
  async recordEvent(guideToken: string, session: string, runId: string, dto: BusEventDto) {
    const { vehicle, run } = await this.guideRun(guideToken, session, runId);
    if (run.finishedAt) throw new BadRequestException('끝난 운행이에요.');
    const type = dto.type as BusEventType;
    const academy = await this.prisma.academy.findUniqueOrThrow({
      where: { id: vehicle.academyId },
      select: { name: true, shuttleNotifyBoard: true, shuttleNotifyAlight: true, shuttleNotifyArriving: true },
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

    // 탑승 알림 설정은 ‘안 탔어요’도 함께 켜고 끈다
    const notifyOn =
      type === BusEventType.ARRIVING ? academy.shuttleNotifyArriving : type === BusEventType.ALIGHT ? academy.shuttleNotifyAlight : academy.shuttleNotifyBoard;
    const at = new Date();
    const event = await this.prisma.busEvent.create({
      data: { runId, type, at, stopId: targets[0]?.stopId ?? dto.stopId, studentId: type === BusEventType.ARRIVING ? null : targets[0].studentId },
    });
    const notified = notifyOn
      ? await this.notifyParents({
          academyId: vehicle.academyId,
          academyName: academy.name,
          vehicleName: vehicle.name,
          runId,
          sentKeys: run.notifiedKeys,
          direction: run.route.direction,
          type,
          targets,
          stops: run.route.stops,
          at,
        })
      : 0;
    if (notified) await this.prisma.busEvent.update({ where: { id: event.id }, data: { notified } });
    return { events: [{ id: event.id, studentId: event.studentId, notified }] };
  }

  /**
   * 학부모에게 알림톡(문자 대체 없음). 승인된 템플릿이 없으면 보내지 않는다(테스트 발송기는 기록만).
   * 이 운행에서 이미 보낸 것은 다시 보내지 않는다(notifyKey). 곧 도착은 재원 중이고 그날 휴강이 아닌 원생에게만.
   */
  private async notifyParents(input: {
    academyId: string;
    academyName: string;
    vehicleName: string;
    runId: string;
    sentKeys: string[];
    direction: BusDirection;
    type: BusEventType;
    targets: Array<{ studentId: string; stopId: string }>;
    stops: Array<{ id: string; name: string }>;
    at: Date;
  }) {
    const already = new Set(input.sentKeys);
    const pending = input.targets.filter((target) => !already.has(notifyKey(input.type, target.studentId, target.stopId)));
    if (!pending.length || input.type === BusEventType.FINISH) return 0;
    const students = await this.prisma.rosterStudent.findMany({
      where: { id: { in: pending.map((target) => target.studentId) }, status: RosterStudentStatus.ACTIVE },
      select: { id: true, name: true, parentPhone: true, shuttleToken: true, classId: true },
    });
    let cancelled = new Set<string>();
    if (input.type === BusEventType.ARRIVING) {
      const changes = await this.prisma.classChange.findMany({
        where: { academyId: input.academyId, date: kstToday(input.at), type: ClassChangeType.CANCEL },
        select: { classId: true },
      });
      cancelled = new Set(changes.map((change) => change.classId));
    }
    const items: DispatchItem[] = [];
    const keyOf = new Map<string, string>();
    for (const student of students) {
      if (student.classId && cancelled.has(student.classId)) continue;
      const to = normalizePhone(student.parentPhone);
      if (!to) continue;
      const stopId = pending.find((target) => target.studentId === student.id)!.stopId;
      const token = student.shuttleToken ?? (await this.ensureShuttleToken(student.id));
      const composed = this.messaging.composeAlimtalkOnly(
        shuttleMessage({
          type: input.type as 'BOARD' | 'ALIGHT' | 'SKIP' | 'ARRIVING',
          academyName: input.academyName,
          studentName: student.name,
          direction: input.direction,
          stopName: input.stops.find((stop) => stop.id === stopId)?.name ?? '정류장',
          vehicleName: input.vehicleName,
          time: clockLabel(input.at),
          url: `${this.webBase()}/r/${token}`,
        }),
      );
      if (!composed) continue;
      items.push({ kind: MessageKind.SHUTTLE, studentId: student.id, message: { to, ...composed } });
      keyOf.set(student.id, notifyKey(input.type, student.id, stopId));
    }
    if (!items.length) return 0;
    const outcomes = await this.messaging.dispatch(input.academyId, items);
    const sentKeys = outcomes.filter((outcome) => outcome.ok).map((outcome) => keyOf.get(outcome.item.studentId!)!);
    if (sentKeys.length) await this.prisma.busRun.update({ where: { id: input.runId }, data: { notifiedKeys: { push: sentKeys } } });
    return sentKeys.length;
  }

  /** 잘못 누른 기록 되돌리기(운행 중에만). 이미 간 알림은 되돌릴 수 없다 */
  async undoEvent(guideToken: string, session: string, runId: string, eventId: string) {
    const { run } = await this.guideRun(guideToken, session, runId);
    if (run.finishedAt) throw new BadRequestException('끝난 운행이에요.');
    const event = run.events.find((item) => item.id === eventId);
    if (!event) throw new NotFoundException('기록을 찾을 수 없어요.');
    await this.prisma.busEvent.delete({ where: { id: eventId } });
    return { ok: true, notified: event.notified };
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
      select: { id: true, name: true, academy: { select: { name: true, phone: true, plan: true } } },
    });
    if (!student || !planAllows(student.academy.plan, 'SHUTTLE')) throw new NotFoundException('차량 현황 링크를 찾을 수 없어요. 학원에 문의해 주세요.');
    return student;
  }

  /** 학부모: 오늘 승하차 현황(카톡 버튼으로 들어온다) */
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
    return {
      academy: { name: student.academy.name, phone: student.academy.phone },
      studentName: student.name,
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
}
