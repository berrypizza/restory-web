import Image from "next/image";
import KakaoIcon from "@/app/components/KakaoIcon";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import a from "./sinkDoorAd.module.css";

/*
 * 메타 광고 '물에 불은 문짝'(매거진형 B) 전용 랜딩의 윗부분 — /landing/sink-door-swollen
 * 광고 1장째(부푼 문짝 사진 + "이렇게 부풀었나요?")와 2장째(범인은 모서리 접착선)를 그대로 잇고,
 * 그 아래는 기존 싱크대 문짝 페이지 본문이 이어진다 (가격 없음, 검색 노출 안 함).
 */

const SWOLLEN_DOOR = "/images/door/edge-water-damage.jpg";
const HERO_KAKAO = buildTrackedContactPath("kakao", "sink_door_ad_hero");
const HERO_PHONE = buildTrackedContactPath("phone", "sink_door_ad_hero_phone");

export default function SinkDoorAdTop() {
  return (
    <>
      {/* 광고 1장째 그대로: 부푼 문짝 사진 + 같은 문장 */}
      <section data-service-section="hero" id="sink-door-outcome" className={a.hero}>
        <Image src={SWOLLEN_DOOR} alt="물이 스며들어 불어 터진 싱크대 문짝 모서리" fill priority className={a.heroPhoto} sizes="100vw" />
        <div className={a.heroInner}>
          <p className={a.brandLine}>
            <span>Restory</span> Kitchen
          </p>
          <p className={a.brandSub}>CHANGE THE DOORS. KEEP THE KITCHEN.</p>

          <div className={a.heroBottom}>
            <h1 className={a.heroTitle}>
              <span className={a.thin}>싱크대 아래 문짝,</span>
              이렇게 부풀었나요?
            </h1>
            <p className={a.caption}>
              <b>타사 문짝</b> · 물이 스며들어 불어 터진 모서리
            </p>
            <p className={a.heroLead}>덮지 말고, 새로 맞춰 교체해요.</p>
            <div className={a.ctaBox} data-sink-door-contact>
              <a href={HERO_KAKAO} className={a.kakao} data-cta="sink_door_ad_hero">
                <KakaoIcon />
                {KAKAO_CTA_LABEL}
              </a>
              <a href={HERO_PHONE} className={a.phone} data-cta="sink_door_ad_hero_phone">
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

      {/* 광고 2장째: 범인은 모서리 접착선 */}
      <section data-service-section="problems" className={a.cause}>
        <div className={a.wrap}>
          <p className={a.kicker}>왜 부풀까요?</p>
          <h2 className={a.h2}>
            범인은 <span className={a.hl}>모서리 접착선</span>
          </h2>
          <p className={a.body}>
            물을 자주 맞으면 이 선을 타고 <b>안으로 스며들어요.</b>
          </p>
          <figure className={a.photo}>
            <Image
              src="/images/door/zerojoint-hotmelt-comparison.png"
              alt="핫멜트 엣지와 PET 제로조인트 엣지 모서리 비교"
              width={1155}
              height={1362}
              sizes="(max-width: 600px) 100vw, 520px"
            />
          </figure>
          <div className={a.callout}>
            <b>제로조인트 엣지는 접착선이 거의 없어요</b>
            <span>리스토리 PET 문짝은 제로조인트로 마감해요</span>
          </div>
        </div>
      </section>
    </>
  );
}
