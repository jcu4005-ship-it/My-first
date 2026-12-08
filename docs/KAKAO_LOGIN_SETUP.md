# 카카오 간편 로그인 설정 (대표 작업)

코드는 준비돼 있고, 아래 설정을 마친 뒤 `NEXT_PUBLIC_KAKAO_LOGIN=on` 으로 켜야 버튼이 보입니다. (키·시크릿은 채팅에 붙여넣지 말고 아래 화면에만 입력)

## 1. 카카오 개발자 (developers.kakao.com)
1. 로그인 → **내 애플리케이션** → **애플리케이션 추가하기** (앱 이름: 라운디, 사업자명: 대표 사업자)
2. **비즈 앱 전환**: 앱 설정 → 비즈니스 → 사업자등록증으로 전환 (이메일을 받으려면 필요)
3. **카카오 로그인** → 활성화 ON
4. **Redirect URI** 등록: `https://<Supabase 프로젝트 주소>/auth/v1/callback` (Supabase 화면에 그대로 표시됨)
5. **동의항목**: 닉네임, 카카오계정(이메일) → 이메일은 **필수 동의**로 설정
6. **보안 → Client Secret** 생성 후 사용 ON

## 2. Supabase (roundi-prod → Authentication → Sign In / Providers → Kakao)
- Enable ON
- Client ID = 카카오 **REST API 키**, Client Secret = 위에서 만든 시크릿
- Save

## 3. Vercel (Settings → Environment Variables, Production)
- `NEXT_PUBLIC_KAKAO_LOGIN` = `on` → 재배포

## 4. 확인
- 로그아웃 상태에서 `/login` 에 노란 카카오 버튼이 보이는지
- 새 카카오 계정으로 → 가입 확인 화면(초대 코드·닉네임·약관) → 가입 완료
- 관리자 계정은 기존처럼 이메일+2단계 인증 사용
