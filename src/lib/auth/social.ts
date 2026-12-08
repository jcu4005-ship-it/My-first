/**
 * 간편 로그인(카카오) 켜짐 여부. 카카오 앱과 Supabase 설정이 끝난 뒤에 NEXT_PUBLIC_KAKAO_LOGIN=on 으로 켭니다.
 * 꺼져 있으면 버튼이 보이지 않아, 설정 전에는 아무도 막다른 길로 가지 않습니다.
 */
export const kakaoLoginEnabled = () => process.env.NEXT_PUBLIC_KAKAO_LOGIN === "on";

/** 초대 코드 형식(링크에서 받은 값을 그대로 믿지 않고 모양만 확인) */
export function cleanInvite(raw: unknown): string {
  return typeof raw === "string" && /^[A-Za-z0-9-]{1,20}$/.test(raw) ? raw.toUpperCase() : "";
}
