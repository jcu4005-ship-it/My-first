# 웨딩·행사 상품 (사업자 등록 → 관리자 심사 → 고객 조회)

> S1~S5 구현 기록. 코드는 `claude/wedding-products-s1` 브랜치. 운영 DB에는 아직 적용하지 않았다(적용은 대표 승인 후 `production-db.yml`).
> 기존 ROUNDI 모임 테이블·함수·화면은 건드리지 않는다. DB는 신규 테이블·신규 함수만 추가한다.

## 1. 한눈에 보는 흐름
사업자(입점 승인 + 사업자 확인 완료) → `/provider/products`에서 상품 작성 → **심사 요청** → 관리자 `/admin/products`에서 승인/수정 요청/반려 → 승인되면 고객 `/products`, `/products/[주소]`에 공개.
- 고객 화면은 메뉴·홈에 노출하지 않고 주소로만 연다(noindex).
- 가격은 **시작가 표시만**. 결제·예약 기능은 없다.

## 2. 데이터 구조 (마이그레이션 `20261228000200_wedding_products.sql`)
| 테이블 | 역할 |
|---|---|
| `event_types` | 행사 유형(결혼식, 돌잔치·생일, 기업·단체 행사, 기타 행사). 직접 조회 권한 없음, `list_event_types()`로만 읽음 |
| `products` | 상품의 정체성: 사업자, 분야, 공개용 주소(slug), 상태(active/suspended/archived), `published_version_id`(현재 공개 버전) |
| `product_versions` | 상품 내용(상품명·소개·설명·행사 유형·지역·시작가·포함 내용·취소 정책)과 **심사 상태**. 버전 번호로 쌓인다 |
| `product_version_options` | 버전별 옵션(이름, 추가 금액, 설명) |
| `product_version_photos` | 버전별 사진(순서, 저장 경로, 설명). 저장소 버킷 `product-photos`(공개 읽기, 5MB, jpeg/png/webp) |

핵심 설계: **공개본과 수정본을 섞지 않는다.** 내용은 항상 버전에 있고, `products.published_version_id`만 승인된 버전을 가리킨다. 수정은 공개본을 복사한 새 버전(`provider_start_product_revision`)에서 하고, 승인되는 순간에만 포인터가 바뀐다. 반려돼도 기존 공개본은 그대로다.

무결성(트리거·제약): 제출 후 내용 잠금 / 열린 버전은 상품당 1개, 승인 버전도 1개 / 공개 포인터는 같은 상품의 승인 버전만 가능 / 옵션·사진은 작성 중·수정 요청 상태에서만 변경 / 사진 경로는 본인 폴더만 / 삭제 금지(상태로만 관리).

## 3. 버전 상태 전이
```
draft ─제출→ submitted ─승인→ approved ─(새 승인이 나면)→ superseded
  ▲              │ └수정 요청→ revision_requested ─제출→ submitted
  └──요청 취소───┘ └반려→ rejected (끝)
```
허용되지 않는 전이는 DB 트리거가 막는다. 상품 상태: active ↔ suspended(관리자), active → archived(사업자, 공개 중지).
회원 탈퇴 시: 열린 버전은 rejected('회원 탈퇴'), 상품은 archived.

## 4. 권한 (모든 읽기·쓰기는 SECURITY DEFINER 함수, 테이블 직접 권한 없음)
| 주체 | 할 수 있는 것 | 함수 |
|---|---|---|
| 비로그인·고객 | 공개 조건을 만족한 상품 목록·상세 조회 | `public_list_products`, `public_get_product`, `list_event_types` |
| 사업자(본인 것만) | 상품 생성(최대 20개), 저장, 심사 요청, 요청 취소, 수정본 시작, 보관, 내 목록·버전 조회 | `provider_*`, `my_product*` |
| 관리자(MFA aal2) | 심사 목록·상세, 승인/수정 요청/반려(반려·수정 요청은 사유 2자 이상), 판매 중지·해제 | `admin_*` |
- 승인은 상품이 active이고 사업자가 판매 가능(`can_sell`)일 때만 된다.
- 심사 결과·중지는 사업자 알림(`notifications`)과 감사 로그(`audit_logs`)에 남는다.
- 고객 응답에는 심사 메모·내부 ID가 포함되지 않는다(E2E로 확인).

