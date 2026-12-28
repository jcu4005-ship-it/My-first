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
- E2E: `provider-products`, `admin-products`, `public-products`, **`product-flow`(등록→심사 요청→승인 전 비공개→승인→비로그인 조회)**

## 7-1. 가용일 (S6, 마이그레이션 `20261229000100_product_availability.sql`)
- 테이블 `product_availability(product_id, day, state open|closed)`. 직접 접근 권한 없음.
- 사업자: `provider_set_product_days(상품, 날짜들, open|closed|clear)` (본인 상품만, 오늘~1년, 한 번에 62일, 판매 중지 상품 불가, 감사 로그), `my_product_days`.
- 고객: `public_product_open_days(slug)` — 공개 조건을 만족한 상품의 **열린 날짜(오늘 이후)** 만.
- 화면: `/provider/products/[id]/schedule`(월 달력), 고객 상세 "예약 가능한 날짜".
- **정책 미확정이라 넣지 않은 것**: 하루 예약 건수(정원), 시간대, 예약 단위. 지금은 "그 날 예약 요청을 받을 수 있나"만 표시한다. 확정되면 컬럼 추가로 확장한다(`docs/OPEN_POLICIES.md`).

## 8. 알려진 한계 (의도적으로 미수정)
1. **지역 필터는 글자 일치**: 필터는 시·도 목록에서 고르지만, 사업자가 활동 지역을 자유 입력("강남")하면 "서울"로 걸러도 안 나온다. 해결안: 사업자 입력을 시·도(+선택 시군구) 선택으로 바꾼다.
2. 사진 버킷은 공개 읽기(심사 전 사진의 주소를 알면 볼 수 있다). 해결안: 심사 전 사진은 비공개 경로 + 서명 주소.
3. 심사 대기 건에 대한 **관리자 알림 없음**(목록에서만 확인).
4. 탈퇴·수정으로 남는 **사진 파일 정리 작업 없음**.
5. "변경 심사 중 기존 공개 유지" 정책은 pgTAP이 직접 다루지 않는다(코드 경로만 존재).
6. 사진이 있는 실제 상품 카드의 화면 사진 확인은 못 했다(사진 없는 카드만 확인).
7. 고객 화면은 아직 메뉴에 없다. 노출 시점은 대표 결정.

## 9. 별도 관리하는 시험 불안정 항목 (앱 오류 아님)
- `provider-onboarding` E2E가 가끔 실패(폼 자동 초기화 타이밍). 앱 쪽 원인(폼 초기화)은 `useDirectFormAction`으로 고쳤고, 남은 것은 시험 타이밍 문제로 기능 개발과 분리해 둔다.
