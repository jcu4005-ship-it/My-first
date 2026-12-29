# 출시 준비 점검 (S1~S12 + 2차 개발 기준)

## 1. 저장소 상태 확인
- 브랜치 `claude/wedding-products-s1`, 원격과 동일. PR #25(`main` 대상, 열림)의 머리 커밋 `86ee851`은 이 브랜치의 조상이라 PR #25 작업 내용은 모두 포함됨. 이 브랜치로는 PR을 만들지 않았다.
- 운영 DB 적용·배포·병합 없음. 마이그레이션 22개 추가(기존 ROUNDI 모임 표·함수는 변경 없음, 예외: 내가 만든 `guard_product_reservation`·탈퇴 트리거 함수의 교체).

## 2. 검증 방법과 결과
| 검증 | 방법 | 결과 |
|---|---|---|
| DB 시험 | `supabase db reset` 후 `supabase test db` (실제 Supabase 로컬 스택) | 62개 파일 전체 통과 |
| DB lint | `supabase db lint --level warning --fail-on warning` | 통과 |
| RLS 범위 | `npm run check:rls-coverage` | 통과 |
| 단위 | `npm run check` (lint·typecheck·vitest 150) | 통과 |
| API 부정/동시성 | `npm run test:integration` (실제 로그인 사용자로 호출) | 31개 통과, 동시 수락 5건→확정 1건, 동시 중복 요청→1건, 동시 날짜 변경→1건 |
| 통합 흐름 E2E | `tests/e2e/full-journey.spec.ts` | 통과 (탐색→예약→수락→금액 합의→행사 후 후기→관리자 확인) |
| 전체 E2E·CI | GitHub Actions | 커밋별 확인 (README 하단 기록) |

## 3. 화면 검증
이 개발 환경(클라우드 컨테이너)에는 브라우저가 있어 **Docker 기반 로컬 Supabase + 실제 앱 + Playwright**로 실제 로그인 화면을 캡처할 수 있다.
```
dockerd/containerd 시작 → npx supabase start -x studio,imgproxy,logflare,vector,supavisor,edge-runtime,realtime,postgres-meta
npx supabase db reset
eval "$(npm run -s test:env)"; npm run build
SHOTS_DIR=/tmp/shots npx playwright test tests/e2e/full-journey.spec.ts --trace off
```
- 확인한 화면(모바일 390px, 시험용 계정): 홈, 상품 목록·검색, 상품 상세, 사업자 공개 프로필, 로그인, 가입, 예약 폼, 내 예약(요청/확정/금액), 사업자 홈·받은 요청·내 상품, 마이, 알림, 관심 상품, 후기 작성·표시, 관리자 대시보드·예약 조회·상품 심사·분쟁.
- 발견·수정: 홈에 웨딩·행사 상품 진입이 없어 **홈 구역 추가**. 가로 넘침은 없었다. 관리자 대시보드의 영문 "OPERATIONS" 표기는 기존 화면의 것이라 그대로 둠(디자인 원칙 위반 후보, 별도 정리 항목).
- 한계: 전체 페이지 캡처에서 하단 고정 메뉴가 중간에 겹쳐 보이는 것은 캡처 방식 때문(실제 화면은 하단 고정).

## 4. 미완성·알려진 한계 (우선순위)
1. 결제·환불·정산 미구현(구조 준비만, `PAYMENT_SETTLEMENT_DESIGN.md`) — 대표 결정 필요.
2. 알림은 앱 안(종 아이콘)만. 이메일·카카오 알림톡 없음(외부 서비스 비용).
3. 예약 연락처 교환 방식 미정(개인정보) — 현재는 예약 요청 내용·알림으로만 소통.
4. 하단 메뉴에 "행사 상품" 탭 없음(홈 구역으로만 진입) — 브랜드 개편 시 메뉴 설계 필요.
5. 상품 사진 업로드 후 고아 파일 정리 없음, 지역은 상품 입력 시 텍스트 일치 필터(알려진 한계).
6. 관리자 대시보드·일부 기존 화면의 영문 장식 라벨(디자인 원칙 위반 후보).
7. 간헐적 provider-onboarding E2E 시간 문제(앱 버그 아님, 별도 추적).
8. 운영 DB 적용은 `production-db.yml` dry-run → 별도 승인 후.

## 5. 출시 전 체크리스트 (대표 승인 필요 항목 포함)
- [ ] 취소·환불 정책 표와 약관 반영(법무)
- [ ] PG 선정·계약, 정산 방식, 수수료율 확정
- [ ] 운영 DB 마이그레이션 dry-run → 적용(승인)
- [ ] 스테이징에서 `full-journey` 시나리오 수동 확인
- [ ] 코밍순 모드 해제 및 도메인·메일 설정 확인
- [ ] 사업자 모집(입점 심사 기준·서류 안내 문구 점검)
