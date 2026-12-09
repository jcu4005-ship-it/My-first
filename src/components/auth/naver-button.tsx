/** 네이버 공식 초록색 버튼. 켜져 있을 때만 그립니다(src/lib/auth/naver.ts). 서버가 처리하는 주소로 이동합니다. */
export function NaverButton({ invite, next, label = "네이버로 시작하기" }: { invite?: string; next?: string; label?: string }) {
  const q = new URLSearchParams();
  if (invite) q.set("invite", invite);
  if (next) q.set("next", next);
  return (
    // 페이지가 아니라 서버 처리 주소라서 일반 링크를 씁니다
    <a
      href={`/auth/naver/start${q.size ? `?${q.toString()}` : ""}`}
      data-testid="naver-login"
      className="flex h-12 w-full items-center justify-center gap-2 bg-[#03C75A] text-[15px] font-bold text-white hover:brightness-95"
    >
      <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="#fff">
        <path d="M13.56 10.7 6.17 0H0v20h6.44V9.3L13.83 20H20V0h-6.44z" />
      </svg>
      {label}
    </a>
  );
}
