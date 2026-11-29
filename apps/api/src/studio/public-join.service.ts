import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClassStatus, WaitlistSource, WaitlistStatus } from '@prisma/client';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AcademyAccessService } from './academy-access.service';
import { normalizePhone } from '../messaging/messaging.types';
import { JoinApplyDto, JoinKakaoDto, JoinSettingsDto } from './dto/studio.dto';
import { slotLabel } from './seats';
import { WaitlistService } from './waitlist.service';

/** 공개 대기 신청 동의 문구 버전. 문구를 바꾸면 날짜를 올리고 웹 신청 화면 문구도 함께 고친다 */
export const JOIN_CONSENT_VERSION = '2026-11-29';

const DAY = 24 * 60 * 60 * 1000;
const TOKEN_TTL = 30 * 60 * 1000;
/** 한 카카오 계정(또는 번호)이 한 학원에 둘 수 있는 대기 수, 한 학원에 하루 신청 횟수 */
const MAX_ACTIVE_PER_APPLICANT = 10;
const MAX_SUBMISSIONS_PER_DAY = 3;
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const scheduleSelect = { select: { dayOfWeek: true, startTime: true }, orderBy: { startTime: 'asc' } } as const;

/**
 * 학부모가 링크·QR로 직접 대기 신청(대기자 C단계).
 * - 본인 확인은 카카오 로그인(무료). 에듀픽 회원은 만들지 않고, 카카오 회원번호만 중복·장난 신청 막기에 쓴다.
 * - 카카오 로그인이 설정되지 않은 서버에서는 확인 없이 받고 ‘카카오 미확인’으로 표시한다.
 * - 접수 확인 메시지는 보내지 않는다(비용 0원). 완료 화면과 ‘내 대기 확인’ 링크로 알려 준다.
 */
