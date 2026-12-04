/**
 * 사진이 없을 때 쓰는 브랜드 블루 표지. 로운디의 "원"을 겹친 고리와 이름 첫 글자로만 구성합니다.
 * (실제 사진이 들어오면 이 자리는 사진으로 바뀝니다. 글·숫자는 넣지 않아요.)
 */
const SHADES = [
  { bg: "#193B63", ring: "#7FA3CC" },
  { bg: "#234B7A", ring: "#9DB9DA" },
  { bg: "#12294A", ring: "#6F93BF" },
  { bg: "#2C5A8C", ring: "#B3CBE6" },
] as const;

function pick(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SHADES[h % SHADES.length];
}

export function BlueCover({ seed, initial, large }: { seed: string; initial: string; large?: boolean }) {
  const c = pick(seed);
  return (
    <span aria-hidden className="absolute inset-0 flex items-center justify-center overflow-hidden" style={{ backgroundColor: c.bg }}>
      <svg viewBox="0 0 200 200" className="absolute -right-[18%] -bottom-[30%] w-[95%] opacity-40" fill="none" stroke={c.ring} strokeWidth="1">
        {[28, 48, 68, 88, 108].map((r) => (
          <circle key={r} cx="100" cy="100" r={r} />
        ))}
      </svg>
      <svg viewBox="0 0 200 200" className="absolute -top-[22%] -left-[14%] w-[55%] opacity-25" fill="none" stroke={c.ring} strokeWidth="1">
        {[30, 50, 70, 90].map((r) => (
          <circle key={r} cx="100" cy="100" r={r} />
        ))}
      </svg>
      <span className={`relative font-display leading-none font-bold text-[#F4F1EA] ${large ? "text-[10rem]" : "text-[5.5rem]"}`}>{initial}</span>
    </span>
  );
}
