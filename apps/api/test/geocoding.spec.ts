import { ConfigService } from '@nestjs/config';
import { GeocodingService } from '../src/academy/geocoding.service';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as unknown as ConfigService;
const json = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

describe('GeocodingService', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('카카오 주소 검색 결과를 좌표로 바꾼다', async () => {
    const fetchMock = jest.fn().mockResolvedValue(json({ documents: [{ x: '127.0243', y: '37.4923' }] }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const service = new GeocodingService(config({ KAKAO_REST_API_KEY: 'k' }));
    await expect(service.geocode('서울 서초구 서초대로 1')).resolves.toEqual({ lat: 37.4923, lng: 127.0243 });
    expect(String(fetchMock.mock.calls[0][0])).toContain('dapi.kakao.com');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('KakaoAK k');
  });

  it('카카오에서 못 찾으면 네이버로 찾는다', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(json({ documents: [] }))
      .mockResolvedValueOnce(json({ addresses: [{ x: '126.97', y: '37.56' }] }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const service = new GeocodingService(
      config({ KAKAO_REST_API_KEY: 'k', NAVER_MAP_CLIENT_ID: 'id', NAVER_MAP_CLIENT_SECRET: 'secret' }),
    );
    await expect(service.geocode('서울 중구 세종대로 110')).resolves.toEqual({ lat: 37.56, lng: 126.97 });
    expect(String(fetchMock.mock.calls[1][0])).toContain('maps.apigw.ntruss.com');
  });

  it('키가 없거나, 실패하거나, 한국 밖 좌표면 null', async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;
    await expect(new GeocodingService(config({})).geocode('서울')).resolves.toBeNull();
    expect(new GeocodingService(config({})).enabled).toBe(false);

    global.fetch = jest.fn().mockRejectedValue(new Error('timeout')) as unknown as typeof fetch;
    await expect(new GeocodingService(config({ KAKAO_REST_API_KEY: 'k' })).geocode('서울')).resolves.toBeNull();

    global.fetch = jest.fn().mockResolvedValue(json({ documents: [{ x: '-122.4', y: '37.7' }] })) as unknown as typeof fetch;
    await expect(new GeocodingService(config({ KAKAO_REST_API_KEY: 'k' })).geocode('San Francisco')).resolves.toBeNull();
  });
});
