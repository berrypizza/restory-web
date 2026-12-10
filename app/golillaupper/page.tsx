import type { Metadata } from "next";
import ApologyBow from "./apology/ApologyBow";
import BeforeAfter from "./beforeafter/BeforeAfter";
import CtaTerminal from "./cta/CtaTerminal";
import CountDots from "./count/CountDots";
import GolillaHero from "./hero/GolillaHero";
import Letter from "./letter/Letter";
import Video from "./video/Video";

// 고릴라상부장: 상부장 수리 전용 페이지 (만드는 중).
// 내용이 채워지기 전까지는 검색에 안 걸리게 noindex로 두고, 사이트맵에도 넣지 않는다.
export const metadata: Metadata = {
  title: { absolute: "고릴라상부장" },
  description: "상부장 처짐만 수리합니다.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
  alternates: {
    canonical: null,
  },
};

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
