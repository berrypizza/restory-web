import type { Metadata } from "next";
import { withLandingSeo } from "@/lib/landing-seo";
import ApologyBow from "./apology/ApologyBow";
import BeforeAfter from "./beforeafter/BeforeAfter";
import CtaTerminal from "./cta/CtaTerminal";
import CountDots from "./count/CountDots";
import GolillaHero from "./hero/GolillaHero";
import Letter from "./letter/Letter";
import Video from "./video/Video";

// 고릴라상부장: 상부장 처짐 수리 전용 페이지.
// 2026-12-10 대표 요청으로 검색에 열었다 (index + 사이트맵 등록).
const PAGE_URL = "https://www.restorystudio.co.kr/golillaupper";
const DESCRIPTION =
  "상부장 처짐만 수리합니다. 상부장 처짐·추락 누적 시공 3,000+건, 수도권 위주로 출장합니다. 상부장 사진 2장과 사는 동네를 카톡으로 보내주세요.";

export const metadata: Metadata = withLandingSeo({
  title: { absolute: "고릴라상부장 | 싱크대 상부장 처짐 수리" },
  description: DESCRIPTION,
  keywords: [
    "고릴라상부장",
    "상부장 처짐 수리",
    "싱크대 상부장 수리",
    "상부장 처짐",
    "상부장 추락",
    "상부장 떨어짐",
    "상부장 보강",
    "상부장 재설치",
  ],
  openGraph: {
    title: "고릴라상부장 | 상부장 처짐만 수리합니다",
    description: DESCRIPTION,
    url: PAGE_URL,
    images: [
      {
        url: "/images/golillaupper/og.jpg",
        width: 1200,
        height: 630,
        alt: "상부장이 통째로 떨어진 경기 부천 현장",
      },
    ],
  },
  alternates: {
    canonical: PAGE_URL,
  },
});

export default function GolillaUpperPage() {
  return (
    <main>
      <GolillaHero />
      <Letter />
      <Video />
      <CountDots />
      <BeforeAfter />
      <ApologyBow />
      <CtaTerminal />
    </main>
  );
}