## 5. 고객 공개 조건 (모두 만족해야 함)
1. 상품 `active`
2. 승인된 공개 버전이 있음(`published_version_id`)
3. 사업자 입점 승인 상태
4. 사업자 확인(사업자등록 확인) 유지
5. 활동 중인 회원(탈퇴·정지 아님)

사업자 변경 심사가 진행 중이어도 기존 공개는 유지된다. 조건을 하나라도 잃으면 목록에서 빠지고 상세는 **404**(서버 앞단 `src/proxy.ts`에서 처리).

## 6. 화면
| 주소 | 내용 |
|---|---|
| `/provider/products`, `/provider/products/[id]` | 내 상품, 작성·사진·옵션·심사 요청 |
| `/admin/products`, `/admin/products/[id]` | 심사 대기 목록, 수정본 변경 항목 비교, 승인·수정 요청·반려·판매 중지 |
| `/products`, `/products/[slug]` | 고객 목록(분야·행사 유형·지역 필터, 최신/가격 정렬), 상세 |

## 7. 시험
- DB: `supabase/tests/database/42_wedding_products.test.sql` (139개)
- 단위: `tests/unit/product-validation.test.ts`
- E2E: `provider-products`, `admin-products`, `public-products`, **`product-flow`(등록→심사 요청→승인 전 비공개→승인→비로그인 조회)**, `product-schedule`(가용일), `product-reservation`(요청→수락·거절·취소), `product-package`(패키지), `product-review`(후기·답글·숨김), `reservation-dispute`(신고·의견·운영 처리)
- DB 추가: `43_product_availability`(19), `44_product_reservations`(57), `45_product_orders`(30), `46_products_open_on_day`(6), `47_product_reviews`(34), `48_reservation_disputes`(37)

## 7-1. 가용일 (S6, 마이그레이션 `20261229000100_product_availability.sql`)
- 테이블 `product_availability(product_id, day, state open|closed)`. 직접 접근 권한 없음.
- 사업자: `provider_set_product_days(상품, 날짜들, open|closed|clear)` (본인 상품만, 오늘~1년, 한 번에 62일, 판매 중지 상품 불가, 감사 로그), `my_product_days`.
- 고객: `public_product_open_days(slug)` — 공개 조건을 만족한 상품의 **열린 날짜(오늘 이후)** 만.
- 화면: `/provider/products/[id]/schedule`(월 달력), 고객 상세 "예약 가능한 날짜".
- **정책 미확정이라 넣지 않은 것**: 하루 예약 건수(정원), 시간대, 예약 단위. 지금은 "그 날 예약 요청을 받을 수 있나"만 표시한다. 확정되면 컬럼 추가로 확장한다(`docs/OPEN_POLICIES.md`).

## 7-2. 예약 요청 (S7, 마이그레이션 `20261229000200_product_reservations.sql`)
결제 없이 "고객 요청 → 사업자 수락/거절"까지.
```
requested ─수락→ accepted ─(취소는 정책 확정 후)→ cancelled
    ├─거절→ declined      (같은 날 다른 수락이 생기면 자동 거절)
    └─고객 취소→ cancelled
```
- 테이블 `product_reservations`: 요청 시점의 공개 버전·상품명·시작가·옵션을 **스냅샷**으로 저장(상품이 나중에 바뀌어도 이력 유지). 직접 접근 권한 없음, 삭제 금지, 기본 정보·상태 전이는 트리거가 고정.
- **중복 방지**: 같은 상품·날짜에 `accepted`는 1건(부분 유일 인덱스) + 수락 함수가 상품 행을 잠가 동시 수락을 직렬화. 같은 고객이 같은 상품·날짜로 진행 중 요청 중복 불가. 고객당 대기 요청 최대 10개.
- 고객 함수: `customer_request_reservation`(열린 날짜·옵션 존재·공개 상품·본인 상품 아님 확인), `customer_cancel_reservation`(응답 전만), `my_reservations`.
- 사업자 함수: `provider_respond_reservation`(수락: 날짜 열림·지난 날짜 아님·상품 active 확인 → 날짜를 닫고 같은 날 다른 요청 자동 거절), `provider_reservations`.
- 알림: 요청 도착, 확정, 거절, 취소. 감사 로그 기록. 탈퇴 시 고객 대기 요청은 취소, 사업자 대기 요청은 거절(확정된 예약은 유지).
- 화면: 고객 상세 "예약 가능한 날짜"에서 요청, `/me/reservations`, `/provider/reservations`.
- **정책 가정(임시)**: 하루 1건 확정, 확정 후 취소 불가, 자동 만료 없음, 연락처 미수집 → `docs/OPEN_POLICIES.md`.

