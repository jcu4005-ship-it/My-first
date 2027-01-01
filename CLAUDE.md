@AGENTS.md

## 작업을 시작할 때마다 (대표 지시 2027-01-01)

1. 아래를 실행해 최신 피드백을 읽고, 새 항목을 처리한다.

   ```
   git fetch origin claude/home-category-design
   git show origin/claude/home-category-design:docs/feedback/INBOX.md
   ```

2. "대표에게 물어볼 것"은 먼저 물어보고, 답을 받기 전에는 바꾸지 않는다.
3. "바로 고칠 것"은 위에서부터 작업 브랜치에서 고치고 미리보기로 보여 준다.
4. 끝난 항목은 `docs/feedback/DONE.md`에 번호, 고친 내용, 확인 방법을 적는다. `INBOX.md`는 고치지 않는다.
5. `main` 병합, 운영 배포, 결제·예약·권한·DB 구조 변경은 대표가 승인한 뒤에만 한다.
