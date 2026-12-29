# 결제·정산 준비 설계 (실제 결제·환불·정산 미실행)

> 상태: **구조만 준비**. PG 계약·법무·세무 검토와 대표 승인 전에는 어떤 금액도 청구·환불·지급하지 않는다.

## 1. 지금 구현된 것 (`20261230001400_payment_settlement_structure.sql`)
| 항목 | 내용 |
|---|---|
| 기준 금액 | 사업자가 제안하고 고객이 수락한 최종 금액(`reservation_quotes.accepted`) |
| 중개 수수료 | `platform_fee_settings.fee_bps`(기본 1000=10%, 0~30%). 운영이 사유와 함께 변경(`/admin/payments`, 감사 기록). **임시 기본값** |
| 예약별 결제 계획 | `reservation_payment_plans`: 총액·수수료율·수수료(내림)·사업자 지급 예정액, 상태 `draft/cancelled`. 금액 합의 시 자동 생성, 이후 금액 변경 불가, 수수료율 변경은 이미 만든 계획에 영향 없음 |
| 예약 취소 연동 | 예약이 `cancelled`가 되면 계획도 `cancelled` (환불 금액 계산은 하지 않음) |
| 화면 | 사업자: 예약 카드에 "예상 정산" / 운영: `/admin/payments` 현황과 수수료율 |

## 2. PG 연동 시 추가할 구조 (설계안, 미구현)
1. `reservation_charges`: 계획 1건에 청구 N건(예약금/잔금). 열: `plan_id`, `kind(deposit|balance)`, `amount`, `status(requested|paid|failed|cancelled|refunded)`, `pg_provider`, `pg_payment_key`(암호화·비공개), `paid_at`, `idempotency_key`. **PG 웹훅은 서명 검증 + 멱등 처리**, 금액은 서버가 계획에서 계산(클라이언트 값 불신).
2. `reservation_refunds`: `charge_id`, `amount`, `reason(customer_cancel|provider_cancel|dispute|admin)`, `status(requested|approved|executed|rejected)`, `approved_by`. 환불액은 **취소 정책 표**(아래)로 계산하되 운영 승인 후 실행.
3. `provider_settlement_items` → `provider_settlements`: 정산 주기(예: 행사 완료 + N일 후)에 `paid`이고 환불 없는 청구만 묶어 사업자별 정산서 생성. 열: `provider_id`, `period`, `gross`, `fee`, `payout`, `status(draft|approved|paid)`, 세금계산서/원천징수 정보(사업자 유형별).
4. 원장(ledger) 성격의 **추가 전용(append-only)** 기록: 모든 금액 이동은 행 추가로만 표현, 수정·삭제 금지(현재 표들과 같은 `block_mutation` 규칙).

## 3. 취소·환불 정책 표 (제안 기본값, 대표 확정 필요)
| 취소 시점 | 고객 취소 환불 | 사업자 귀책 취소 |
|---|---|---|
| 행사 14일 전까지 | 100% | 100% + 사업자 경고 기록 |
| 7~13일 전 | 70% | 100% |
| 3~6일 전 | 30% | 100% |
| 2일 전~당일 | 0% | 100% |
- 상품별 `cancellation_policy` 문구(사업자 작성)와 충돌하지 않도록, PG 연동 전에 **플랫폼 공통 표 + 상품별 보완** 중 하나로 정해야 한다.
- 분쟁: 운영팀이 사실 확인 후 환불액을 승인(자동 실행 없음).

## 4. 대표 결정이 필요한 법률·금융 사항
- PG사 선택, 에스크로/통신판매중개업자 책임 범위 (전자상거래법상 중개업자 고지·책임)
- 수수료율 확정, 부가세 처리(간이과세자 ROUNDI의 중개수수료 매출 신고)
- 사업자 정산 주기·지급 수단, 원천징수/세금계산서 발행 주체
- 환불 수단(원결제 취소만 허용 여부), 취소 수수료율
- 결제 개시 시점의 약관·개인정보 처리방침 개정