## 7-3. 부모 주문과 복수 사업자 패키지 (S8, 마이그레이션 `20261229000300_product_orders.sql`, `20261229000400_products_open_on_day.sql`)
- 부모 `product_orders`(고객·행사일·요청 내용) 1건에 하위 예약 요청 1~5개가 `product_order_items`로 연결된다. 하위 요청은 사업자마다 따로 수락·거절한다(S7 함수 그대로).
- `customer_request_order(항목들, 날짜, 내용)`: 상품별 검증(공개·열린 날짜·옵션·중복)을 S7 함수에 맡기고 **전체를 한 트랜잭션으로 만든다.** 하나라도 실패하면 주문도 하위 요청도 남지 않는다(pgTAP으로 확인).
- 부모 상태는 하위 요청에서 **계산만** 한다: `pending`(대기 있음) / `confirmed`(모두 확정) / `partial`(응답 완료, 확정+거절·취소 혼재) / `closed`(확정 없음). **일부 사업자가 거절해도 확정된 요청을 자동으로 취소하거나 다른 조치를 하지 않는다**(정책 미정, `docs/OPEN_POLICIES.md` #2). 화면은 `partial`일 때 안내만 보여 준다.
- `public_list_products_open_on(날짜)`: 그날 열린 공개 상품만(패키지 화면에서 사용).
- 화면: `/packages`(날짜 → 열린 상품 선택 → 한 번에 요청), `/me/reservations`의 "패키지 요청" 묶음.
- 주문 표는 수정·삭제 금지(이력 보존).

## 7-4. 후기와 사업자 신뢰도 (S9, 마이그레이션 `20261229000500_product_reviews.sql`)
- 테이블 `product_reviews`: **확정된 예약이고 행사일이 지난 뒤**, 예약한 고객 본인이 예약 1건당 1개. 별점 1~5, 본문 10~1000자. 작성 후 수정·삭제 불가(트리거), 사업자 답글(2~500자)과 운영 숨김만 가능.
- 고객: `my_reviewable_reservations`, `customer_write_product_review`. 사업자: `provider_product_reviews`, `provider_reply_product_review`. 관리자(2단계 인증): `admin_list_reservation_reviews`, `admin_hide_reservation_review`(사유 필수·고객 알림·감사 로그).
- 공개: `public_get_product_reviews` — 상품 평균·개수, **사업자 신뢰도 요약(진행한 예약 수 = 확정+행사일 지남, 전체 후기 평균·개수)**, 최근 후기(작성자는 첫 글자만). 숨긴 후기는 평균·목록에서 제외. 공개 조건이 아닌 상품은 null.
- 화면: `/me/reservations/[id]/review`, `/provider/reviews`, `/admin/product-reviews`, 고객 상세의 후기·신뢰도 줄.
- 한계: 후기 작성자가 허위 예약을 만들 수 있는지(사업자 본인 계정 등)는 본인 상품 예약 불가 규칙으로만 막는다. 신뢰 점수·배지는 숫자 요약뿐이다. 신고 기능은 S10(분쟁)에서 다룬다.

## 7-5. 예약 분쟁과 운영 조회 (S10, 마이그레이션 `20261229000600_reservation_disputes.sql`)
- `product_disputes`: 예약 **당사자(고객·사업자)** 가 **확정된 예약**에 대해 신고(종류 5가지 + 10~1000자). 같은 사람이 같은 예약으로 처리 중인 신고를 중복 접수 불가. 상대방은 의견을 **1회** 남길 수 있다.
- 상태: `open → in_review → resolved | dismissed` (끝난 신고는 다시 열 수 없음, 트리거로 고정). 접수 내용 수정·삭제 불가.
- 운영(2단계 인증): `admin_list_reservation_disputes`(양쪽 내용 함께), `admin_handle_reservation_dispute`(메모 필수, 양쪽 알림, 감사 로그), `admin_list_product_reservations`(읽기 전용 예약 조회 + 진행 중 신고 수).
- 당사자: `open_reservation_dispute`, `respond_reservation_dispute`, `my_reservation_disputes`(운영 메모는 처리가 끝난 뒤에만 보임).
- 화면: `/me/disputes`, `/me/disputes/new?reservation=`, `/admin/disputes`, `/admin/reservations`.
- **환불·정산·수수료 조정 같은 금전 처리는 없다.** 해결/기각은 기록과 알림뿐이다(정책·법무·세무 검토 전).
- 한계: 사업자·고객 제재(계정 정지 등)는 기존 회원 관리 기능을 쓴다.

## 7-6. 예약 취소·날짜 변경 요청 (S11, `20261230000100_reservation_change_requests.sql`)
- `reservation_change_requests`: 고객이 확정 예약에 **취소/날짜 변경**을 요청 → 사업자가 승인/거절. 예약당 처리 중 1건, 고객 철회 가능, 상태 `pending → approved|rejected|withdrawn`(트리거 고정), 삭제 불가.
- 승인 효과(DB 한 트랜잭션): 취소는 예약 `cancelled` + 날짜 다시 열림 / 변경은 예약 날짜 이동 + 옛 날짜 열림·새 날짜 닫힘. 새 날짜가 닫혀 있거나 이미 확정이 있으면 승인 실패.
- 예약 날짜는 `app.reservation_reschedule` 표시가 켜진 승인 경로에서만 바뀐다(직접 수정은 23514로 거부).
- 화면: `/me/reservations`(요청·철회·상태), `/me/reservations/[id]/change`, `/provider/reservations` 상단 요청 목록. 알림: 사업자(요청), 고객(승인/거절).
- 환불은 없다. 정책은 `docs/OPEN_POLICIES.md` §9.
- 테스트: pgTAP `50_reservation_changes`(28), E2E `reservation-change`.

## 7-7. 운영팀 알림 (`20261230000200_admin_wedding_notifications.sql`)
- 상품이 심사 요청(`submitted`)되거나 예약 분쟁이 접수되면 활성 관리자 전원에게 알림(`private.notify_admins`, 트리거). 알림은 기존 `/me/notifications`·헤더 종에 표시된다. pgTAP `51_admin_notifications`(5).

## 7-8. 최종 금액 합의(견적) (S12, `20261230000300_reservation_quotes.sql`)
- 시작가는 안내용이므로, 확정된 예약에 사업자가 **최종 금액을 제안** → 고객이 **수락/거절**. 사업자는 대기 제안을 철회 가능, 거절된 뒤 새로 제안 가능, 합의 후에는 변경 불가(변경은 향후 정책).
- 합의 금액은 **기록**일 뿐이다. 결제·환불·정산은 없다. 향후 PG 연동 시 이 합의 금액을 결제 기준으로 쓰도록 준비한 구조(`reservation_quotes.accepted`).
- 화면: `/provider/reservations`(제안·철회), `/me/reservations`(수락·거절). pgTAP `52_reservation_quotes`(23, 운영 조회 포함; `/admin/reservations`에 최종 금액 표시), E2E는 `reservation-change`에 포함.

## 7-9. 사업자 공개 프로필 (`20261230000500_public_provider_profile.sql`)
- `/providers/[slug]`: 소개·경력·활동 지역·포트폴리오 링크·공개 상품·신뢰 지표(진행 예약 수, 후기 평균). 입점 확인(`provider_is_listable`)된 사업자만 열리고, 아니면 HTTP 404(`src/proxy.ts`). 사업자번호·서류 경로 등은 포함하지 않는다. 상품 상세의 사업자 이름에서 연결. pgTAP `54_public_provider_profile`(9), E2E `product-flow`에 포함.

## 7-10. 관심 상품 (`20261230000700_product_favorites.sql`)
- 로그인 회원이 공개 상품을 저장/해제(`toggle_product_favorite`, 최대 200개), `/me/favorites`에서 모아 봄. 비공개·판매 중지 상품은 저장 불가·목록에서 제외. pgTAP `56_product_favorites`(11), E2E는 `product-reservation`에 포함.

## 7-12. 사업자 화면의 패키지 표시 (`20261230000900`)
- 받은 예약이 패키지 요청의 일부면 "고객이 N개 상품을 함께 요청" 문구만 보인다(다른 사업자 정보는 노출하지 않음). pgTAP `58_provider_package_info`(4), E2E `product-package`에 포함.

## 7-13. 상품 검색 (`20261230001000_search_products.sql`)
- `/products`에 검색창: 상품명·한 줄 소개·사업자 이름을 부분 일치로 찾는다(40자 제한, `%`·`_`는 글자로 처리). 공개 조건은 목록과 같다. pgTAP `59_search_products`(8), E2E `product-flow`에 포함.

## 7-14. 사업자의 확정 예약 직접 취소 (`20261230001200`)
- 불가피한 사정으로 사업자가 직접 취소할 수 있다: 사유 필수(5자 이상, 고객에게 보임), 날짜 다시 열림, 처리 중이던 변경 요청·금액 제안 정리, 고객·운영팀 알림, 감사 기록. 환불은 없다. 반복 취소는 운영팀이 `/admin/reservations?status=cancelled`에서 확인한다. pgTAP `60_provider_cancel_reservation`(14), E2E `reservation-change`에 포함.

## 8. 알려진 한계 (의도적으로 미수정)
1. **지역 필터는 글자 일치**: 필터는 시·도 목록에서 고르지만, 사업자가 활동 지역을 자유 입력("강남")하면 "서울"로 걸러도 안 나온다. 해결안: 사업자 입력을 시·도(+선택 시군구) 선택으로 바꾼다.
2. 사진 버킷은 공개 읽기(심사 전 사진의 주소를 알면 볼 수 있다). 해결안: 심사 전 사진은 비공개 경로 + 서명 주소.
3. 심사 대기 건에 대한 **관리자 알림 없음**(목록에서만 확인).
3-1. 사용자 영역(`/provider/*` 등)에서 남의 상품·없는 주소를 열면 "찾을 수 없어요" 화면은 나오지만 응답 코드는 200이다(기존 화면과 같은 방식, 내용 노출 없음). 공개 주소 `/products/*`만 `proxy.ts`에서 404로 처리한다.
4. 탈퇴·수정으로 남는 **사진 파일 정리 작업 없음**.
5. "변경 심사 중 기존 공개 유지" 정책은 pgTAP이 직접 다루지 않는다(코드 경로만 존재).
6. 사진이 있는 실제 상품 카드의 화면 사진 확인은 못 했다(사진 없는 카드만 확인).
7. 고객 화면은 아직 메뉴에 없다. 노출 시점은 대표 결정.

## 9. 별도 관리하는 시험 불안정 항목 (앱 오류 아님)
- `provider-onboarding` E2E가 가끔 실패(폼 자동 초기화 타이밍). 앱 쪽 원인(폼 초기화)은 `useDirectFormAction`으로 고쳤고, 남은 것은 시험 타이밍 문제로 기능 개발과 분리해 둔다.

## 10. 보안·권한 점검 기록 (자율 개발 2차)
- 로컬 DB에서 확인: 비로그인(anon)이 실행할 수 있는 웨딩 커머스 함수는 `public_get_product`, `public_get_product_reviews`, `public_get_provider`, `public_list_products`, `public_list_products_open_on`, `public_product_open_days` 뿐이다(모두 공개 조건을 DB에서 다시 확인).
- 웨딩 커머스 표(`products`, `product_*`, `reservation_*`, `provider_*`)는 비로그인·로그인 회원 모두 직접 쓰기 권한이 없고 SECURITY DEFINER 함수로만 접근한다(`provider_categories` 참조 표만 읽기 전용).
- 모든 신규 표는 RLS 사용 + `scripts/check-rls-coverage.mjs` 통과, pgTAP에서 비로그인/타인 접근 거부·삭제 금지·상태 전이 고정을 검증한다.
- 개인정보: 공개 함수에는 사업자번호·서류 경로·연락처를 넣지 않고, 후기 작성자는 첫 글자만 보인다. 예약 연락 수단 교환은 정책 미확정이라 만들지 않았다(`OPEN_POLICIES.md` §7).

## 7-11. 행사 전날 알림 (`20261230000800_event_reminders.sql`)
- 매일 18:05(KST) `private.send_event_reminders()`가 내일 행사인 확정 예약의 고객·사업자에게 알림을 한 번씩 보낸다(`reservation_reminders`로 중복 방지, 날짜가 바뀌면 새 날짜 전날 다시 발송). pg_cron이 없는 환경에서는 예약 작업만 건너뛴다. pgTAP `57_event_reminders`(7).
