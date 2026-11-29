# 웹 푸시(차량 알림) 설정

> 2026-11-29 · 차량 승하차 알림은 **웹 푸시**로 보낸다. 무료이고, 알림톡·문자 비용이 들지 않는다. 위치정보는 쓰지 않는다.
> **2026-11-29: 운영 api에 키를 넣는 중**(Railway 화면에서 입력, Deploy로 적용 필요 — `ExternalSetupChecklist.md` 1번). 적용 전에는 키가 없으면 푸시를 보내지 않는다. 승하차 기록, 강사 화면, 학부모 현황 화면은 그대로 쓸 수 있다. 강사 화면에는 ‘알림 서버 설정 전’ 안내가 뜬다.

## 1. VAPID 키 만들기(한 번만)
저장소 루트에서 실행한다.
```
node -e "const k=require('./apps/api/node_modules/web-push').generateVAPIDKeys();console.log('VAPID_PUBLIC_KEY='+k.publicKey);console.log('VAPID_PRIVATE_KEY='+k.privateKey)"
```
**비공개 키(PRIVATE)는 다른 곳에 옮겨 적지 않는다.** 키를 바꾸면 학부모가 이미 켠 알림이 모두 끊기니, 한 번 정하면 계속 쓴다.

## 2. 환경 변수(api 서비스만)
| 변수 | 값 |
|---|---|
| `VAPID_PUBLIC_KEY` | 위에서 만든 공개 키 |
| `VAPID_PRIVATE_KEY` | 위에서 만든 비공개 키 |
| `VAPID_SUBJECT` | `https://web-production-3d882be1.up.railway.app` (또는 운영 연락 메일 `mailto:…`) |

- web에는 넣지 않는다. 공개 키는 학부모 화면이 API(`/public/ride/:token`)에서 받아 간다.
- 로컬 `.env`에는 개발용 키가 이미 들어 있다(git 제외).

## 3. 학부모가 알림을 켜는 방법(안내 문구)
1. 학원이 보낸 **차량 알림 링크**(`/r/…`)를 연다. 링크를 받는 길은 두 가지다.
   - 강사가 원생 정보에서 ‘링크 복사’로 보낸다.
   - 수강료 결제 안내 화면의 ‘차량 승하차 알림 받기’를 누른다.
2. **안드로이드(크롬)**: ‘알림 받기’ → 허용을 누른다.
3. **iPhone(iOS 16.4 이상)**: 사파리 공유 버튼 → **홈 화면에 추가**를 한다. 그다음 홈 화면의 ‘차량 알림’ 아이콘으로 열고 ‘알림 받기’ → 허용을 누른다. 화면에 그림으로 안내가 나온다.
4. ‘알림 시험’을 눌러 알림이 오는지 확인한다.

## 동작 방식(개발 참고)
- **구독**: `PushSubscription`(원생별, 기기 여러 대). 브라우저 서비스 워커는 `apps/web/public/sw.js`다.
- **매니페스트**: `/r/[token]/manifest.webmanifest`. 홈 화면에 추가하면 그 아이의 화면으로 바로 열린다.
- **발송**: `PushService.sendToStudent`(`web-push`). 만료된 구독(404·410)은 지운다. 알림 종류(탑승·하차·곧 도착)는 학원 설정을 따른다.
- **로컬 검증**: `verify-bus` 스크립트가 https 가짜 푸시 서버로 실제 암호화 푸시가 도착하는지 확인한다. 이때 API는 `NODE_TLS_REJECT_UNAUTHORIZED=0`으로 띄운다(검증할 때만).
