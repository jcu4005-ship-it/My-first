# 웨딩 전문가 마켓플레이스 전환 설계서 (초안)

상태: 초안 · 코드/DB 변경 전 · 대표 승인 필요
결정: 기존 모임 서비스는 접고, 같은 저장소·DB·로그인·관리자 위에서 웨딩 마켓플레이스로 전환한다.

## 0. 원칙
- 기존 테이블과 데이터는 삭제하지 않는다. 웨딩용 테이블을 옆에 추가한다 (additive migration).
- 결제·정산은 켜지 않는다. DB 잠금(mode='test')을 유지한다. 예약은 "요청 → 승인 → 확정"으로 시작한다.
- 가짜 후기·가짜 인원·가짜 전문가를 만들지 않는다. 검증 수준(입점/서류확인/포트폴리오검증)을 구분해 표시한다.
- 전환은 새 브랜치에서 하고, 웨딩 화면이 준비되기 전에는 운영 사이트를 바꾸지 않는다.
- 법·세무(통신판매중개업 신고, 업종 추가, 수수료 처리)는 전문가 확인 후 실결제를 연다.

## 1. 용어 대응
| 지금 | 웨딩 |
|---|---|
| host / 메이트 | provider / 전문가 |
| meetup | product (상품) |
| meetup_session | availability (예약 가능 날짜) |
| booking | booking_request → booking |
| pillar (3종) | provider_category (사회자, 축가·공연, 사진·영상, 웨딩플래너) |
| contents(portfolio) | provider_portfolio_items |

## 2. 새 테이블
### provider_categories
slug(pk), name_ko, sort_order, is_active. 초기값: emcee, singer, photo_video, planner.

### provider_profiles (host_profiles 확장 또는 신규)
user_id(pk, profiles), category_slug, display_name, headline, bio, regions text[], career jsonb,
style_tags text[], instagram_handle, verification_level ('listed'|'documents'|'portfolio'),
status (applied|approved|rejected|suspended), last_active_at, response_rate numeric,
is_sample bool. 입점은 무료. 승인은 관리자.

### provider_portfolio_items
id, provider_id, kind ('photo'|'video'|'audio'|'case'), url(https only), title, caption, sort_order, created_at.

### products
id, provider_id, category_slug, title, summary, description, base_price int (0=문의),
price_mode ('fixed'|'starting_from'|'quote'), duration_minutes, status (draft|pending_review|published|archived),
published_at. 사회자/축가는 fixed, 촬영/플래너는 starting_from 또는 quote.

### product_options
id, product_id, name, price_delta int, kind ('extra_time'|'extra_song'|'second_part'|'other'), max_qty.

### provider_availability
id, provider_id, date, status ('open'|'blocked'|'booked'), note. unique(provider_id, date).
(결혼식은 전문가의 하루 단위 예약이라 날짜 단위로 시작. 시간대 분할은 이후.)

### weddings (고객의 결혼 준비 보드)
id, owner_id, wedding_date, region, guest_count, budget_total int, notes, created_at.

### booking_requests
id, wedding_id, product_id, provider_id, customer_id, wedding_date,
selected_options jsonb, quoted_price int, status
('requested'|'quote_sent'|'accepted'|'declined'|'confirmed'|'cancelled_by_customer'|'cancelled_by_provider'|'expired'),
message, provider_reply, created_at, decided_at.
확정 시 provider_availability를 booked 처리(트랜잭션, 같은 날짜 이중 확정 방지 unique 인덱스).

### booking_request_events (append-only)
id, request_id, actor_id, kind, detail jsonb, created_at. 수정·삭제 차단 트리거(기존 block_mutation 재사용).

## 3. 기존 테이블 재사용
- profiles, user_roles(role: participant→customer 표시명만 변경, host→provider 표시명 변경; enum 값은 유지), audit_logs, notifications, reviews(booking_request 연결 컬럼 추가), support_*, legal_consents, saved_meetups(찜은 provider/product용으로 신규 saved_products 추가).
- meetups, meetup_sessions, bookings, payments, settlements: 변경·삭제하지 않는다 (잠정 비노출).

## 4. 보안(RLS)
- 공개 읽기: 승인된 provider_profiles, 게시된 products/options, portfolio_items. 연락처·개인정보 제외.
- provider는 자기 프로필/상품/일정/받은 요청만 읽기·쓰기.
- customer는 자기 weddings/booking_requests만.
- 승인/검수/확정 처리 등 상태 전이는 SECURITY DEFINER RPC로만 (직접 UPDATE 차단), 각 전이는 events에 기록.
- 관리자 열람은 사유 기록(기존 방식 유지).

## 5. 단계(각 단계마다 PR·CI·스테이징 확인·승인)
1. 이 설계서 확정 + 서비스 이름/도메인 결정
2. DB: 카테고리, provider_profiles, portfolio_items (+RLS, pgTAP 테스트)
3. 전문가 입점 신청·승인 화면 (기존 호스트 지원 흐름 재사용)
4. 전문가 상세·포트폴리오·홈 Discovery
5. 상품·옵션·일정
6. 예약 요청 흐름 + 알림
7. 웨딩 보드(/me/wedding)
8. 관리자 화면 보완, 문구·약관 정리
9. (법·세무 확인 후) 결제·정산 연결

## 6. 열린 질문
- 서비스 이름/도메인 (roundi.kr 유지 여부, 로고 변경)
- 입점 전문가 실제 동의 여부와 첫 샘플 4~8명 (실제 인물만)
- 수수료율(가설 8~12%)과 법적 구조(중개 vs 직접판매), 통신판매중개업 신고 시기
- 기존 라운디 데이터(이용자·모임)를 보존할지 정리할지
