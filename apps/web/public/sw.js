/*
 * 예전 차량 알림 웹 푸시용 서비스 워커(2026-12-03에 그만둠: 차량 알림은 카카오 알림톡으로 간다).
 * 예전에 알림을 켠 휴대폰에 남은 등록을 스스로 지운다. 이 파일은 그 정리를 위해서만 남겨 둔다.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.registration.unregister(),
  );
});
