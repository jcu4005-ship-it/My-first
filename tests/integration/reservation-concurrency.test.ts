import { beforeAll, describe, expect, it } from "vitest";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { createMember, dbQuery, type TestMember as Member } from "../support/fixtures";

/**
 * 동시성: 같은 날짜에 대기 중인 여러 요청을 메이트가 동시에 수락해도 확정은 1건뿐이어야 한다.
 * 실제 Supabase(PostgREST) 연결로 병렬 호출한다.
 */
async function seedProduct(providerId: string, title: string, days: string[]) {
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [providerId]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', '{서울}', 100000, '행사 7일 전까지 취소 가능') returning id`,
    [productId, title],
  );
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  for (const day of days) await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [productId, day]);
  return { productId, slug };
}

async function seed() {
  const provider = await createMember("ccprov");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '동시성 시험')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const day = addDays(kstToday(), 10);
  const { productId, slug } = await seedProduct(provider.id, "동시성 상품", [day]);
  return { provider, productId, slug, day };
}

describe("예약 동시성", () => {
  beforeAll(requireTestEnv);

  it("같은 날짜 요청 5건을 동시에 수락해도 날짜를 잡는 것은 정확히 1건이다", async () => {
    const { provider, productId, slug, day } = await seed();
    const customers = await Promise.all([1, 2, 3, 4, 5].map((n) => createMember(`cccust${n}`)));
    for (const c of customers) {
      const { error } = await c.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" });
      expect(error).toBeNull();
    }
    const { data: list } = await provider.client.rpc("provider_reservations", { p_status: "requested" });
    const ids = (list as { id: string }[]).map((r) => r.id);
    expect(ids).toHaveLength(5);

    const results = await Promise.all(ids.map((id) => provider.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" })));
    const ok = results.filter((r) => !r.error).length;
    expect(ok).toBe(1);

    const rows = await dbQuery<{ status: string; n: string }>("select status, count(*)::text as n from public.product_reservations where product_id = $1 group by status", [productId]);
    const byStatus = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
    expect(byStatus).toEqual({ awaiting_payment: 1, requested: 4 }); // 결제될 때까지 나머지 요청은 남는다
    const { data: open } = await customers[0].client.rpc("public_product_open_days", { p_slug: slug });
    expect((open as { day: string }[]).map((d) => d.day)).not.toContain(day); // 고객에게는 마감으로 보인다
  });

  it("같은 고객이 같은 날짜를 동시에 여러 번 요청해도 대기 요청은 1건이다", async () => {
    const { productId, slug, day } = await seed();
    const customer = await createMember("ccdup");
    const results = await Promise.all(Array.from({ length: 5 }, () => customer.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" })));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where product_id = $1", [productId]);
    expect(Number(n)).toBe(1);
  });

  it("승인 요청 두 건이 같은 새 날짜로 동시에 변경돼도 한 건만 성공한다", async () => {
    const { provider, productId, slug, day } = await seed();
    const newDay = addDays(kstToday(), 20);
    const day2 = addDays(kstToday(), 12);
    await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open'), ($1, $3, 'open')", [productId, newDay, day2]);
    const [a, b] = (await Promise.all([createMember("ccchgA"), createMember("ccchgB")])).map((m) => ({ ...m, held: "" }));
    await a.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" });
    await b.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day2, p_option_names: [], p_note: "" });
    const { data: list } = await provider.client.rpc("provider_reservations", { p_status: "requested" });
    for (const r of list as { id: string }[]) {
      const { error } = await provider.client.rpc("provider_respond_reservation", { p_id: r.id, p_action: "accept", p_note: "" });
      expect(error).toBeNull();
    }
    for (const m of [a, b]) { // 두 고객이 동시에 결제한다
      m.held = (await dbQuery<{ id: string }>("select id from public.product_reservations where product_id = $1 and customer_id = $2", [productId, m.id]))[0].id;
    }
    expect((await Promise.all([a, b].map((m) => m.client.rpc("customer_test_pay_reservation", { p_id: m.held })))).filter((r) => !r.error)).toHaveLength(2);
    const rows = await dbQuery<{ id: string; customer_id: string }>("select id, customer_id from public.product_reservations where product_id = $1 and status = 'accepted'", [productId]);
    expect(rows).toHaveLength(2);
    const changeIds: string[] = [];
    for (const m of [a, b]) {
      const r = rows.find((x) => x.customer_id === m.id)!;
      // 새 날짜가 열려 있어야 변경 요청 가능하므로 둘 다 요청 단계에서는 성공한다
      const { data, error } = await m.client.rpc("customer_request_reservation_change", { p_reservation_id: r.id, p_kind: "reschedule", p_new_day: newDay, p_reason: "" });
      expect(error).toBeNull();
      changeIds.push(data as string);
    }
    const results = await Promise.all(changeIds.map((id) => provider.client.rpc("provider_respond_reservation_change", { p_request_id: id, p_action: "approve", p_note: "" })));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where product_id = $1 and status = 'accepted' and event_day = $2", [productId, newDay]);
    expect(Number(n)).toBe(1);
  });

  it("한 메이트의 서로 다른 상품 4개를 같은 날 동시에 수락해도 날짜를 잡는 것은 1건이다", async () => {
    const { provider, slug, day } = await seed();
    const slugs = [slug];
    for (const n of [2, 3, 4]) slugs.push((await seedProduct(provider.id, `동시성 상품 ${n}`, [day])).slug);
    const customers = await Promise.all(slugs.map((_, n) => createMember(`ccmulti${n}`)));
    const ids = await Promise.all(customers.map(async (c, n) => {
      const { data, error } = await c.client.rpc("customer_request_reservation", { p_slug: slugs[n], p_day: day, p_option_names: [], p_note: "" });
      expect(error).toBeNull();
      return data as string;
    }));
    const results = await Promise.all(ids.map((id) => provider.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" })));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    const rows = await dbQuery<{ status: string; n: string }>("select status, count(*)::text as n from public.product_reservations where provider_id = $1 group by status", [provider.id]);
    expect(Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]))).toEqual({ awaiting_payment: 1, requested: 3 });
  });

  it("하루 2건으로 정한 메이트는 동시에 5건을 수락해도 정확히 2건만 잡힌다", async () => {
    const { provider, productId, slug, day } = await seed();
    const { error: capError } = await provider.client.rpc("provider_set_booking_capacity", { p_capacity: 2 });
    expect(capError).toBeNull();
    const customers = await Promise.all([1, 2, 3, 4, 5].map((n) => createMember(`cccap${n}`)));
    const ids = await Promise.all(customers.map(async (c) => (await c.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" })).data as string));
    const results = await Promise.all(ids.map((id) => provider.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" })));
    expect(results.filter((r) => !r.error)).toHaveLength(2);
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where product_id = $1 and status = 'awaiting_payment'", [productId]);
    expect(Number(n)).toBe(2);
  });

  it("같은 예약을 동시에 여러 번 결제해도 결제와 확정은 1건이다", async () => {
    const { provider, slug, day } = await seed();
    const c = await createMember("ccpay");
    const { data: id } = await c.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" });
    await provider.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" });
    const results = await Promise.all(Array.from({ length: 5 }, () => c.client.rpc("customer_test_pay_reservation", { p_id: id })));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.reservation_payments where reservation_id = $1", [id]);
    expect(Number(n)).toBe(1);
  });

  it("같은 날 두 고객: 기한이 지난 고객의 결제와 다음 고객의 수락·결제가 겹쳐도 한 명만 확정된다", async () => {
    const { provider, productId, slug, day } = await seed();
    const [late, next] = await Promise.all([createMember("cclate"), createMember("ccnext")]);
    const ask = async (m: typeof late) => (await m.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" })).data as string;
    const nextId = await ask(next);
    // 결제 기한이 1초 지난 예약. 정리 작업이 돌기 전 상태다
    const [{ id: lateId }] = await dbQuery<{ id: string }>(
      `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, starting_price, status, responded_at, payment_due_at)
       select p.id, p.published_version_id, p.provider_id, $2, $3, '기한 지남', 100000, 'awaiting_payment', now() - interval '1 day', now() - interval '1 second' from public.products p where p.id = $1 returning id`, [productId, late.id, day]);
    const [paidLate, accepted] = await Promise.all([
      late.client.rpc("customer_test_pay_reservation", { p_id: lateId }),
      provider.client.rpc("provider_respond_reservation", { p_id: nextId, p_action: "accept", p_note: "" }),
    ]);
    expect(paidLate.error?.message).toContain("결제 기한이 지났어요");
    expect(accepted.error).toBeNull();
    const both = await Promise.all([[late, lateId], [next, nextId]].map(([m, id]) => (m as typeof late).client.rpc("customer_test_pay_reservation", { p_id: id })));
    expect(both.filter((r) => !r.error)).toHaveLength(1);
    const rows = await dbQuery<{ id: string }>("select id from public.product_reservations where product_id = $1 and status = 'accepted'", [productId]);
    expect(rows.map((r) => r.id)).toEqual([nextId]);
  });

  it("DB에 확정 상태를 직접 동시에 넣어도 한도를 넘지 못한다", async () => {
    const { provider, productId, day } = await seed();
    const other = await seedProduct(provider.id, "동시성 상품 B", [day]);
    const customer = await createMember("ccdirect");
    const insert = (id: string) => dbQuery(
      `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
       select p.id, p.published_version_id, p.provider_id, $2, $3, '직접', 'accepted', now() from public.products p where p.id = $1`, [id, customer.id, day]);
    const results = await Promise.allSettled([productId, other.productId, productId, other.productId].map(insert));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  // ── 달력과 예약이 어긋나지 않는지 (4차 점검) ──
  const ask = async (m: Member, slug: string, day: string) => (await m.client.rpc("customer_request_reservation", { p_slug: slug, p_day: day, p_option_names: [], p_note: "" })).data as string;
  const accept = (p: Member, id: string) => p.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" });
  const confirm = async (p: Member, m: Member, slug: string, day: string) => {
    const id = await ask(m, slug, day);
    expect((await accept(p, id)).error).toBeNull();
    expect((await m.client.rpc("customer_test_pay_reservation", { p_id: id })).error).toBeNull();
    return id;
  };
  const move = async (m: Member, id: string, day: string) => (await m.client.rpc("customer_request_reservation_change", { p_reservation_id: id, p_kind: "reschedule", p_new_day: day, p_reason: "" })).data as string;
  const approve = (p: Member, id: string) => p.client.rpc("provider_respond_reservation_change", { p_request_id: id, p_action: "approve", p_note: "" });
  const setDays = (p: Member, product: string, day: string, state: string) => p.client.rpc("provider_set_product_days", { p_product_id: product, p_days: [day], p_state: state });
  const isOpen = async (m: Member, slug: string, day: string) => ((await m.client.rpc("public_product_open_days", { p_slug: slug })).data as { day: string }[]).some((d) => d.day === day);
  const status = async (id: string) => (await dbQuery<{ status: string }>("select status::text from public.product_reservations where id = $1", [id]))[0].status;
  const two = () => Promise.all([createMember("ccx"), createMember("ccy")]);

  it("거절하면 날짜는 계속 열려 있고, 확정하면 닫히고, 취소하면 다시 열린다", async () => {
    const { provider, slug, day } = await seed();
    const [a, b] = await two();
    await provider.client.rpc("provider_respond_reservation", { p_id: await ask(a, slug, day), p_action: "decline", p_note: "" });
    expect(await isOpen(a, slug, day)).toBe(true);
    const id = await confirm(provider, b, slug, day);
    expect(await isOpen(a, slug, day)).toBe(false);
    expect((await provider.client.rpc("provider_cancel_reservation", { p_reservation_id: id, p_reason: "개인 사정으로 취소합니다" })).error).toBeNull();
    expect(await isOpen(a, slug, day)).toBe(true);
  });

  it("확정이 2건인 날의 한도를 1건으로 줄이면 예약은 남고, 1건이 취소돼도 더 받지 않는다", async () => {
    const { provider, slug, day } = await seed();
    const [a, b] = await two();
    await provider.client.rpc("provider_set_booking_capacity", { p_capacity: 2 });
    const ids = [await confirm(provider, a, slug, day), await confirm(provider, b, slug, day)];
    expect((await provider.client.rpc("provider_set_booking_capacity", { p_capacity: 1 })).error).toBeNull();
    expect(await Promise.all(ids.map(status))).toEqual(["accepted", "accepted"]);
    const cancel = (id: string) => provider.client.rpc("provider_cancel_reservation", { p_reservation_id: id, p_reason: "개인 사정으로 취소합니다" });
    await cancel(ids[0]);
    expect(await isOpen(a, slug, day)).toBe(false);
    await cancel(ids[1]);
    expect(await isOpen(a, slug, day)).toBe(true);
  });

  it("메이트가 닫은 날: 확정 예약은 그대로, 대기 요청은 수락할 수 없고, 취소돼도 저절로 열리지 않는다", async () => {
    const { provider, productId, slug, day } = await seed();
    const [a, b] = await two();
    await provider.client.rpc("provider_set_booking_capacity", { p_capacity: 2 });
    const held = await confirm(provider, a, slug, day), waiting = await ask(b, slug, day);
    expect((await setDays(provider, productId, day, "closed")).error).toBeNull();
    expect(await status(held)).toBe("accepted");
    expect((await accept(provider, waiting)).error?.message).toContain("더 이상 열려 있지 않아요");
    expect((await setDays(provider, productId, day, "open")).error).toBeNull();
    expect((await setDays(provider, productId, day, "clear")).error?.message).toContain("지울 수 없어요");
    await setDays(provider, productId, day, "closed");
    await provider.client.rpc("provider_cancel_reservation", { p_reservation_id: held, p_reason: "개인 사정으로 취소합니다" });
    expect(await isOpen(a, slug, day)).toBe(false);
  });

  it("날짜를 옮기면 옛 날짜는 열리고 새 날짜는 닫힌다. 새 날짜가 그 사이 닫혔으면 옮기지 않는다", async () => {
    const { provider, productId, slug, day } = await seed();
    const [a] = await two(), to = addDays(day, 5), shut = addDays(day, 6);
    await setDays(provider, productId, to, "open");
    await setDays(provider, productId, shut, "open");
    const id = await confirm(provider, a, slug, day);
    expect((await approve(provider, await move(a, id, to))).error).toBeNull();
    expect([await isOpen(a, slug, day), await isOpen(a, slug, to)]).toEqual([true, false]);
    const c = await move(a, id, shut);
    await setDays(provider, productId, shut, "closed");
    expect((await approve(provider, c)).error?.message).toContain("열려 있지 않아요");
    expect(await isOpen(a, slug, to)).toBe(false);
  });

  it("날짜 변경 승인과 다른 상품의 수락이 같은 날에 겹쳐도 한 건만 잡힌다", async () => {
    const { provider, productId, slug, day } = await seed();
    const [a, b] = await two(), to = addDays(day, 5);
    await setDays(provider, productId, to, "open");
    const other = await seedProduct(provider.id, "동시성 상품 C", [to]);
    const change = await move(a, await confirm(provider, a, slug, day), to), request = await ask(b, other.slug, to);
    const results = await Promise.all([approve(provider, change), accept(provider, request)]);
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where provider_id = $1 and event_day = $2 and status in ('accepted', 'awaiting_payment')", [provider.id, to]);
    expect(Number(n)).toBe(1);
  });

  it("수락과 날짜 닫기, 수락과 고객 취소가 겹쳐도 상태가 어긋나지 않는다", async () => {
    for (const other of ["close", "cancel"] as const) {
      const { provider, productId, slug, day } = await seed();
      const [a] = await two(), id = await ask(a, slug, day);
      const [took] = await Promise.all([accept(provider, id), other === "close" ? setDays(provider, productId, day, "closed") : a.client.rpc("customer_cancel_reservation", { p_id: id })]);
      const now = await status(id);
      if (other === "close") expect(now).toBe(took.error ? "requested" : "awaiting_payment");
      else expect(now).toBe("cancelled");
      expect(await isOpen(a, slug, day)).toBe(other === "cancel");
    }
  });

  it("날짜 변경으로 마감되면 기다리던 요청을 신청 순서대로 모두 거절하고, 사유 알림과 기록을 한 번씩 남긴다", async () => {
    const { provider, productId, slug, day } = await seed();
    const to = addDays(day, 5);
    await setDays(provider, productId, to, "open");
    const mover = await createMember("ccmove"), waiting = await Promise.all([1, 2, 3].map((n) => createMember(`ccwait${n}`)));
    const change = await move(mover, await confirm(provider, mover, slug, day), to);
    const ids: string[] = [];
    for (const w of waiting) ids.push(await ask(w, slug, to));
    const results = await Promise.all([1, 2, 3].map(() => approve(provider, change))); // 승인 버튼을 여러 번 눌러도
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(await Promise.all(ids.map(status))).toEqual(["declined", "declined", "declined"]);
    const logs = await dbQuery<{ target_id: string }>("select target_id from public.audit_logs where action = 'reservation.auto_decline' and target_id = any($1::uuid[]) order by (after ->> 'order')::int", [ids]);
    expect(logs.map((l) => l.target_id)).toEqual(ids);
    const told = await dbQuery<{ user_id: string; body: string }>("select user_id, body from public.notifications where kind = 'reservation.declined' and user_id = any($1::uuid[])", [waiting.map((w) => w.id)]);
    expect(told).toHaveLength(3);
    expect(told.every((t) => t.body.includes("날짜가 바뀌면서"))).toBe(true);
  });

  it("날짜 변경 승인과 새 요청·요청 취소가 겹쳐도, 마감된 날에 답 없는 요청이 남지 않는다", async () => {
    for (let i = 0; i < 4; i++) {
      const { provider, productId, slug, day } = await seed();
      const to = addDays(day, 5);
      await setDays(provider, productId, to, "open");
      const [a, b] = await two(), c = await createMember("cclate");
      const change = await move(a, await confirm(provider, a, slug, day), to), held = await ask(b, slug, to);
      const [ok, late] = await Promise.all([
        approve(provider, change),
        c.client.rpc("customer_request_reservation", { p_slug: slug, p_day: to, p_option_names: [], p_note: "" }),
        b.client.rpc("customer_cancel_reservation", { p_id: held }),
      ]);
      expect(ok.error).toBeNull();
      expect(["declined", "cancelled"]).toContain(await status(held));
      if (late.error) expect(late.error.message).toMatch(/방금 마감된|열어 둔 날짜만/);
      const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where provider_id = $1 and event_day = $2 and status = 'requested'", [provider.id, to]);
      expect(Number(n)).toBe(0);
    }
  });

  // ── 한 메이트의 예약은 그 메이트의 대기 요청에만 영향을 준다 (D-075) ──
  const pay = (m: Member, id: string) => m.client.rpc("customer_test_pay_reservation", { p_id: id });
  const people = (tag: string, n: number) => Promise.all(Array.from({ length: n }, (_, i) => createMember(`${tag}${i}`)));
  const row = async (id: string) => (await dbQuery<Record<string, unknown>>("select status::text, event_day::text, provider_note, responded_at::text, selected_options, starting_price from public.product_reservations where id = $1", [id]))[0];
  const capacity = (p: Member, n: number) => p.client.rpc("provider_set_booking_capacity", { p_capacity: n });

  it("A 메이트가 찬 날에 B 메이트의 예약이 확정돼도 A의 대기 고객은 그대로다", async () => {
    const day = addDays(kstToday(), 10);
    const [hold, low, b] = await Promise.all([seed(), seed(), seed()]);
    const [h1, h2, l1, l2, c] = await people("cciso", 5);
    // 결제를 기다리는 예약 때문에 찬 메이트
    const held = await ask(h1, hold.slug, day), waitHold = await ask(h2, hold.slug, day);
    expect((await accept(hold.provider, held)).error).toBeNull();
    // 확정 1건 뒤 하루 가능 수를 줄여서 찬 메이트
    await capacity(low.provider, 2);
    const kept = await confirm(low.provider, l1, low.slug, day), waitLow = await ask(l2, low.slug, day);
    await capacity(low.provider, 1);
    const before = await Promise.all([held, waitHold, kept, waitLow].map(row));
    await confirm(b.provider, c, b.slug, day);
    expect(await Promise.all([held, waitHold, kept, waitLow].map(row))).toEqual(before);
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.notifications where kind = 'reservation.declined' and user_id = any($1::uuid[])", [[h2.id, l2.id]]);
    expect(Number(n)).toBe(0);
  });

  it("A의 날짜 변경 승인과 B의 확정이 겹쳐도 각자의 대기 요청만 거절된다", async () => {
    const day = addDays(kstToday(), 10), to = addDays(day, 5);
    await Promise.all(Array.from({ length: 4 }, async (_, i) => {
      const [a, b, other] = await Promise.all([seed(), seed(), seed()]);
      for (const m of [a, b, other]) await setDays(m.provider, m.productId, to, "open");
      const [mover, wa, cb, wb, o1, o2] = await people(`ccpar${i}`, 6);
      const change = await move(mover, await confirm(a.provider, mover, a.slug, day), to), waitA = await ask(wa, a.slug, to);
      const mine = await ask(cb, b.slug, to), waitB = await ask(wb, b.slug, to);
      const held = await ask(o1, other.slug, to), waitO = await ask(o2, other.slug, to);
      for (const [p, id] of [[b.provider, mine], [other.provider, held]] as const) expect((await accept(p, id)).error).toBeNull();
      const results = await Promise.all([approve(a.provider, change), pay(cb, mine)]);
      expect(results.map((r) => r.error)).toEqual([null, null]);
      expect(await Promise.all([waitA, waitB, waitO, held, mine].map(status))).toEqual(["declined", "declined", "requested", "awaiting_payment", "accepted"]);
      expect((await row(waitA)).provider_note).toContain("날짜가 바뀌면서");
      expect((await row(waitB)).provider_note).toContain("다른 예약이 확정");
    }));
  });

  it("하루 가능 수 변경이 수락·결제와 겹쳐도 한도를 넘지 않고, 확정된 예약과 다른 메이트의 요청은 그대로다", async () => {
    const day = addDays(kstToday(), 10);
    await Promise.all([[1, 2], [2, 1]].map(async ([from, next]) => {
      const [a, b] = await Promise.all([seed(), seed()]);
      const [c1, c2, c3, o1, o2] = await people(`cccapr${from}`, 5);
      await capacity(a.provider, from);
      const ids = [await ask(c1, a.slug, day), await ask(c2, a.slug, day), await ask(c3, a.slug, day)];
      const held = await ask(o1, b.slug, day), waiting = await ask(o2, b.slug, day);
      await accept(b.provider, held);
      const [cap] = await Promise.all([capacity(a.provider, next), ...ids.map((id) => accept(a.provider, id))]);
      expect(cap.error).toBeNull();
      const took = (await Promise.all(ids.map(status))).filter((s) => s === "awaiting_payment").length;
      expect(took).toBeGreaterThanOrEqual(1);
      expect(took).toBeLessThanOrEqual(2);
      await Promise.all([capacity(a.provider, from), ...[c1, c2, c3].map((m, i) => pay(m, ids[i]))]);
      const end = await Promise.all(ids.map(status));
      expect(end.filter((s) => s === "accepted")).toHaveLength(took); // 잡아 둔 예약은 모두 확정된다
      expect(await Promise.all([held, waiting].map(status))).toEqual(["awaiting_payment", "requested"]);
    }));
  });

  it("확정된 예약만 세어 거절한다: 결제 대기로 찬 동안은 기다리게 하고, 다 확정되면 한 번씩 알린다", async () => {
    const { provider, slug, day } = await seed();
    const second = await seedProduct(provider.id, "다른 상품", [day]);
    await capacity(provider, 2);
    const [c1, c2, w1, w2, w3] = await people("cctwo", 5);
    const ids = [await ask(c1, slug, day), await ask(c2, slug, day)];
    const waiting = [await ask(w1, slug, day), await ask(w2, second.slug, day), await ask(w3, slug, day)];
    for (const id of ids) expect((await accept(provider, id)).error).toBeNull();
    expect((await pay(c1, ids[0])).error).toBeNull();
    expect(await Promise.all(waiting.map(status))).toEqual(["requested", "requested", "requested"]); // 두 번째 예약은 결제되지 않을 수도 있다
    await Promise.all([1, 2, 3].map(() => pay(c2, ids[1])));
    expect(await Promise.all([...ids, ...waiting].map(status))).toEqual(["accepted", "accepted", "declined", "declined", "declined"]);
    const told = await dbQuery<{ user_id: string; body: string }>("select user_id, body from public.notifications where kind = 'reservation.declined' and user_id = any($1::uuid[])", [[w1.id, w2.id, w3.id]]);
    expect(told).toHaveLength(3);
    expect(told.find((t) => t.user_id === w2.id)!.body).toContain("다른 상품"); // 내가 요청한 상품 이름으로 알린다
    const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where provider_id = $1 and status = 'accepted'", [provider.id]);
    expect(Number(n)).toBe(2);
  });

  it("하루 2건: 날짜를 옮기면 옛 날짜에 한 자리가 생기고 새 날짜는 한 자리가 준다. 취소하면 다시 예약할 수 있다", async () => {
    const { provider, productId, slug, day } = await seed();
    const to = addDays(day, 5), load = async (d: string) => Number((await dbQuery<{ n: number }>("select private.mate_day_load($1, $2) as n", [provider.id, d]))[0].n);
    await setDays(provider, productId, to, "open");
    await capacity(provider, 2);
    const [a, b, c, d] = await people("ccboth", 4);
    const moved = await confirm(provider, a, slug, day), stays = await confirm(provider, b, slug, day), there = await confirm(provider, c, slug, to);
    const keep = await Promise.all([stays, there].map(row));
    expect([await load(day), await load(to), await isOpen(d, slug, day), await isOpen(d, slug, to)]).toEqual([2, 1, false, true]);
    expect((await approve(provider, await move(a, moved, to))).error).toBeNull();
    expect([await load(day), await load(to), await isOpen(d, slug, day), await isOpen(d, slug, to)]).toEqual([1, 2, true, false]);
    expect((await provider.client.rpc("provider_cancel_reservation", { p_reservation_id: moved, p_reason: "개인 사정으로 취소합니다" })).error).toBeNull();
    expect([await load(to), await isOpen(d, slug, to)]).toEqual([1, true]);
    expect(await status(await confirm(provider, d, slug, to))).toBe("accepted");
    expect(await Promise.all([stays, there].map(row))).toEqual(keep); // 이미 확정된 예약은 한 글자도 바뀌지 않는다
  });

  it("상품 문의를 동시에 여러 번 보내도 상품마다 하나, 하루 10개를 넘지 않는다", async () => {
    const { provider, slug } = await seed(), c = await createMember("ccinq");
    const send = (s: string) => c.client.rpc("ask_product_inquiry", { p_slug: s, p_question: "야외에서도 진행하시나요?" });
    expect((await Promise.all([1, 2, 3, 4].map(() => send(slug)))).filter((r) => !r.error)).toHaveLength(1);
    const slugs: string[] = [];
    for (let i = 0; i < 12; i++) slugs.push((await seedProduct(provider.id, `문의 상품 ${i}`, [])).slug);
    expect((await Promise.all(slugs.map(send))).filter((r) => !r.error)).toHaveLength(9);
  });

  it("메일 대기줄을 여러 곳에서 동시에 가져가도 같은 메일을 두 번 받지 않는다", async () => {
    const m = await createMember("ccmail");
    await dbQuery("insert into public.notifications (user_id, kind, title, body, link) select $1, 'support_reply', '제목', '', '/me' from generate_series(1, 12)", [m.id]);
    await dbQuery("insert into public.notification_emails (notification_id, user_id, kind, expires_at) select id, user_id, kind, now() + interval '1 hour' from public.notifications where user_id = $1", [m.id]);
    await dbQuery("update public.app_settings set email_notifications_enabled = true where id");
    try {
      const got = await Promise.all([1, 2, 3, 4].map(() => dbQuery<{ email_id: string; address: string }>("select email_id, address from public.claim_notification_emails(5, 1000)")));
      const mine = got.flat().filter((x) => x.address === m.email).map((x) => x.email_id);
      expect(mine).toHaveLength(12);
      expect(new Set(mine).size).toBe(12);
    } finally {
      await dbQuery("update public.app_settings set email_notifications_enabled = false where id");
    }
  });

  it("메일을 보내다 서버가 계속 멈춰도, 여러 곳에서 겹쳐 가져가도 시도는 5번까지다", async () => {
    const m = await createMember("ccfive");
    const [{ id }] = await dbQuery<{ id: string }>("insert into public.notifications (user_id, kind, title, body, link) values ($1, 'support_reply', '제목', '', '/me') returning id", [m.id]);
    await dbQuery("insert into public.notification_emails (notification_id, user_id, kind, expires_at) values ($1, $2, 'support_reply', now() + interval '1 hour')", [id, m.id]);
    await dbQuery("update public.app_settings set email_notifications_enabled = true where id");
    try {
      let given = 0;
      for (let round = 0; round < 8; round++) {
        const got = await Promise.all([1, 2, 3].map(() => dbQuery<{ address: string }>("select address from public.claim_notification_emails(50, 100000)")));
        given += got.flat().filter((x) => x.address === m.email).length;
        await dbQuery("update public.notification_emails set claimed_at = now() - interval '11 minutes' where user_id = $1 and status = 'sending'", [m.id]); // 결과를 적지 못하고 멈춤
      }
      expect(given).toBe(5);
      expect(await dbQuery("select status, attempts, error from public.notification_emails where user_id = $1", [m.id])).toEqual([{ status: "failed", attempts: 5, error: "gave_up" }]);
    } finally {
      await dbQuery("update public.app_settings set email_notifications_enabled = false where id");
    }
  });

  it("판매 중지와 문의가 겹쳐도, 멈춘 상품에 답을 기다리는 문의가 남지 않는다", async () => {
    for (let round = 0; round < 4; round++) {
      const { provider, productId, slug } = await seed();
      const customers = await Promise.all([1, 2, 3].map((i) => createMember(`ccstop${round}${i}`)));
      const ask = (c: Member) => c.client.rpc("ask_product_inquiry", { p_slug: slug, p_question: "야외에서도 진행하시나요?" });
      await Promise.all([ask(customers[0]), ask(customers[1]), provider.client.rpc("provider_set_product_archived", { p_product_id: productId, p_archived: true }), ask(customers[2])]);
      const all = await dbQuery<{ status: string; closed_reason: string; told: string }>(
        "select q.status, q.closed_reason, (select count(*) from public.notifications n where n.user_id = q.customer_id and n.kind = 'inquiry.closed') as told from public.product_inquiries q where q.product_id = $1", [productId]);
      expect(all.every((q) => q.status === "closed" && q.closed_reason === "stopped" && Number(q.told) === 1)).toBe(true);
      expect((await ask(await createMember(`ccstopz${round}`))).error?.message).toContain("판매하지 않는 상품");
    }
  });

  it("판매 중지와 예약 요청·수락이 겹쳐도, 확정된 예약은 남고 멈춘 상품은 더 확정되지 않는다", async () => {
    // 결제를 받는 환경에서는 수락하면 확정이 아니라 결제 대기가 된다
    const [{ on }] = await dbQuery<{ on: boolean }>("select test_payments_enabled as on from public.app_settings where id");
    for (let round = 0; round < 3; round++) {
      const { provider, productId, slug, day } = await seed(), next = addDays(day, 1);
      await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [productId, next]);
      const [a, b] = await Promise.all([1, 2].map((i) => createMember(`ccsell${round}${i}`)));
      const ask = (c: Member, d: string) => c.client.rpc("customer_request_reservation", { p_slug: slug, p_day: d, p_note: "", p_option_names: [] });
      const first = (await ask(a, day)).data as string;
      const accept = (id: string) => provider.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" });
      const [accepted] = await Promise.all([accept(first), provider.client.rpc("provider_set_product_archived", { p_product_id: productId, p_archived: true }), ask(b, next)]);
      const [{ status }] = await dbQuery<{ status: string }>("select status from public.product_reservations where id = $1", [first]);
      expect(status).toBe(accepted.error ? "requested" : on ? "awaiting_payment" : "accepted");
      for (const r of await dbQuery<{ id: string }>("select id from public.product_reservations where product_id = $1 and status = 'requested'", [productId])) {
        expect((await accept(r.id)).error?.message).toContain("수락할 수 없어요");
      }
      expect((await ask(b, next)).error).not.toBeNull();
    }
  });

  it("기한이 끝나는 순간 수락과 자동 마감이 겹쳐도 결과는 하나이고, 알림은 그 결과와 맞는다", async () => {
    await dbQuery("update public.app_settings set answer_deadline_enabled = true where id"); // 운영 기본값은 꺼짐 (D-078)
    for (const left of [0, 150, 300, 450]) { // 기한까지 남은 시간(ms). 수락은 0~300ms 사이에 들어간다
      const { provider, productId, day } = await seed();
      const customer = await createMember("ccdue");
      const [{ id }] = await dbQuery<{ id: string }>(
        `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, starting_price, requested_at)
         select id, published_version_id, provider_id, $2, $3, '기한 시험', 100000, now() - interval '48 hours' + $4 * interval '1 millisecond' from public.products where id = $1 returning id`,
        [productId, customer.id, day, left],
      );
      const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
      const sweep = () => dbQuery("select private.expire_stale_reservations()");
      const [accept] = await Promise.all([wait(200).then(() => provider.client.rpc("provider_respond_reservation", { p_id: id, p_action: "accept", p_note: "" })), ...[0, 100, 200, 220, 300].map((ms) => wait(ms).then(sweep))]);
      await wait(400);
      await sweep();
      const [{ status, expired }] = await dbQuery<{ status: string; expired: boolean }>("select status, expired_at is not null as expired from public.product_reservations where id = $1", [id]);
      expect([status, expired]).toEqual(accept.error ? ["declined", true] : ["awaiting_payment", false]);
      const told = await dbQuery<{ kind: string }>("select kind from public.notifications where user_id = any($1::uuid[]) and kind in ('reservation.expired', 'reservation.answer_missed', 'reservation.awaiting_payment') order by kind", [[customer.id, provider.id]]);
      expect(told.map((t) => t.kind)).toEqual(accept.error ? ["reservation.answer_missed", "reservation.expired"] : ["reservation.awaiting_payment"]);
      if (left === 0) expect(accept.error?.message).toMatch(/기한이 지나|이미 처리된/);
    }
  });
});
