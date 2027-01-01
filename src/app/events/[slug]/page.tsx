import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EventHome } from "@/components/layout/event-home";
import { getCategoryTree } from "@/lib/categories/queries";
import { kstToday } from "@/lib/products/schedule";
import { readTrip } from "@/lib/trip";
import { EMPTY_TREE, openEvents } from "@/lib/categories/tree";

export const instant = false;

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = openEvents(await getCategoryTree().catch(() => EMPTY_TREE)).find((e) => e.slug === slug);
  return event ? { title: event.name, description: `${event.name}에 필요한 메이트를 한곳에서 찾아보세요.` } : { title: "준비 중인 행사", robots: { index: false } };
}

export default async function EventPage({ params, searchParams }: PageProps<"/events/[slug]">) {
  const { slug } = await params;
  const tree = await getCategoryTree();
  const event = openEvents(tree).find((e) => e.slug === slug);
  if (!event) redirect("/"); // 준비 중이거나 없는 행사는 첫 화면으로
  return <EventHome tree={tree} event={event} trip={slug === "wedding" ? readTrip(await searchParams, kstToday()) : undefined} />;
}
