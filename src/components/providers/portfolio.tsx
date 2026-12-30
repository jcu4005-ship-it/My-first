import { Photo } from "@/components/media/photo";
import { publicImageUrl } from "@/lib/storage/images";

type Shot = { path: string; alt: string };
type Work = { url: string; title: string; caption: string };

/** 작업 사진과 작품 링크. 사진을 누르면 새 창에서 크게 본다 */
export function Portfolio({ name, photos, links }: { name: string; photos: Shot[]; links: Work[] }) {
  return (
    <>
      {photos.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-2">
          {photos.map((f, i) => {
            const url = publicImageUrl("product-photos", f.path);
            return url && (
              <li key={f.path} className={photos.length % 2 === 1 && i === 0 ? "col-span-2" : undefined}>
                <a href={url} target="_blank" rel="noopener" className={`relative block overflow-hidden bg-muted ${photos.length % 2 === 1 && i === 0 ? "aspect-[4/3]" : "aspect-[4/5]"}`} data-testid="portfolio-photo"><Photo src={url} alt={f.alt || `${name} 작업 사진 ${i + 1}`} sizes="(min-width: 1024px) 480px, 100vw" fallback={null} /></a>
              </li>
            );
          })}
        </ul>
      )}
      {links.length > 0 && (
        <ul className="mt-3">
          {links.map((l, n) => (
            <li key={n} className="border-t border-border py-1.5 first:border-t-0"><a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 max-w-full items-center text-[15px] underline underline-offset-4 [overflow-wrap:anywhere]">{l.title || l.url}</a>{l.caption && <span className="block pb-1.5 text-[14px] text-muted-foreground">{l.caption}</span>}</li>
          ))}
        </ul>
      )}
    </>
  );
}
