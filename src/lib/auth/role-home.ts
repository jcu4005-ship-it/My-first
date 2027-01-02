import type { AppRole } from "./session";

/**
 * 로그인 직후 "내 역할의 첫 화면". 서로 다른 세 가지 서비스의 입구입니다.
 *  - 관리자(admin): 운영 대시보드 (2단계 인증이 없으면 인증 화면으로 이어짐)
 *  - 메이트(host): 메이트 공간
 *  - 그 외(참가자): 마이 페이지
 * 여러 역할이 있으면 위쪽이 우선이고, 머리글의 "화면 전환" 링크로 다른 역할 화면으로 갈 수 있습니다.
 * 가고 싶은 화면(next)을 미리 정한 경우에는 이 값을 쓰지 않습니다. (권한 검사는 이 값과 무관하게 서버·DB가 합니다.)
 */
export function roleHome(roles: readonly AppRole[] | readonly string[]): "/admin" | "/host" | "/me" {
  if (roles.includes("admin")) return "/admin";
  if (roles.includes("host")) return "/host";
  return "/me";
}
