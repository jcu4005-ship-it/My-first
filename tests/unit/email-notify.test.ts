import { describe, expect, it, vi } from "vitest";

import { drainEmails, emailConfig, sendOne, type Claimed, type Outcome } from "@/lib/notify/email";
import { composeEmail, emailText } from "@/lib/notify/email-text";

const config = { apiKey: "test", from: "a <no-reply@test.local>", site: "https://test.local/", service: "시험" };
const mail = (over: Partial<Claimed> = {}): Claimed => ({ email_id: 7, kind: "reservation.requested", link: "/provider/reservations", address: "m@test.local", attempt: 1, ...over });
const reply = (status: number, body: unknown = { id: "x1" }) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("알림 메일 문구", () => {
  it("종류별로 정한 문장을 쓰고, 모르는 종류도 안전한 문장이 나온다", () => {
    expect(emailText("reservation.requested").subject).toBe("새 예약 요청이 도착했습니다");
    expect(emailText("reservation.admin_cancelled").subject).toBe("예약이 취소되었습니다");
    expect(emailText("quote.accepted").subject).toContain("금액 제안");
    expect(emailText("something.new").subject).toBe("새 알림이 있습니다");
  });
  it("링크는 우리 사이트 안으로만 간다", () => {
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", null]) {
      const m = composeEmail("chat.message", bad, config.site, "시험");
      expect(m.text).toContain("https://test.local/me/notifications");
      expect(m.html).not.toContain("evil");
    }
    expect(composeEmail("chat.message", '/chat/1"><b>', config.site, "시험").html).not.toContain("<b>");
  });
});

describe("알림 메일 발송", () => {
  it("키, 보내는 주소, 사이트 주소 가운데 하나라도 없으면 설정이 없는 것으로 본다", () => {
    expect(emailConfig({}, "시험")).toBeNull();
    expect(emailConfig({ EMAIL_API_KEY: "k", EMAIL_FROM: "f" }, "시험")).toBeNull();
    expect(emailConfig({ EMAIL_API_KEY: "k", EMAIL_FROM: "f", NEXT_PUBLIC_SITE_URL: "https://test.local" }, "시험")).not.toBeNull();
  });
  it("같은 메일은 늘 같은 중복 방지 번호로 보내고, 본문에 주소를 적지 않는다", async () => {
    const f = reply(200);
    expect(await sendOne(config, mail(), f)).toEqual({ result: "sent", providerId: "x1" });
    await sendOne(config, mail({ attempt: 2 }), f);
    const calls = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
    expect(calls.map(([, r]) => (r.headers as Record<string, string>)["Idempotency-Key"])).toEqual(["notification-email-7", "notification-email-7"]);
    const body = JSON.parse(calls[0][1].body as string);
    expect(body.to).toEqual(["m@test.local"]);
    expect(body.html + body.text + body.subject).not.toContain("m@test.local");
  });
  it("주소·내용 오류는 그만두고, 한도·키·장애·끊김은 다시 보낸다", async () => {
    for (const s of [400, 422]) expect((await sendOne(config, mail(), reply(s))).result).toBe("failed");
    for (const s of [401, 403, 429, 500, 503]) expect(await sendOne(config, mail(), reply(s))).toEqual({ result: "retry", error: `http_${s}` });
    expect(await sendOne(config, mail(), vi.fn(async () => { throw new Error("m@test.local refused"); }) as unknown as typeof fetch)).toEqual({ result: "retry", error: "network" }); // 오류 글에 든 주소를 남기지 않는다
  });
  it("시험 주소를 정하면 다른 사람에게는 요청조차 보내지 않는다", async () => {
    const f = reply(200), only = { ...config, testTo: "Owner@test.local" };
    expect(await sendOne(only, mail(), f)).toEqual({ result: "skipped", error: "test_only" });
    expect(f).not.toHaveBeenCalled();
    expect((await sendOne(only, mail({ address: "owner@test.local" }), f)).result).toBe("sent");
  });
  it("하나가 실패해도 나머지를 계속 보내고 결과를 모두 적는다", async () => {
    const done: [number, Outcome][] = [];
    let n = 0;
    const f = vi.fn(async () => new Response("{}", { status: ++n === 1 ? 500 : 200 })) as unknown as typeof fetch;
    const count = await drainEmails(config, { claim: async () => [mail({ email_id: 1 }), mail({ email_id: 2 })], finish: async (id, o) => { done.push([id, o]); } }, f);
    expect(count).toEqual({ sent: 1, retry: 1, failed: 0, skipped: 0 });
    expect(done.map(([id, o]) => [id, o.result])).toEqual([[1, "retry"], [2, "sent"]]);
  });
});
