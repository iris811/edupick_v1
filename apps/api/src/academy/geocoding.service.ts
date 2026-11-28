import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface Coordinates {
  lat: number;
  lng: number;
}

/** 주소로 위치를 찾지 못했을 때 쓰는 기본 좌표(서울시청). 학원 찾기 기능에서만 쓰인다 */
export const DEFAULT_COORDINATES: Coordinates = { lat: 37.5666, lng: 126.9784 };

const TIMEOUT_MS = 3000;

/**
 * 주소 → 좌표. 카카오 주소 검색을 먼저 쓰고, 안 되면 네이버 지오코딩을 쓴다.
 * 키가 없거나 실패하면 null(저장은 막지 않는다).
 * - KAKAO_REST_API_KEY: 카카오 개발자 콘솔에서 ‘카카오맵(로컬)’ 사용 설정 필요
 * - NAVER_MAP_CLIENT_ID / NAVER_MAP_CLIENT_SECRET: 네이버 클라우드 Maps Geocoding
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  constructor(private readonly config: ConfigService) {}

  get enabled() {
    return Boolean(
      this.config.get<string>('KAKAO_REST_API_KEY') ||
        (this.config.get<string>('NAVER_MAP_CLIENT_ID') && this.config.get<string>('NAVER_MAP_CLIENT_SECRET')),
    );
  }

  async geocode(rawAddress: string): Promise<Coordinates | null> {
    const address = rawAddress.trim();
    if (!address) return null;
    try {
      return (await this.fromKakao(address)) ?? (await this.fromNaver(address));
    } catch (error) {
      this.logger.warn(`주소 좌표 찾기 실패: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  private async fromKakao(address: string): Promise<Coordinates | null> {
    const key = this.config.get<string>('KAKAO_REST_API_KEY');
    if (!key) return null;
    const url = new URL('https://dapi.kakao.com/v2/local/search/address.json');
    url.searchParams.set('query', address);
    const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as { documents?: Array<{ x?: string; y?: string }> };
    return toCoordinates(body.documents?.[0]?.y, body.documents?.[0]?.x);
  }

  private async fromNaver(address: string): Promise<Coordinates | null> {
    const id = this.config.get<string>('NAVER_MAP_CLIENT_ID');
    const secret = this.config.get<string>('NAVER_MAP_CLIENT_SECRET');
    if (!id || !secret) return null;
    const url = new URL('https://maps.apigw.ntruss.com/map-geocode/v2/geocode');
    url.searchParams.set('query', address);
    const res = await fetch(url, {
      headers: { 'x-ncp-apigw-api-key-id': id, 'x-ncp-apigw-api-key': secret },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { addresses?: Array<{ x?: string; y?: string }> };
    return toCoordinates(body.addresses?.[0]?.y, body.addresses?.[0]?.x);
  }
}

function toCoordinates(lat?: string, lng?: string): Coordinates | null {
  const la = Number(lat);
  const ln = Number(lng);
  // 한국 범위 밖이면 잘못 찾은 것으로 본다
  if (!Number.isFinite(la) || !Number.isFinite(ln) || la < 33 || la > 39 || ln < 124 || ln > 132) return null;
  return { lat: la, lng: ln };
}
