import Image from "next/image";
import KakaoIcon from "@/app/components/KakaoIcon";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import a from "./sinkDoorAd.module.css";

/*
 * 메타 광고 전용 랜딩의 첫 화면 — 광고 1장째(사진 + 같은 문장)를 그대로 잇는다.
 * 노란 '카톡 1초 상담'과 전화 문의는 광고별 cta 이름으로 따로 센다.
 */
export default function AdHero({
  photo,
  photoAlt,
  photoPosition = "50% 45%",
  lineThin,
  lineBold,
  caption,
  lead,
  cta,
}: {
  photo: string;
  photoAlt: string;
  photoPosition?: string;
  lineThin: string;
  lineBold: string;
  caption: React.ReactNode;
  lead: string;
  /** 예: sink_door_ad_hero → 카톡 sink_door_ad_hero, 전화 sink_door_ad_hero_phone */
  cta: string;
}) {
  return (
    <section data-service-section="hero" id="sink-door-outcome" className={a.hero}>
      <Image src={photo} alt={photoAlt} fill priority className={a.heroPhoto} style={{ objectPosition: photoPosition }} sizes="100vw" />
      <div className={a.heroInner}>
        <p className={a.brandLine}>
          <span>Restory</span> Kitchen
        </p>
        <p className={a.brandSub}>CHANGE THE DOORS. KEEP THE KITCHEN.</p>

        <div className={a.heroBottom}>
          <h1 className={a.heroTitle}>
            <span className={a.thin}>{lineThin}</span>
            {lineBold}
          </h1>
          <p className={a.caption}>{caption}</p>
          <p className={a.heroLead}>{lead}</p>
          <div className={a.ctaBox} data-sink-door-contact>
            <a href={buildTrackedContactPath("kakao", cta)} className={a.kakao} data-cta={cta}>
              <KakaoIcon />
              {KAKAO_CTA_LABEL}
            </a>
            <a href={buildTrackedContactPath("phone", `${cta}_phone`)} className={a.phone} data-cta={`${cta}_phone`}>
              1688-2957 전화 문의
            </a>
          </div>
          <ul className={a.chips}>
            <li>사진 2장이면 예상 견적</li>
            <li>댐핑 경첩 무료 교체</li>
            <li>3년 무상 A/S</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
