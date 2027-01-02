import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { drainEmails, emailConfig, sendOne, type Claimed, type Outcome } from "@/lib/notify/email";
import { readEvent, verifyEvent } from "@/lib/notify/email-events";
import { composeEmail, emailText } from "@/lib/notify/email-text";

const config = { apiKey: "test", from: "a <no-reply@test.local>", site: "https://test.local/", service: "시험" };
const mail = (over: Partial<Claimed> = {}): Claimed => ({ email_id: 7, kind: "reservation.requested", link: "/provider/reservations", address: "m@test.local", attempt: 1, ...over });
const reply = (status: number, body: unknown = { id: "x1" }) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("알림 메일 문구", () => {
  it("종류별로 정한 문장을 쓰고, 모르는 종류도 안전한 문장이 나온다", () => {
    expect(emailText("reservation.requested").subject).toBe("새 예약 요청이 도착했습니다");
    expect(emailText("reservation.admin_cancelled").subject).toBe("예약이 취소되었습니다");
    expect(emailText("quote.accepted").subject).toContain("금액 제안");
    expect(emailText("inquiry.answered").subject).toContain("답변이 도착");
    for (const k of ["inquiry.closed", "inquiry.asked", "inquiry.other"]) expect(emailText(k).subject).not.toContain("답변이 도착"); // 답변이 등록됐을 때만 답변 메일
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
    const keys = calls.map(([, r]) => (r.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toMatch(/^notification-email-7-[0-9a-f]{12}$/);
    expect(keys[1]).toBe(keys[0]);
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
    expect(count).toEqual({ sent: 1, retry: 1, failed: 0, skipped: 0, quota: 0, release: 0 });
    expect(done.map(([id, o]) => [id, o.result])).toEqual([[1, "retry"], [2, "sent"]]);
  });
  it("받는 주소가 바뀌면 다른 번호로 보내고, 이미 나간 메일이라는 답은 보낸 것으로 적는다", async () => {
    const f = reply(200);
    await sendOne(config, mail(), f);
    await sendOne(config, mail({ address: "new@test.local" }), f);
    const keys = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.map(([, r]) => (r.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).not.toBe(keys[1]);
    expect((await sendOne(config, mail(), reply(409, { name: "invalid_idempotent_request" }))).result).toBe("sent");
    expect((await sendOne(config, mail(), reply(409, { name: "concurrent_idempotent_requests" }))).result).toBe("retry");
  });
  it("발송 서비스의 한도를 넘으면 나머지는 보내 보지 않고 돌려놓는다", async () => {
    const done: string[] = [];
    const f = reply(429, { name: "daily_quota_exceeded" });
    const claim = vi.fn(async () => [1, 2, 3].map((email_id) => mail({ email_id })));
    await drainEmails({ ...config, dailyCap: 7 }, { claim, finish: async (_, o) => { done.push(o.result); } }, f);
    expect(done).toEqual(["quota", "release", "release"]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith(20, 7);
    expect((await sendOne(config, mail(), reply(429, { name: "rate_limit_exceeded" }))).result).toBe("retry"); // 잠깐 빠른 것은 한도가 아니다
  });
});

describe("반송 소식", () => {
  const secret = `whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`, now = 1_800_000_000_000, time = String(now / 1000);
  const sign = (body: string, t = time) => `v1,${createHmac("sha256", "0123456789abcdef0123456789abcdef").update(`m1.${t}.${body}`).digest("base64")}`;
  it("서명이 맞고 새로운 것만 받는다", () => {
    const ok = { id: "m1", time, signature: `v1,AAAA ${sign("{}")}` };
    expect(verifyEvent(ok, "{}", secret, now)).toBe(true);
    expect(verifyEvent(ok, '{"a":1}', secret, now)).toBe(false);
    expect(verifyEvent(ok, "{}", `whsec_${Buffer.from("other").toString("base64")}`, now)).toBe(false);
    expect(verifyEvent(ok, "{}", secret, now + 6 * 60_000)).toBe(false);
    for (const signature of [null, "", "v1,", "v2,abc"]) expect(verifyEvent({ id: "m1", time, signature }, "{}", secret, now)).toBe(false);
  });
  it("영구 반송, 스팸 신고, 도착만 읽고 잠깐 받지 못한 것은 막지 않는다", () => {
    const ev = (type: string, bounce?: unknown) => readEvent(JSON.stringify({ type, data: { email_id: "x1", to: ["m@test.local"], bounce } }));
    expect(ev("email.bounced", { type: "Permanent" })).toEqual({ type: "bounced", providerId: "x1", address: "m@test.local" });
    expect(ev("email.bounced", { type: "Transient" })).toBeNull();
    expect(ev("email.complained")?.type).toBe("complained");
    expect(ev("email.delivered")?.type).toBe("delivered");
    expect(ev("email.opened")).toBeNull();
    expect(readEvent("not json")).toBeNull();
  });
});
