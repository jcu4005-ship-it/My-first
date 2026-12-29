# 예전 라운디(모임·메이트) 시스템 삭제 (2026-12)

대표 결정: 웨딩·행사 커머스로 사업을 바꿨으므로 예전 오프라인 모임 시스템은 앱·DB에서 모두 삭제한다.
(범위: 앱 화면·코드 + DB 표·데이터까지 삭제, 옛 주소는 홈으로 자동 이동)

## 삭제한 것
- 화면: 프로그램(meetups), 메이트(hosts·host·become-a-host·apply), 저널, 공간, 곧 열리는 원(drops), 결제(checkout), 내 신청·내 후기, 관리자(프로그램·메이트·콘텐츠·후기·정산·쿠폰·신청 현황)
- DB(`20270102000100_remove_legacy_roundi.sql`): meetups, meetup_sessions, bookings, payments, payment_events, settlements, coupons,
  host_applications, host_profiles, host_blocks, host_follows, creator_applications(+notes·outputs), contents, reviews, saved_meetups,
  session_notices, session_open_alerts, waitlist_entries, categories + 관련 함수·예약 작업(크론)·종류(enum)
- 남긴 것: 회원(profiles·profile_private·user_roles), 알림, 감사 기록, 서비스 설정, 약관 동의, 1:1 문의, 초대 코드, 플랫폼 수수료 설정, 웨딩·전문가·상품·예약 관련 모든 표
- 옛 주소(/meetups, /hosts, /journal, /spaces, /drops, /about, /apply, /become-a-host, /for-hosts, /host, /experts, /checkout)는 홈(/)으로, /saved는 /me/favorites, /me/bookings·/me/reviews는 /me/reservations로 이동
- 옛 사진 보관함(host-avatars, content-covers, meetup-covers)은 Supabase 정책상 SQL로 지울 수 없어 접근 규칙만 없애고 비워 두었다. 필요하면 Supabase 화면에서 직접 삭제.

## 운영 반영 순서 (각각 대표 승인 필요)
1. PR 병합 → Vercel이 앱을 배포 (앱은 옛 표를 더 이상 쓰지 않으므로 DB 삭제 전에 배포해도 안전)
2. **백업 확인** (Supabase 대시보드 → Database → Backups, 또는 pg_dump)
3. `production-db.yml` 미리보기(dry_run_only=yes) → 이상 없으면 실제 반영(되돌릴 수 없음)
