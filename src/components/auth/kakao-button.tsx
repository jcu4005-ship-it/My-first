import { kakaoSignInAction } from "@/app/(auth)/actions";

/** 카카오 공식 노란색 버튼. 켜져 있을 때만 그립니다(src/lib/auth/social.ts). */
export function KakaoButton({ invite, next, label = "카카오로 시작하기" }: { invite?: string; next?: string; label?: string }) {
  return (
    <form action={kakaoSignInAction}>
      {invite && <input type="hidden" name="invite" value={invite} />}
      {next && <input type="hidden" name="next" value={next} />}
      <button
        type="submit"
        data-testid="kakao-login"
        className="flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#FEE500] text-[15px] font-bold text-[#191919] hover:brightness-95"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="#191919">
          <path d="M12 3C6.48 3 2 6.58 2 11c0 2.84 1.87 5.33 4.69 6.75l-.95 3.48c-.08.3.26.54.52.37l4.15-2.75c.52.06 1.05.09 1.59.09 5.52 0 10-3.58 10-8s-4.48-8-10-8z" />
        </svg>
        {label}
      </button>
    </form>
  );
}
