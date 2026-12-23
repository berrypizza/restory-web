import Image from "next/image";
import Link from "next/link";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import KakaoIcon from "../KakaoIcon";
import { RiseLines } from "../landing/premium/Motion";
import p from "../landing/premium/premium.module.css";
import h from "./HomeHero.module.css";

/* 홈 첫 화면 (2026-12-24): 고칠 곳을 첫 화면에서 바로 고른다.
   사진은 모두 실제 현장의 수리 전 사진 */
const SYMPTOMS = [
  { label: "상부장 처짐", href: "/repair/sangbujang", image: "/images/cases/case-105-before.jpg", position: "30% 40%" },
  { label: "문짝 교체", href: "/kitchen/sink-door", image: "/images/door/edge-water-damage.jpg", position: "50% 52%" },
  { label: "밑판 교체", href: "/repair/habujang", image: "/images/cases/case-095-before.jpg", position: "70% 40%" },
  { label: "의자 천갈이", href: "/leather/restaurant-chair", image: "/images/chair/before-after-1.jpg", position: "50% 48%" },
  { label: "소파 꺼짐", href: "/sofa", image: "/images/sofa/symptom-1.jpg", position: "60% 60%" },
  { label: "상판 크랙", href: "/repair/sink-top-crack", image: "/images/cases/case-111-before.png", position: "50% 28%" },
];
const MORE = [
  { label: "냉장고장", href: "/kitchen/fridge-cabinet" },
  { label: "로청장", href: "/kitchen/rocheong" },
  { label: "테이블 가죽", href: "/leather/meeting-table" },
];

export default function HomeHero() {
  return (
    <section data-service-section="hero" data-premium-hero className={h.hero}>
      <div className={p.heroTrail} aria-hidden="true" />
      <div className={`${p.wrap} ${h.inner}`}>
        <div className={h.copy}>
          <p className={p.heroEyebrow}>서울 · 경기 · 인천 출장 수리</p>
          <RiseLines onLoad as="h1" className={`${p.heroTitle} ${h.title}`} lines={["우리 집 가구,", "다시 쓸 수 있을까요?"]} />
          <p className={`${p.heroEn} ${h.wideOnly}`}>Repair before you replace.</p>
        </div>
        <div id="services" data-service-section="services" className={h.pick}>
          <h2 className={h.pickTitle}>어디가 불편하세요?</h2>
          <ul className={h.tiles}>
            {SYMPTOMS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={h.card}>
                  <span className={h.photo}>
                    <Image src={item.image} alt="" fill loading="eager" sizes="(min-width: 1024px) 190px, 30vw" style={{ objectPosition: item.position }} />
                  </span>
                  <b className={h.label}>{item.label}</b>
                </Link>
              </li>
            ))}
          </ul>
          <p className={h.more}>
            {MORE.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </p>
        </div>
        <div className={h.talk}>
          <div className={h.buttons}>
            <a href={buildTrackedContactPath("kakao", "hero")} className={p.btnKakao} data-cta="hero_kakao">
              <KakaoIcon />
              {KAKAO_CTA_LABEL}
            </a>
            <a href={buildTrackedContactPath("phone", "hero")} className={p.btnDark} data-cta="hero_phone">
              전화 1688-2957
            </a>
          </div>
          <p className={h.talkNote}>싱크대부터 오래 앉은 소파까지. 가구 사진을 보내주시면 수리 방법과 예상 비용을 안내해요.</p>
        </div>
      </div>
    </section>
  );
}
