import Link from "next/link";
import { Check, Play } from "lucide-react";

import { Photo } from "@/components/media/photo";
import { WorkVideo } from "@/components/media/work-video";
import { Go } from "@/components/ui/go";
import type { ServiceKind } from "@/config/service-kind";
import { formatPrice } from "@/lib/format";

type Shot = { url: string | null; alt: string };
type Work = { url: string; title: string; caption: string };

/** 화면 폭을 꽉 채운 사진 모음. 첫 장은 크게, 나머지는 두 장씩 붙인다. 누르면 원본을 새 창에서 본다 */
export function Gallery({ title, note, photos, more, testId }: { title: string; note?: string; photos: Shot[]; more?: { href: string; text: string }; testId?: string }) {
  const shown = photos.filter((p) => p.url);
  if (shown.length === 0) return null;
  const lead = shown.length % 2 === 1;
  return (
    <section className="detail-sec" data-testid={testId}>
      <h2>{title}</h2>
      {note && <p className="mt-1 text-[14px] text-muted-foreground">{note}</p>}
      <ul className="gallery mt-4">
        {shown.map((p, i) => <li key={p.url} className={lead && i === 0 ? "col-span-2" : undefined}><a href={p.url!} target="_blank" rel="noopener" className={`relative block overflow-hidden bg-muted ${lead && i === 0 ? "aspect-[3/2]" : "aspect-[4/5]"}`}><Photo src={p.url} alt={p.alt} sizes="(min-width: 1024px) 360px, 50vw" fallback={null} /></a></li>)}
      </ul>
      {more && <Link href={more.href} className="row mt-1 border-b border-border">{more.text}<Go /></Link>}
    </section>
  );
}

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** 메이트가 올린 영상과 작품 링크. 어디로 가는지 주소를 함께 적는다 */
export function Works({ title, name, videos, links, play }: { title: string; name: string; videos: string[]; links: Work[]; play: boolean }) {
  if (videos.length + links.length === 0) return null;
  return (
    <section className="detail-sec" data-testid="product-works">
      <h2>{title}</h2>
      {videos.map((v, i) => <WorkVideo key={v} src={v} label={`${name} 작업 영상 ${i + 1}`} className="mt-3" />)}
      <ul className="mt-2">
        {links.map((l, i) => (
          <li key={i} className="border-b border-border">
            <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="row gap-4! py-4">
              {play && <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--brand)] text-white"><Play className="size-5 fill-current" /></span>}
              <span className="min-w-0 flex-1"><span className="block text-[18px] leading-[1.45] font-semibold! [overflow-wrap:anywhere]">{l.title || l.caption || host(l.url)}</span><span className="block truncate text-[14px] text-muted-foreground">{[l.title && l.caption, host(l.url)].filter(Boolean).join(", ")}<span className="sr-only"> (새 창)</span></span></span>
              <Go />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 포함 내용. 음식은 가운데로 놓은 차림표, 물건은 번호, 나머지는 체크 목록 */
export function Includes({ title, items, kind }: { title: string; items: string[]; kind: ServiceKind }) {
  if (items.length === 0) return null;
  return (
    <section className="detail-sec" data-testid="product-inclusions">
      <h2 className={kind === "table" ? "text-center" : undefined}>{title}</h2>
      {kind === "table" ? (
        <ul className="mx-auto mt-5 max-w-sm text-center text-[18px] leading-[1.6]">{items.map((x, i) => <li key={i} className="border-b border-border py-3 break-keep first:border-t">{x}</li>)}</ul>
      ) : (
        <ul className="mt-3 text-[16px]">{items.map((x, i) => <li key={i} className="flex items-start gap-3 border-b border-border py-3">{kind === "goods" ? <span aria-hidden className="w-5 shrink-0 font-semibold! text-[var(--brand)]">{i + 1}</span> : <Check aria-hidden className="mt-1 size-4 shrink-0 text-[var(--brand)]" strokeWidth={2.4} />}{x}</li>)}</ul>
      )}
    </section>
  );
}

export function Options({ options }: { options: { name: string; extra_price: number; description: string }[] }) {
  if (options.length === 0) return null;
  return (
    <section className="detail-sec" data-testid="product-options">
      <h2>옵션</h2>
      <ul className="mt-3">
        {options.map((o, i) => (
          <li key={i} className="flex items-start justify-between gap-4 border-b border-border py-3 text-[16px]">
            <span><span className="font-semibold!">{o.name}</span>{o.description && <span className="mt-0.5 block text-muted-foreground">{o.description}</span>}</span>
            <span className="shrink-0 tabular-nums">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 사람을 보고 고르는 직군: 메이트의 한 줄 소개를 크게, 진행 스타일과 경력을 바로 아래에 */
export function Voice({ name, headline, styleLabel, styles }: { name: string; headline: string; styleLabel: string; styles: string[] }) {
  if (!headline && styles.length === 0) return null;
  return (
    <section className="detail-sec" data-testid="product-voice">
      {headline && <p className="text-[26px] leading-[1.4]! font-semibold! tracking-[-0.03em] break-keep">{headline}</p>}
      {headline && <p className="mt-2 text-[16px] text-muted-foreground">{name}</p>}
      <Styles label={styleLabel} styles={styles} />
    </section>
  );
}

export const Styles = ({ label, styles }: { label: string; styles: string[] }) => styles.length > 0 && <p className="mt-4 flex gap-4 text-[16px]" data-testid="product-styles"><span className="shrink-0 text-muted-foreground">{label}</span><span className="font-semibold! break-keep">{styles.join(", ")}</span></p>;

export function Career({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return <section className="detail-sec" data-testid="product-career"><h2>{title}</h2><p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{text}</p></section>;
}
