"use client";

import { useState } from "react";

import { ServiceFace, type ServicePhoto } from "@/components/layout/service-face";

/** 예산 구성 첫 단계: 예식장을 정했는지, 정했다면 무엇이 포함되어 있는지 */
export function HallQuestion({ items, hall, included }: { items: { slug: string; name: string; photo: ServicePhoto }[]; hall: string; included: string[] }) {
  const [answer, setAnswer] = useState(hall);
  return (
    <div data-testid="plan-hall">
      <fieldset>
        <legend className="text-[18px] font-semibold!">예식장을 정하셨나요?</legend>
        <div className="picks mt-1 grid grid-cols-2 gap-x-4">
          {[["yes", "네, 정했습니다"], ["no", "아직 못 정했습니다"]].map(([v, l]) => <label key={v} className="opt"><input type="radio" name="hall" value={v} required checked={answer === v} onChange={() => setAnswer(v)} />{l}</label>)}
        </div>
      </fieldset>
      {answer === "yes" && (
        <fieldset className="soft-in mt-5" data-testid="plan-hall-includes">
          <legend className="text-[16px] font-semibold!">웨딩홀에 포함된 항목을 골라 주세요</legend>
          <p className="mt-1 text-[14px] text-muted-foreground">고른 항목은 추천과 예산에서 뺍니다. 없으면 그대로 넘어가세요.</p>
          <div className="tiles mt-3">
            {items.map((i) => <label key={i.slug} className="tile"><ServiceFace {...i}><input type="checkbox" name="inc" value={i.slug} defaultChecked={included.includes(i.slug)} className="absolute top-1.5 left-1.5 z-10" /></ServiceFace></label>)}
          </div>
        </fieldset>
      )}
    </div>
  );
}
