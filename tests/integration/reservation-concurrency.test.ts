import { beforeAll, describe, expect, it } from "vitest";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { createMember, dbQuery } from "../support/fixtures";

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
    expect(open as string[]).not.toContain(day); // 고객에게는 마감으로 보인다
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
});
