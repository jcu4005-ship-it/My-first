# 운영 DB 백업

무료 요금제에는 자동 백업이 없어, 운영 DB를 바꾸기 직전에 사본을 직접 만든다. 실제 고객과 예약이 늘면 Supabase Pro(매일 자동 백업)로 바꾼다.

## 만들기
1. GitHub 저장소 → Settings → Environments → production → Environment secrets 에 `BACKUP_PASSPHRASE`를 저장한다(처음 한 번). 20자 이상, 다른 곳에서 쓰지 않는 암호. **잃어버리면 파일을 열 수 없다.** GitHub에서는 저장한 값을 다시 볼 수 없으니 비밀번호 관리 앱에도 적어 둔다. 채팅, 문서, 코드에는 적지 않는다.
2. Actions → Production DB backup → Run workflow → `production` 입력 → 승인.
3. 초록색으로 끝나면 사본을 임시 DB에 되살려 모든 표의 건수와 내용이 같은 것까지 확인된 것이다.
4. 실행 화면 아래 Artifacts 의 `roundi-prod-backup`을 내려받아 개인 저장 공간에 둔다. GitHub에서는 14일 뒤 지워진다.

## 들어 있는 것
| 들어 있음 | 들어 있지 않음 |
|---|---|
| 회원 계정, 예약, 상품, 메이트, 설정 등 DB의 모든 자료와 구조 | 올린 사진과 사업자등록증 **파일 자체** (목록만 들어 있다), Supabase 로그인 설정, GitHub·Vercel 비밀값 |

저장소가 공개라 잠긴 파일은 GitHub에 로그인한 누구나 내려받을 수 있다. 그래서 암호를 길게 정한다. 실행 기록에는 자료도 건수도 남지 않는다.

## 되살리기
운영 DB를 되살리는 일은 그 뒤에 쌓인 자료를 덮어쓰므로 대표 승인 뒤에만 한다.

1. 내려받은 zip 을 풀고 연다: `gpg --decrypt -o backup.tar roundi-prod-backup.tar.gpg` 다음 `tar -xf backup.tar`
2. `raw/version.txt`의 단계까지 마이그레이션을 적용한 빈 DB를 준비한다.
3. `raw/data.sql`을 넣는다. 순서는 `scripts/production/backup.sh`의 `check_backup`과 같다.
4. 먼저 임시 DB나 새 프로젝트에서 확인하고, 운영에 옮길지는 그다음에 정한다.
