import type { HallInfo } from "./hall-info";
import type { HallTerm } from "./hall-terms";

/** 메이트를 고르는 자리에서 보여 주는 소개·포트폴리오 (모두 공개 정보) */
export type MateInfo = {
  name: string;
  category: string | null;
  headline: string;
  bio: string;
  career: string;
  regions: string[];
  styles: string[];
  trust: { completed: number; review_count: number; avg: number | null };
  photos: { path: string; alt: string }[];
  videos: string[];
  links: { url: string; title: string; caption: string }[];
  product: { summary: string; description: string; duration: string; inclusions: string[]; hallTerms: HallTerm[] | null; hallInfo: HallInfo | null };
  reviews: { rating: number; body: string; author: string }[];
};
