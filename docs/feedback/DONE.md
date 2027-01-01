# 피드백 처리 기록

`INBOX.md`(브랜치 `claude/home-category-design`)의 항목을 끝낼 때마다 적는다. 운영 반영은 대표 승인 뒤에 한다.

## 2027-01-01 점검

| 번호 | 고친 내용 | 확인 방법 |
|---|---|---|
| F1 | 검색어에서 직군 이름, 비슷한 말, 지역을 읽어 그 목록으로 안내한다. 모르는 말이 섞이면 상품명·메이트 이름부터 찾는다. DB는 그대로 (`src/lib/products/search-words.ts`) | `/products`에서 "사회자", "MC", "서울 축가", "없는말" 검색. `search-words.test.ts`, `public.spec.ts` |
| F2 | 예약 변경 화면은 아무것도 고르지 않은 상태로 시작하고 "날짜 변경"이 위에 있다. 고르기 전에는 버튼이 눌리지 않고 이유가 보인다 | 내 예약 → 취소·변경 요청. `reservation-change.spec.ts` |
| F3 | "메이트 검토" → "전문가 검토", "프로그램 신청 관리" → "예약 관리", 운영 설정의 "유료 프로그램" → "실제 결제", "ROUNDI은" → "ROUNDI는"(하단·환불·개인정보) | `/terms`, `/privacy`, `/refund`, `/signup`, `/admin/launch` |
| F4 | 예산 구성에 메이트가 없으면 한 번만 안내하고, 고른 직군과 직군 목록으로 이어진다. 일부만 없으면 한 줄로 모아 알린다. "생기면 알려주세요"는 계획만 (`NOTES.md`) | `/plan` 2027-05-22, 서울, 500만원. `event-plan.spec.ts` |
| F5 | 예산 선의 끝을 5,000만원으로 바꿨다 | `/plan` |
| F6 | 가입 메일 안내와 링크 오류 화면에 "메일 다시 받기". 한 기기에서 1분에 한 번, 가입 여부를 알 수 없는 같은 문구 | `/check-email?type=signup`, `/auth-error?type=recovery`. `public.spec.ts` |
| F7 | 하단 사업자 정보를 "사업자 정보 보기"로 접었다. 한 번 누르면 모두 보인다 | 모든 화면 하단. `public.spec.ts` |
| C1~C3 | 확인 결과는 `NOTES.md` | |
