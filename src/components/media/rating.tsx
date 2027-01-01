import { Star } from "lucide-react";

/** 남긴 별점을 별 다섯 개로. 읽어 주는 말은 그대로 "별점 n점". */
export function Rating({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`별점 ${value}점`} className="inline-flex gap-0.5 align-middle">
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={`size-4 ${n <= value ? "fill-[#f0a92e] text-[#f0a92e]" : "text-[#c9c2b8]"}`} />)}
    </span>
  );
}
