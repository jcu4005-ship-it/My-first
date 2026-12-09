import { describe, expect, it } from "vitest";

import { buildNaverAuthorizeUrl, newOAuthState, parseNaverCookie, parseNaverProfile } from "@/lib/auth/naver";

describe("네이버 로그인 도우미", () => {
  it("로그인 주소에 필요한 값이 들어간다", () => {
    const url = new URL(buildNaverAuthorizeUrl({ clientId: "abc", redirectUri: "https://roundi.kr/auth/naver/callback", state: "s1" }));
    expect(url.origin + url.pathname).toBe("https://nid.naver.com/oauth2.0/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("abc");
    expect(url.searchParams.get("redirect_uri")).toBe("https://roundi.kr/auth/naver/callback");
    expect(url.searchParams.get("state")).toBe("s1");
  });

  it("state 는 매번 다른 48자리 값", () => {
    const a = newOAuthState();
    expect(a).toMatch(/^[0-9a-f]{48}$/);
    expect(newOAuthState()).not.toBe(a);
  });

  it("프로필에서 아이디와 이메일을 꺼낸다 (이메일은 소문자로)", () => {
    expect(parseNaverProfile({ resultcode: "00", message: "success", response: { id: "n1", email: " Hello@Naver.com ", nickname: "x" } })).toEqual({ id: "n1", email: "hello@naver.com" });
  });

  it("이메일이 없거나 실패 응답이면 null", () => {
    expect(parseNaverProfile({ resultcode: "00", response: { id: "n1" } })).toBeNull();
    expect(parseNaverProfile({ resultcode: "024", message: "Authentication failed" })).toBeNull();
    expect(parseNaverProfile({ resultcode: "00", response: { id: "n1", email: "not-an-email" } })).toBeNull();
    expect(parseNaverProfile(null)).toBeNull();
    expect(parseNaverProfile("x")).toBeNull();
  });

  it("쿠키 값 검증: state 모양이 틀리면 거부", () => {
    const state = "a".repeat(48);
    expect(parseNaverCookie(JSON.stringify({ state, next: "/me", invite: "ABC" }))).toEqual({ state, next: "/me", invite: "ABC" });
    expect(parseNaverCookie(JSON.stringify({ state: "short" }))).toBeNull();
    expect(parseNaverCookie("not json")).toBeNull();
    expect(parseNaverCookie(undefined)).toBeNull();
  });
});