@Injectable()
export class PublicJoinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AcademyAccessService,
    private readonly config: ConfigService,
    private readonly waitlist: WaitlistService,
  ) {}

  private kakaoConfigured() {
    return Boolean(this.config.get<string>('KAKAO_REST_API_KEY'));
  }

  private secret() {
    return this.config.get<string>('JWT_SECRET') ?? 'edupick-dev-secret';
  }

  private sign(payload: Record<string, unknown>) {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = createHmac('sha256', this.secret()).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  private verify(token: string | undefined): { k: string; n: string | null; c: string; exp: number } | null {
    if (!token) return null;
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = createHmac('sha256', this.secret()).update(body).digest('base64url');
    if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
      return payload;
    } catch {
      return null;
    }
  }

  private newCode() {
    const bytes = randomBytes(8);
    return [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
  }

  private async loadJoinAcademy(code: string) {
    const academy = await this.prisma.academy.findUnique({
      where: { joinCode: code.toLowerCase() },
      select: { id: true, name: true, phone: true, description: true, joinEnabled: true, joinShowWaitCount: true, joinRequireKakao: true, ownerId: true },
    });
    if (!academy || !academy.joinEnabled) throw new NotFoundException('대기 신청을 받지 않는 학원이에요. 학원에 문의해 주세요.');
    return academy;
  }

  // ─── 학부모(로그인 없음) ───

  /** 신청 화면: 학원 정보와 신청 받는 타임(빈자리 있음/대기) */
  async page(code: string) {
    const academy = await this.loadJoinAcademy(code);
    const slots = await this.waitlist.slotsForAcademy(academy.id);
    const open = await this.prisma.class.findMany({
      where: { academyId: academy.id, joinOpen: true, status: { not: ClassStatus.CLOSED } },
      select: { id: true, ageGroup: true },
    });
    const ageOf = new Map(open.map((klass) => [klass.id, klass.ageGroup]));
    return {
      academy: { name: academy.name, phone: academy.phone, description: academy.description },
      classes: slots
        .filter((slot) => ageOf.has(slot.classId))
        .map((slot) => ({
          classId: slot.classId,
          label: slot.label,
          ageGroup: ageOf.get(slot.classId) ?? null,
          hasOpenSeat: slot.openSeats > 0,
          waitingCount: academy.joinShowWaitCount ? slot.waitingCount : null,
        })),
      requireKakao: academy.joinRequireKakao && this.kakaoConfigured(),
      kakaoAvailable: this.kakaoConfigured(),
      consentVersion: JOIN_CONSENT_VERSION,
    };
  }

  /** 카카오 인가 코드 → 신청용 확인 토큰(30분). 에듀픽 회원은 만들지 않는다 */
  async kakao(code: string, dto: JoinKakaoDto) {
    const academy = await this.loadJoinAcademy(code);
    const clientId = this.config.get<string>('KAKAO_REST_API_KEY');
    if (!clientId) throw new BadRequestException('카카오 확인을 쓸 수 없어요. 확인 없이 신청해 주세요.');
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, redirect_uri: dto.redirectUri, code: dto.code });
    const secret = this.config.get<string>('KAKAO_CLIENT_SECRET');
    if (secret) body.set('client_secret', secret);
    const tokenRes = await fetch('https://kauth.kakao.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body,
    }).catch(() => null);
    const tokenJson = tokenRes && tokenRes.ok ? ((await tokenRes.json()) as { access_token?: string }) : null;
    if (!tokenJson?.access_token) throw new UnauthorizedException('카카오 확인에 실패했어요. 다시 시도해 주세요.');
    const meRes = await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: `Bearer ${tokenJson.access_token}` } }).catch(() => null);
    const me = meRes && meRes.ok ? ((await meRes.json()) as { id?: number; kakao_account?: { profile?: { nickname?: string } } }) : null;
    if (!me?.id) throw new UnauthorizedException('카카오 확인에 실패했어요. 다시 시도해 주세요.');
    const nickname = me.kakao_account?.profile?.nickname ?? null;
    return {
      applicantToken: this.sign({ k: String(me.id), n: nickname, c: code.toLowerCase(), exp: Date.now() + TOKEN_TTL, a: academy.id }),
      nickname,
    };
  }

  /** 신청 접수. 같은 아이·번호·타임은 한 번만, 계정(또는 번호)별로 한 학원에 하루 3번·대기 10개까지 */
  async apply(code: string, dto: JoinApplyDto) {
    const academy = await this.loadJoinAcademy(code);
    // 사람에게 보이지 않는 빈칸에 값이 있으면 봇: 접수한 척하고 저장하지 않는다
    if (dto.website?.trim()) return { statusToken: null, results: [] };
    if (!dto.agree) throw new BadRequestException('개인정보 수집·이용에 동의해 주세요.');
    const phone = normalizePhone(dto.parentPhone);
    if (!phone) throw new BadRequestException('휴대폰 번호 형식이 올바르지 않습니다.');
    const year = new Date().getFullYear();
    if (dto.birthYear && (dto.birthYear < year - 20 || dto.birthYear > year)) throw new BadRequestException('출생연도를 확인해 주세요.');

    const applicant = this.verify(dto.applicantToken);
    if (dto.applicantToken && (!applicant || applicant.c !== code.toLowerCase())) {
      throw new UnauthorizedException('카카오 확인 시간이 지났어요. 다시 확인해 주세요.');
    }
    const requireKakao = academy.joinRequireKakao && this.kakaoConfigured();
    if (requireKakao && !applicant) throw new BadRequestException('카카오로 확인한 뒤 신청해 주세요.');

    const ids = [...new Set(dto.classIds)];
    const classes = await this.prisma.class.findMany({
      where: { id: { in: ids }, academyId: academy.id, joinOpen: true, status: { not: ClassStatus.CLOSED } },
      select: { id: true, name: true, schedules: scheduleSelect },
    });
    if (classes.length !== ids.length || ids.length === 0) throw new BadRequestException('신청할 수 없는 타임이 있어요. 화면을 새로 고쳐 주세요.');

    // 장난·대량 신청 막기: 카카오 계정(없으면 번호) 기준
    const who = applicant ? { applicantKakaoId: applicant.k } : { parentPhone: phone };
    const [activeCount, recent] = await Promise.all([
      this.prisma.waitlistEntry.count({
        where: { academyId: academy.id, source: WaitlistSource.PUBLIC, status: { in: [WaitlistStatus.WAITING, WaitlistStatus.ACCEPTED] }, ...who },
      }),
      this.prisma.waitlistEntry.findMany({
        where: { academyId: academy.id, source: WaitlistSource.PUBLIC, createdAt: { gte: new Date(Date.now() - DAY) }, ...who },
        select: { statusToken: true },
        distinct: ['statusToken'],
      }),
    ]);
    if (recent.length >= MAX_SUBMISSIONS_PER_DAY) throw new BadRequestException('오늘은 신청을 더 받을 수 없어요. 내일 다시 신청하거나 학원에 문의해 주세요.');
    if (activeCount + ids.length > MAX_ACTIVE_PER_APPLICANT) throw new BadRequestException('대기 신청이 너무 많아요. 학원에 문의해 주세요.');

    const childName = dto.childName.trim();
    const statusToken = randomBytes(18).toString('base64url');
    const now = new Date();
    const results: Array<{ classId: string; label: string; status: 'CREATED' | 'ALREADY'; position: number | null }> = [];
    for (const klass of classes) {
      const label = slotLabel(klass.name, klass.schedules);
      const duplicate = await this.prisma.waitlistEntry.findFirst({
        where: { classId: klass.id, childName, parentPhone: phone, status: { in: [WaitlistStatus.WAITING, WaitlistStatus.ACCEPTED] } },
      });
      if (duplicate) {
        results.push({ classId: klass.id, label, status: 'ALREADY', position: await this.positionOf(duplicate.id, klass.id) });
        continue;
      }
      const entry = await this.prisma.waitlistEntry.create({
        data: {
          academyId: academy.id,
          classId: klass.id,
          childName,
          parentName: dto.parentName.trim(),
          parentPhone: phone,
          birthYear: dto.birthYear ?? null,
          note: dto.note?.trim() || null,
          source: WaitlistSource.PUBLIC,
          consentAt: now,
          consentVersion: JOIN_CONSENT_VERSION,
          statusToken,
          applicantKakaoId: applicant?.k ?? null,
          kakaoVerified: Boolean(applicant),
        },
      });
      results.push({ classId: klass.id, label, status: 'CREATED', position: await this.positionOf(entry.id, klass.id) });
    }
    const created = results.some((item) => item.status === 'CREATED');
    return { statusToken: created ? statusToken : null, results };
  }

  private async positionOf(entryId: string, classId: string) {
    const list = await this.prisma.waitlistEntry.findMany({
      where: { classId, status: WaitlistStatus.WAITING },
      orderBy: [{ sortAt: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    const index = list.findIndex((item) => item.id === entryId);
    return index >= 0 ? index + 1 : null;
  }

  /** 내 대기 확인: 타임별 순번·상태, 와 있는 빈자리 안내 */
  async status(token: string) {
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { statusToken: token, source: WaitlistSource.PUBLIC },
      orderBy: { createdAt: 'asc' },
      include: {
        academy: { select: { name: true, phone: true } },
        class: { select: { name: true, schedules: scheduleSelect } },
        recipients: {
          where: { offer: { status: 'OPEN' }, response: null, sentAt: { not: null } },
          select: { token: true, expiresAt: true, offer: { select: { expiresAt: true, mode: true } } },
          take: 1,
        },
      },
    });
    if (entries.length === 0) throw new NotFoundException('대기 신청을 찾을 수 없어요.');
    const now = new Date();
    return {
      academy: entries[0].academy,
      childName: entries[0].childName,
      entries: await Promise.all(
        entries.map(async (entry) => {
          const offer = entry.recipients.find((r) => (r.expiresAt ?? r.offer.expiresAt) > now) ?? null;
          return {
            id: entry.id,
            label: slotLabel(entry.class.name, entry.class.schedules),
            status: entry.status,
            position: entry.status === WaitlistStatus.WAITING ? await this.positionOf(entry.id, entry.classId) : null,
            createdAt: entry.createdAt,
            offerToken: offer?.token ?? null,
          };
        }),
      ),
    };
  }

  async cancel(token: string, entryId: string) {
    const entry = await this.prisma.waitlistEntry.findFirst({ where: { id: entryId, statusToken: token, source: WaitlistSource.PUBLIC } });
    if (!entry) throw new NotFoundException('대기 신청을 찾을 수 없어요.');
    if (entry.status === WaitlistStatus.WAITING) {
      await this.prisma.waitlistEntry.update({ where: { id: entryId }, data: { status: WaitlistStatus.CANCELLED } });
    }
    return this.status(token);
  }

  // ─── 강사 ───

  private async assertOwner(userId: string, academyId: string) {
    const academy = await this.prisma.academy.findUnique({
      where: { id: academyId },
      select: { id: true, ownerId: true, joinCode: true, joinEnabled: true, joinShowWaitCount: true, joinRequireKakao: true },
    });
    if (!academy) throw new NotFoundException('학원을 찾을 수 없습니다.');
    await this.access.assert(userId, academyId, 'MANAGER');
    return academy;
  }

  async settings(userId: string, academyId: string) {
    const academy = await this.assertOwner(userId, academyId);
    const classes = await this.prisma.class.findMany({
      where: { academyId, status: { not: ClassStatus.CLOSED } },
      select: { id: true, name: true, joinOpen: true, schedules: scheduleSelect },
      orderBy: { createdAt: 'asc' },
    });
    return {
      enabled: academy.joinEnabled,
      code: academy.joinCode,
      showWaitCount: academy.joinShowWaitCount,
      requireKakao: academy.joinRequireKakao,
      kakaoAvailable: this.kakaoConfigured(),
      classes: classes.map((klass) => ({ classId: klass.id, label: slotLabel(klass.name, klass.schedules), joinOpen: klass.joinOpen })),
    };
  }

  async updateSettings(userId: string, academyId: string, dto: JoinSettingsDto) {
    const academy = await this.assertOwner(userId, academyId);
    // 처음 켜거나 ‘링크 새로 만들기’면 코드를 만든다(겹치면 다시)
    let joinCode = academy.joinCode;
    if ((dto.enabled && !joinCode) || dto.regenerate) {
      for (let i = 0; i < 5; i++) {
        const candidate = this.newCode();
        if (!(await this.prisma.academy.findUnique({ where: { joinCode: candidate }, select: { id: true } }))) {
          joinCode = candidate;
          break;
        }
      }
    }
    await this.prisma.academy.update({
      where: { id: academyId },
      data: {
        joinCode,
        joinEnabled: dto.enabled,
        joinShowWaitCount: dto.showWaitCount,
        joinRequireKakao: dto.requireKakao,
      },
    });
    if (dto.openClassIds) {
      const open = new Set(dto.openClassIds);
      const classes = await this.prisma.class.findMany({ where: { academyId }, select: { id: true } });
      await this.prisma.$transaction(
        classes.map((klass) => this.prisma.class.update({ where: { id: klass.id }, data: { joinOpen: open.has(klass.id) } })),
      );
    }
    return this.settings(userId, academyId);
  }
}
