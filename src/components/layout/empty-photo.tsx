import Image from "next/image";

import { mood } from "@/config/mood";

/** 아직 아무것도 없는 화면: 흰 바탕에 글만 두지 않고 사진과 다음에 할 일을 보여 준다 (D-065) */
export function EmptyPhoto({ photo, at, title, children, testId }: { photo: string; at?: string; title: string; /** 짧은 안내나 버튼 */ children?: React.ReactNode; testId?: string }) {
  return (
    <div className="pt-2 pb-8" data-testid={testId}>
      <div className="relative -mx-5 h-[260px] overflow-hidden bg-muted sm:mx-0"><Image src={mood(photo)} alt="" fill sizes="(min-width: 640px) 640px, 100vw" className="object-cover" style={{ objectPosition: at }} /></div>
      <p className="mt-5 text-[20px] font-semibold!">{title}</p>
      {children}
    </div>
  );
}
