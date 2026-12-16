"use client";

import { LandingTrail, LandingIntake, LandingSections } from "./shared/LandingNavigation";
import React, { useState, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import FloatingCTA from "@/app/components/landing/shared/FloatingCTA";
import { ServiceJsonLd, FAQJsonLd } from "@/app/components/JsonLd";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import KakaoIcon from "@/app/components/KakaoIcon";
import { cases } from "@/lib/case-data";
import { REGIONS } from "@/lib/seo-regions";
import {
  Scrub,
  InView,
  RiseLines,
  RollText,
} from "./premium/Motion";
import { display } from "./premium/fonts";
import { Arrow, Star, YouTubeEmbed, GlitchDiagram, VennShapes, TitleCard, RunCrew, FounderCard } from "./premium/Blocks";
import s from "./premium/premium.module.css";
import h from "./SofaHero.module.css";
import CountDotsSection from "./premium/CountDotsSection";

/* ─────────────────────────────────────────
   CONSTANTS
───────────────────────────────────────── */
const PHONE = buildTrackedContactPath("phone", "sofa_cushion");
// 사진 상담은 자체 접수 양식으로 (소파 항목이 미리 선택된 상태로 열림)
// 사진 상담은 카카오톡 채널 채팅으로 (챗봇 리사가 품목·사진·지역을 받아 접수함에 올림)
const REQUEST_URL = buildTrackedContactPath("kakao", "sofa_landing");
const SOFA_EBOOK_URL = "/ebooks/restory-sofa-sag-guide.pdf";
const SOFA_EBOOK_FILE_NAME = "소파 꺼짐 원인, 그리고 집에서 고치는 법 - 리스토리 스튜디오.pdf";
// 누적 시공 점판 줌인 사진 (public/images/sofa/count, 칸 순서대로 지역 이름)
const SOFA_COUNT_ATLAS = {
  small: "/images/sofa/count/sofa-atlas-2048.webp",
  large: "/images/sofa/count/sofa-atlas-3072.webp",
  labels: [
    // before 17장 (lib/case-data.tsx 소파 사례 17건), 그다음 같은 순서로 after 17장
    "서울 반포", "인천 송도", "경기 부천", "서울 영등포구", "서울 서초구", "인천 부평", "서울 마포구", "인천 주안", "서울 영등포",
    "인천 송도", "인천", "서울 신사동", "인천 계양구", "서울 마곡동", "인천 청라", "경기 광명", "경기 일산",
    "서울 반포", "인천 송도", "경기 부천", "서울 영등포구", "서울 서초구", "인천 부평", "서울 마포구", "인천 주안", "서울 영등포",
    "인천 송도", "인천", "서울 신사동", "인천 계양구", "서울 마곡동", "인천 청라", "경기 광명", "경기 일산",
  ],
} as const;

const FAQ_ITEMS = [
  {
    q: "우리 집 소파도 복원할 수 있나요?",
    a: "쿠션의 탄성 저하, 밴드 늘어짐, 스프링 이탈 등 원인과 내부 구조에 따라 가능한 작업이 달라집니다. 전체 모습과 꺼진 부분 사진으로 먼저 살펴보고, 사진에 드러나지 않는 손상은 현장 확인이 필요할 수 있습니다.",
  },
  {
    q: "서울이나 경기도에서도 소파를 새로 사지 않고 복원할 수 있나요?",
    a: "네. 리스토리는 인천 서구에 있는 가구 수리 업체로, 서울·경기·인천 지역은 현장을 방문해 꺼진 소파의 내부 상태를 확인하고 복원합니다. 서울 반포·서초구·마포구·영등포구, 경기 부천, 인천 송도·부평·주안 등에서 스펀지와 밴드를 보강하거나 빠진 스프링을 다시 잡아 소파를 다시 쓰게 한 사례가 있습니다. 소파 전체 모습과 꺼진 부분 사진, 지역을 보내주시면 복원 가능성과 방문 일정을 안내합니다.",
  },
  {
    q: "사진을 보내면 무엇을 알 수 있나요?",
    a: "복원 가능성을 1차로 살펴보고 예상 비용 범위와 방문 가능 일정을 상담합니다. 전체 모습과 꺼진 부분 사진에 지역·증상을 함께 적어주세요. 추가 사진이나 내부 확인이 필요한 부분도 안내합니다.",
  },
  {
    q: "복원 비용은 어떻게 정해지나요?",
    a: "좌석 수와 꺼진 범위, 내부 구조의 상태, 필요한 자재와 작업에 따라 달라집니다. 사진으로 예상 범위를 상담하고, 자재·공임·출장비 등 포함 항목과 추가 확인이 필요한 부분을 작업 전에 함께 확인해 주세요.",
  },
  {
    q: "언제 방문하고, 작업은 얼마나 걸리나요?",
    a: "방문 일정은 지역과 예약 상황에 맞춰 상담합니다. 작업 소요시간은 내부 상태와 필요한 작업 범위를 확인한 뒤 상담합니다. 작업시간은 문의부터 방문까지의 대기 시간을 뜻하지 않습니다.",
  },
  {
    q: "직접 소파를 옮겨야 하나요?",
    a: "사진 상담 때 소파가 놓인 공간과 지역을 알려주세요. 현장에서 작업할 수 있는지, 작업 공간 확보나 별도 이동이 필요한지 소파 구조와 상태에 맞춰 상담합니다.",
  },
  {
    q: "수리 후 다시 꺼지면 어떻게 하나요?",
    a: "시공한 부위에 문제가 생기면 해당 부분의 사진과 증상을 보내주세요. A/S 대상 부위·기간·처리 방식은 작업 내용에 따라 상담에서 확인해 주세요.",
  },
  {
    q: "가죽 교체나 의자 천갈이도 함께 문의할 수 있나요?",
    a: "함께 작업하고 싶은 가구의 전체 사진과 손상 부위를 보내주세요. 작업 가능 여부, 필요한 준비와 추가 비용을 각각 확인해 안내합니다.",
  },
];

const FEATURED_CASES = [
  {
    id: "case-080",
    title: "가운데가 푹 꺼진 나뚜찌 소파",
    cause: "밴드 늘어짐 · 스펀지 노후",
    work: "고탄성 스펀지 충진과 하부 밴드 보강",
  },
  {
    id: "case-081",
    title: "앉을 때 지지력이 약해진 소파",
    cause: "S자 스프링 이탈",
    work: "이탈한 스프링을 잡고 엘라스틱 밴드로 보강",
  },
];

const METHOD_ITEMS = [
  { n: "01", title: "쿠션의 탄성이 줄었을 때", desc: "압착되거나 노후된 스펀지 상태를 확인합니다. 필요한 부분에 스펀지를 보강한 작업 사례를 확인해 보세요.", id: "case-080" },
  { n: "02", title: "밴드가 늘어나거나 빠졌을 때", desc: "좌방석을 받치는 밴드의 연결 부위와 늘어짐을 확인합니다. 하부 지지 구조를 보강한 사례가 있습니다.", id: "case-101" },
  { n: "03", title: "스프링이 이탈했을 때", desc: "안쪽 스프링과 고정 부위를 살펴봅니다. 이탈한 스프링을 다시 잡고 밴드로 보강한 과정을 볼 수 있습니다.", id: "case-081" },
];

const PROCESS_ITEMS = [
  {
    step: "01", title: "사진으로 1차 상담", time: "사진 · 지역",
    desc: "전체 모습과 꺼진 부분 사진, 지역·증상을 보내주세요. 복원 가능성과 예상 비용 범위, 방문 일정을 상담합니다.",
  },
  {
    step: "02", title: "현장에서 상태 확인", time: "내부 확인",
    desc: "사진에 보이지 않는 쿠션과 하부 구조를 살펴봅니다. 필요한 작업과 비용에 영향을 주는 부분을 함께 확인합니다.",
  },
  {
    step: "03", title: "필요한 부위 복원", time: "상태별 작업",
    desc: "확인한 원인에 맞춰 쿠션과 지지 구조를 보강하고, 작업한 부위의 지지 상태와 착석감을 확인합니다.",
  },
];

const COST_ITEMS = [
  { n: "01", title: "좌석 수와 꺼진 범위", desc: "한 자리만 꺼졌는지, 여러 자리의 지지력이 함께 약해졌는지 확인합니다." },
  { n: "02", title: "쿠션과 내부 지지 구조", desc: "스펀지·밴드·스프링·프레임 중 어떤 부분에 작업이 필요한지 살펴봅니다." },
  { n: "03", title: "작업 내용과 방문 조건", desc: "필요한 자재와 작업, 현장 공간과 지역을 함께 확인합니다." },
];

/* ─────────────────────────────────────────
   keyword → 지역·증상·표기(소파/쇼파) 파싱
───────────────────────────────────────── */
function parseKeyword(keyword: string): {
  region: string;
  symptom: string;
  sofaWord: string;
} {
  const kw = keyword.replace(/-/g, " ");
  const region = REGIONS.find((r) => kw.includes(r)) ?? "";
  const sofaWord = kw.includes("쇼파") ? "쇼파" : "소파";
  const symptom = kw.includes("꺼짐")
    ? "꺼짐"
    : kw.includes("주저앉음")
      ? "주저앉음"
      : kw.includes("처짐")
        ? "처짐"
        : kw.includes("탄성")
          ? "탄성저하"
          : "꺼짐";
  return { region, symptom, sofaWord };
}

/* 히어로 아이콘: 소파 선 그림, 검은 원 전화기 */
function SofaLineIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 84 60" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 30V12a5 5 0 0 1 5-5h42a5 5 0 0 1 5 5v18" />
      <rect x="4" y="24" width="12" height="24" rx="5" />
      <rect x="68" y="24" width="12" height="24" rx="5" />
      <path d="M16 30h52M16 48h52" />
      <path d="M20 40l4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4" stroke="#2a66f0" strokeWidth="2" />
      <path d="M9 48v5M75 48v5" />
    </svg>
  );
}

function PhoneBadge() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#191f28" />
      <path d="M8.6 6.6c.4-.4 1-.4 1.3 0l1.3 1.6c.3.4.3.9 0 1.2l-.8.9c.6 1.3 1.6 2.3 2.9 2.9l.9-.8c.3-.3.8-.3 1.2 0l1.6 1.3c.4.3.4.9 0 1.3l-.9.9c-.5.5-1.3.7-2 .4-2.9-1.1-5.1-3.3-6.2-6.2-.3-.7-.1-1.5.4-2z" fill="#fff" />
    </svg>
  );
}

/* ─────────────────────────────────────────
   CaseStrip — 가로 스크롤 사례
───────────────────────────────────────── */
function CaseStrip({ region }: { region?: string }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const allCases = cases
    .filter((c) => c.category === "소파 복원")
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const matched = region
    ? allCases.filter((c) => c.region.includes(region))
    : [];
  const rest = allCases.filter((c) => !matched.includes(c));
  const CASE_ITEMS = [...matched, ...rest].slice(0, 6);

  const cardStep = () => {
    const el = scrollRef.current;
    const first = el?.firstElementChild as HTMLElement | null;
    return first ? first.offsetWidth + 14 : 0;
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    const w = cardStep();
    if (el && w > 0) setActiveIdx(Math.round(el.scrollLeft / w));
  };

  const scrollTo = (i: number) => {
    scrollRef.current?.scrollTo({ left: i * cardStep(), behavior: "smooth" });
  };

  return (
    <div className={s.strip}>
      <div className={s.secHead} style={{ marginBottom: 24 }}>
        <p className={s.labelSmall}>More cases · 실제 복원 사례</p>
        <Link href="/cases?cat=소파 복원" className={s.arrowLink}>
          <RollText text="VIEW ALL" />
          <Arrow />
        </Link>
      </div>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={s.stripTrack}>
        {CASE_ITEMS.map((item) => (
          <Link
            key={item.id}
            href={`/cases/${item.id}`}
            draggable={false}
            className={`${s.stripCard} ${s.work}`}>
            <div className={s.workImg}>
              <Image
                src={item.beforeImg}
                alt={item.title}
                fill
                className="object-cover"
                sizes="(min-width: 768px) 320px, 74vw"
                draggable={false}
              />
              <span className={s.compareTag} style={{ top: 10, left: 10, bottom: "auto", fontSize: 10, padding: "5px 10px" }}>
                BEFORE
              </span>
            </div>
            <p>{item.title}</p>
            <small>{item.region}</small>
          </Link>
        ))}
      </div>
      <div className={s.dots}>
        {CASE_ITEMS.map((_, i) => (
          <button
            key={i}
            type="button"
            className={s.dot}
            aria-label={`${i + 1}번째 복원 사례 보기`}
            aria-current={i === activeIdx ? "true" : undefined}
            onClick={() => scrollTo(i)}>
            <span aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────
   PROPS
───────────────────────────────────────── */
interface Props {
  keyword?: string;
}

/* ─────────────────────────────────────────
   MAIN
───────────────────────────────────────── */
export default function SofaCushionLanding({ keyword }: Props) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const { region, symptom, sofaWord } = keyword
    ? parseKeyword(keyword)
    : { region: "", symptom: "", sofaWord: "소파" };

  // 히어로 파란 제목(h1): 검색 키워드 그대로 — 예) 부천 소파 꺼짐 수리, 쇼파 처짐 수리
  const heroKeyword = `${region ? `${region} ` : ""}${sofaWord} ${symptom || "꺼짐"} 수리`;

  // 지역 케이스 수 (thin content 방지용 동적 데이터)
  const regionCaseCount = region
    ? cases.filter(
        (c) => c.category === "소파 복원" && c.region.includes(region),
      ).length
    : 0;

  return (
    <main
      data-service-id="sofa-sag"
      data-service-keyword={keyword}
      className={`${s.page} ${display.variable}`}>
      <ServiceJsonLd
        name={
          region
            ? `${region} ${sofaWord} ${symptom} 복원 수리`
            : "소파 쿠션 복원"
        }
        description="소파 꺼짐·주저앉음의 원인과 내부 상태를 확인하고 스펀지·밴드·스프링에 필요한 복원 작업을 상담합니다. 사진으로 복원 가능성과 예상 비용 범위를 먼저 살펴보세요."
        includeAggregateRating={false}
        url={
          keyword
            ? `https://www.restorystudio.co.kr/sofa/${keyword}`
            : "https://www.restorystudio.co.kr/sofa"
        }
      />
      <FAQJsonLd faqs={FAQ_ITEMS} />

      {/* 1. HERO (2026-12-16 개편) — 흰 바탕 + 설계도 격자, 지역 키워드 · 공장 입고 X · 왕복 운반비 X, 소파 분해 그림, 전화 + 카톡 */}
      <Scrub as="section" data-service-section="hero" data-premium-hero className={`${s.hero} ${h.hero}`}>
        <span className={h.grid} aria-hidden="true" />
        <span className={h.ruler} aria-hidden="true" />
        <div className={s.heroTrail}>
          <LandingTrail field="sofa" title="소파 복원" />
        </div>

        <div className={`${s.wrap} ${h.inner}`}>
          <div className={h.copy}>
            <div className={h.brand}>
              <SofaLineIcon className={h.brandIcon} />
              <div className={h.brandText}>
                <p className={h.brandSmall}>리스토리 스튜디오</p>
                <h1 className={h.brandTitle}>{heroKeyword}</h1>
              </div>
            </div>
            <p className={h.punch}>
              <span>
                공장 입고 <b>X</b>
              </span>
              <span>
                왕복 운반비 <b>X</b>
              </span>
            </p>
            <p className={h.sub}>
              집에서 <strong>1시간만에</strong> 받는
              <br />
              {sofaWord} 출장수리
            </p>
          </div>

          <div className={h.art}>
            <Image
              src="/images/sofa/hero-exploded.jpg"
              alt="소파 내부 구조: 등받이·방석 쿠션, 폼, 스프링, 원목 프레임"
              width={1168}
              height={880}
              priority
              sizes="(min-width: 900px) 600px, 100vw"
            />
          </div>

          <div className={h.contact}>
            <p className={h.contactLabel}>
              <PhoneBadge />
              지금 바로 상담하세요!
            </p>
            <div className={h.contactRow}>
              <a href={PHONE} className={h.phone} data-cta="sofa_phone_hero">
                1688-2957
              </a>
              <a href={REQUEST_URL} className={`${s.btnKakao} ${h.kakao}`} data-cta="sofa_request_hero">
                <KakaoIcon />
                {KAKAO_CTA_LABEL}
              </a>
            </div>
          </div>
        </div>
      </Scrub>
      <LandingSections sections={[["guide-cases", "시공 사례"], ["guide-budget", "예상 비용"], ["guide-faq", "자주 묻는 질문"]]} />

      {/* 1-1. 형제 대표 카드 + 공동대표 고현호 편지 (2026-12-16, 문짝·상부장 페이지와 같은 틀) */}
      <section data-service-section="founder" id="sofa-founder" className={s.founderSection}>
        <div className={`${s.wrap} ${s.founderSplit}`}>
          <div className={s.founderCards}>
            <FounderCard
              role="리스토리 스튜디오 대표"
              name="고관호"
              src="/gisal-assets/restory-field-cutout-v2.png"
              width={1600}
              height={1589}
            />
            <FounderCard
              role="리스토리 스튜디오 공동대표"
              name="고현호"
              src="/gisal-assets/restory-second-cutout-v2.png"
              width={1060}
              height={1484}
            />
          </div>
          <div className={s.founderLetter}>
            <p className={s.founderGreeting}>안녕하세요. 리스토리를 친형이랑 운영하고 있는 고현호입니다.</p>
            <p>어머니가 돌아가시고 나서 두 형제가 정말 열심히 가구 리폼 수리 사업을 일궈 왔습니다.</p>
            <p>소파가 꺼지면 많은 분들이 새로 사거나, 공장에 보내야 하는 줄 아십니다.</p>
            <p>공장에 보내면 들고 나가고 다시 들여오는 왕복 운반비가 들고, 그동안 거실은 비어 있게 됩니다.</p>
            <p>
              그런데 꺼진 소파를 열어 보면 늘어난 밴드, 빠진 스프링, 눌린 스펀지 때문인 경우가 많습니다.
              <br />
              그래서 저희는 <span className={s.mark}>공장에 보내지 않고, 댁에서 소파 속을 열어 고칩니다.</span>
            </p>
            <p>
              이태리 소파는 밴드 위주로, 국내 소파는 스프링에 밴드나 노끈을 더해 받치는 경우가 많아서 고치는 방법도 다릅니다.
              우리 집 소파가 어떻게 생겼는지 아래 전자책에 정리해 두었습니다.
            </p>
            <p className={s.founderPromise}>
              <span className={s.mark}>뒤통수 당하지 않고, 합리적인 리폼이 기준이 되는 세상을 만들기 위해 열심히 하겠습니다!!</span>
            </p>
            <p className={s.founderSign}>고현호 드림</p>
          </div>
        </div>
      </section>

      {/* 1-2. 무료 전자책: 편지의 "아래 전자책" (입체 책 표지 + 한 문장 + 내려받기) */}
      <section data-service-section="ebook" id="sofa-ebook" className={s.ebookSection}>
        <div className={s.wrap}>
          <div className={s.ebookCard}>
            <a
              href={SOFA_EBOOK_URL}
              download={SOFA_EBOOK_FILE_NAME}
              className={s.ebookCover}
              data-cta="sofa_ebook_cover"
              aria-label="전자책 표지 눌러서 내려받기"
            >
              <span className={s.ebookBook}>
                <span className={s.ebookBack} aria-hidden="true" />
                <span className={s.ebookPages} aria-hidden="true" />
                <span className={s.ebookFront}>
                  <Image
                    src="/images/premium/ebook/sofa-ebook-cover.jpg"
                    alt="전자책 표지: 소파 꺼짐 원인, 그리고 집에서 고치는 법 · 리스토리 스튜디오 공동대표 고현호"
                    width={634}
                    height={900}
                    sizes="(min-width: 900px) 260px, 44vw"
                  />
                </span>
              </span>
            </a>
            <div className={s.ebookBody}>
              <p className={s.ebookEyebrow}>무료 전자책 · PDF 20쪽</p>
              <h2 className={s.ebookTitle}>
                소파 꺼짐 원인,
                <br />
                <span className={s.mark}>그리고 집에서 고치는 법</span>
              </h2>
              <p className={s.ebookLead}>훑어보시면, 우리 집 소파가 왜 꺼졌는지 보이실 겁니다!</p>
              <a href={SOFA_EBOOK_URL} download={SOFA_EBOOK_FILE_NAME} className={s.ebookBtn} data-cta="sofa_ebook_download">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path
                    d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                전자책 무료로 받기
              </a>
              <p className={s.ebookNote}>PDF 2.5MB · 누르면 바로 내려받아요</p>
            </div>
          </div>
        </div>
      </section>

      {/* 1-3. 실제 시공 영상 (2026-12-16: 아래에 있던 영상을 올리고, 상부장·문짝 페이지처럼 보이면 소리 끈 채 자동 재생) */}
      <section data-service-section="video" id="sofa-video" className={`${s.section} ${s.videoLead}`}>
        <div className={s.wrap}>
          <h2 className={`${s.kicker} ${s.kickerLg}`}>
            <span className={s.mark}>{region ? `${region} ${sofaWord} 꺼짐 수리 실제 현장` : "실제 시공 현장"}</span>
          </h2>
          <div className={`${s.glass} ${s.videoCard}`}>
            <YouTubeEmbed videoId="WkxTbZnYz6c" title="리스토리 소파 쿠션 복원 시공 영상" />
          </div>
        </div>
      </section>

      {/* 1-4. 누적 시공 2,000+ 점판 (상부장 페이지와 같은 효과, 줌인하면 실제 소파 before 사진) */}
      <CountDotsSection total={2000} lead="소파 꺼짐 누적 시공" caption="전부 리스토리 실제 소파 시공 현장" atlas={SOFA_COUNT_ATLAS} />

      {/* ── 이하 본문: 뒤에 흐린 빛 구체가 떠다니고, 내용은 반투명 유리 카드 위에 ── */}
      <Scrub className={s.glassZone}>
        <div className={s.ambient} aria-hidden="true">
          <div className={s.ambientSticky}>
            <span className={`${s.ambientOrb} ${s.ambientOrb1}`} />
            <span className={`${s.ambientOrb} ${s.ambientOrb2}`} />
            <span className={`${s.ambientOrb} ${s.ambientOrb3}`} />
            <span className={s.grain} />
          </div>
        </div>

        {/* ★ 지역 배너 + 설명 (thin content 방지) */}
        {region && (
          <>
            <div className={s.regionBand}>
              {region} 출장 가능 여부와 일정을 사진으로 문의하세요
            </div>
            <section data-service-section="regional_intro" className={s.regionIntro}>
              <div className={`${s.wrap} ${s.split}`}>
                <TitleCard as="p" kicker={`${region} 지역`} title="Area" />
                <div className={s.glass}>
                  <h2 className={s.title}>
                    <span className={s.mark}>
                      {region} {sofaWord} {symptom} 복원 수리
                    </span>
                  </h2>
                  <p className={s.body}>
                    {region} 지역 {sofaWord} {symptom} 증상은 내부 쿠션과 지지 구조의
                    상태에 따라 필요한 작업이 달라집니다. 사진으로 먼저 살펴보고,
                    내부 확인이 필요한 부분과 방문 가능한 일정을 상담합니다.
                    {regionCaseCount > 0 && (
                      <>
                        {" "}
                        현재 공개된 {region} 지역 소파 복원 사례는{" "}
                        <strong style={{ color: "var(--ink)" }}>{regionCaseCount}건</strong>
                        입니다.
                      </>
                    )}{" "}
                    소파의 전체 모습과 꺼진 부분, 지역과 증상을 함께 보내주세요.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {/* 2. CONCERN: 2026-12-16 삭제 (자리는 위 누적 시공 점판으로) */}

        {/* 거대한 회색 영문 — 스크롤에 따라 좌우로 흐름 */}
        <Scrub className={s.marquee} aria-hidden="true">
          <span className={s.marqueeLine}>Restore the comfort,</span>
          <span className={s.marqueeLine}>keep the sofa you love.</span>
        </Scrub>

        {/* 3. BEFORE / AFTER */}
        <section data-service-section="cases" id="guide-cases" className={s.section}>
          <div className={s.wrap}>
            <div className={s.split}>
              <TitleCard kicker="복원 전후" title="Before / After" />
              <div className={s.glass}>
                <RiseLines
                  className={s.title}
                  lines={["먼저, 비슷한 소파의", "복원 과정을 보세요"]}
                />
                <InView className={s.sameSofa}>
                  <strong className={s.fade}>같은 소파입니다.</strong>
                  <span className={s.fade} style={{ transitionDelay: "0.1s" }}>교체 없이 복원만 했습니다</span>
                </InView>
                <p className={s.note}>
                  복원 전후의 모습입니다. 가능한 개선 범위는 소파의 구조와 손상 상태에 따라 달라집니다.
                </p>
              </div>
            </div>
            <InView className={s.compare} threshold={0.15}>
              <div className={`${s.clip} ${s.compareItem}`}>
                <Image src="/images/sofa/before-after-1.jpg" alt="복원 전 꺼진 소파" fill className="object-cover" sizes="(min-width: 1200px) 580px, 50vw" />
                <span className={s.compareTag}>BEFORE</span>
              </div>
              <div className={`${s.clip} ${s.compareItem}`}>
                <Image src="/images/sofa/before-after-2.jpg" alt="복원 후 소파" fill className="object-cover" sizes="(min-width: 1200px) 580px, 50vw" />
                <span className={s.compareTag} data-after>AFTER</span>
              </div>
            </InView>

            <div className={s.works}>
              {FEATURED_CASES.map((proof, idx) => {
                const item = cases.find((entry) => entry.id === proof.id);
                if (!item) return null;
                return (
                  <InView key={proof.id} threshold={0.2}>
                    <Link href={`/cases/${proof.id}`} className={`${s.work} ${s.glass} ${s.workGlass} ${s.fade}`} style={{ transitionDelay: `${idx * 0.12}s` }}>
                      <div className={s.workImg}>
                        <Image src={item.afterImg} alt={`${item.region} 소파 복원 후`} fill sizes="(min-width: 700px) 50vw, 100vw" className="object-cover" />
                      </div>
                      <div className={s.workMeta}>
                        <span className={s.tag}>{item.region} · 해당 현장 약 2시간</span>
                        <h3 className={s.workTitle}>{proof.title}</h3>
                        <dl className={s.workDl}>
                          <div><dt>확인한 원인</dt><dd>{proof.cause}</dd></div>
                          <div><dt>진행한 작업</dt><dd>{proof.work}</dd></div>
                        </dl>
                        <span className={`${s.arrowLink} ${s.workMore}`}>
                          <RollText text="READ MORE" />
                          <Arrow />
                        </span>
                      </div>
                    </Link>
                  </InView>
                );
              })}
            </div>
            <CaseStrip region={region} />
          </div>
        </section>

        {/* 풀블리드 이미지 밴드 — 스크롤하면 모서리가 펴지며 화면을 채움 */}
        <Scrub className={s.band}>
          <div className={s.bandFrame}>
            <Image src="/images/sofa/before-after-2.jpg" alt="" fill className="object-cover" sizes="100vw" />
          </div>
          <div className={`${s.wrap} ${s.bandText}`}>
            <p className={s.bandTitle}>RESTORE</p>
            <Link href="/cases?cat=소파 복원" className={`${s.arrowLink} ${s.bandLink}`}>
              <RollText text="ALL CASES" />
              <Arrow />
            </Link>
          </div>
        </Scrub>

        {/* 4. METHOD */}
        <section data-service-section="scope" className={s.section}>
          <div className={s.wrap}>
            <div className={s.split}>
              <div className={s.stickyCol}>
                <TitleCard kicker="복원 방식" title="How we repair" />
              </div>
              <div className={s.glass}>
                <RiseLines className={s.title} lines={["같은 꺼짐이어도,", "손봐야 할 곳은 다릅니다"]} />
                <InView>
                  <p className={`${s.body} ${s.fade}`}>
                    쿠션뿐 아니라 아래에서 몸을 받쳐주는 구조도 살펴봅니다.
                    스펀지 · 밴드 · 스프링이 함께 받쳐줄 때 착석감이 돌아옵니다.
                    필요한 자재와 보강 방법은 상태를 확인한 뒤 정합니다.
                  </p>
                </InView>
                <div className={s.vennWrap}>
                  <GlitchDiagram
                    label="스펀지, 밴드, 스프링 세 가지 구조가 함께 받쳐야 편안한 착석감이 돌아옵니다"
                    shapes={<VennShapes top={["CUSHION", "스펀지"]} left={["BAND", "밴드"]} right={["SPRING", "스프링"]} core="Comfort" />}
                  />
                </div>
              </div>
            </div>
            <div className={`${s.glass} ${s.rowsCard}`}>
              <InView className={s.rows} as="ol" threshold={0.1}>
                {METHOD_ITEMS.map((item) => (
                  <li key={item.n} className={`${s.row} ${s.fade}`}>
                    <span className={s.rowNum}>{item.n}</span>
                    <h3 className={s.rowTitle}>{item.title}</h3>
                    <p className={s.rowDesc}>{item.desc}</p>
                    <Link href={`/cases/${item.id}`} className={`${s.arrowLink} ${s.rowAside}`} aria-label={`${item.title} 작업 사례 보기`}>
                      <RollText text="CASE" />
                      <Arrow />
                    </Link>
                  </li>
                ))}
              </InView>
            </div>
          </div>
        </section>

        {/* 5. PROCESS */}
        <section data-service-section="process" className={s.section}>
          <div className={`${s.wrap} ${s.split}`}>
            <TitleCard kicker="진행 순서" title="Process" />
            <div className={s.glass}>
              <RiseLines className={s.title} lines={["사진 상담부터", "필요한 복원 작업까지"]} />
              <InView>
                <p className={`${s.body} ${s.fade}`}>
                  가능한 작업과 준비할 내용을 순서대로 살펴봅니다
                </p>
              </InView>
            </div>
          </div>
          <div className={s.wrap}>
            <div className={`${s.glass} ${s.rowsCard}`}>
              <InView className={s.rows} as="ol" threshold={0.1}>
                {PROCESS_ITEMS.map((p) => (
                  <li key={p.step} className={`${s.row} ${s.fade}`}>
                    <span className={s.rowNum}>{p.step}</span>
                    <h3 className={s.rowTitle}>{p.title}</h3>
                    <p className={s.rowDesc}>{p.desc}</p>
                    <span className={`${s.tag} ${s.rowAside}`}>{p.time}</span>
                  </li>
                ))}
              </InView>
            </div>
            <p className={`${s.note} ${s.afterCard}`}>
              작업 소요시간은 내부 상태와 필요한 작업 범위를 확인한 뒤 상담합니다.
              방문 날짜는 지역과 예약 상황에 맞춰 별도로 상담합니다.
            </p>
            <InView className={`${s.glass} ${s.ctaCard}`} threshold={0.3}>
              <div className={s.ctaMascot}>
                <Image
                  src="/images/premium/mascot-phone.png"
                  alt="소파 사진이 담긴 휴대폰을 들고 엄지를 든 리스토리 기사 캐릭터"
                  width={880}
                  height={1168}
                  sizes="(min-width: 768px) 180px, 112px"
                />
              </div>
              <div className={s.ctaText}>
                <p className={s.ctaTitle}>사진 한 장이면 시작돼요</p>
                <p className={s.ctaSub}>전체 모습과 꺼진 부분 사진, 지역만 보내주세요.</p>
              </div>
              <a href={REQUEST_URL} className={`${s.btnKakao} ${s.ctaBtn}`} data-cta="sofa_request_mid">
                <KakaoIcon />
                {KAKAO_CTA_LABEL}
              </a>
            </InView>
          </div>
        </section>

        {/* 6. COST & AFTERCARE */}
        <section data-service-section="budget" id="guide-budget" className={s.section}>
          <div className={`${s.wrap} ${s.split}`}>
            <div className={s.stickyCol}>
              <TitleCard kicker="비용과 A/S" title="Cost & Care" />
            </div>
            <div>
              <div className={s.glass}>
                <RiseLines className={s.title} lines={["가격을 비교할 때,", "작업 범위도 같이 보세요"]} />
                <InView>
                  <p className={`${s.body} ${s.fade}`}>
                    소파마다 구조와 손상 정도가 다릅니다. 전체를 바꿀지, 필요한 부분을 복원할지
                    판단할 수 있도록 사진으로 예상 비용 범위를 먼저 상담합니다.
                  </p>
                </InView>
                <InView className={`${s.rows} ${s.rowsCompact}`} as="ol" threshold={0.1}>
                  {COST_ITEMS.map((item) => (
                    <li key={item.n} className={`${s.row} ${s.fade}`}>
                      <span className={s.rowNum}>{item.n}</span>
                      <h3 className={s.rowTitle}>{item.title}</h3>
                      <p className={s.rowDesc}>{item.desc}</p>
                    </li>
                  ))}
                </InView>
              </div>
              <InView>
                <div className={`${s.glass} ${s.checkBox} ${s.fade}`}>
                  <h3>작업을 결정하기 전, 함께 확인하세요</h3>
                  <ul>
                    <li>안내받은 금액의 자재·공임·출장비 포함 여부</li>
                    <li>현장 확인 후 작업 범위가 달라질 수 있는 부분</li>
                    <li>A/S 대상 부위·기간·처리 방법</li>
                  </ul>
                  <p className={s.note}>
                    시공한 부위에 문제가 생기면 사진과 증상을 보내주세요. 작업 내용을 기준으로 상담합니다.
                  </p>
                </div>
              </InView>
            </div>
          </div>
        </section>

        {/* 7. VIDEO: 2026-12-16 전자책 바로 밑으로 올림 (자동 재생) */}

        {/* 8. FAQ */}
        <section data-service-section="faq" id="guide-faq" className={s.section}>
          <div className={`${s.wrap} ${s.split}`}>
            <div className={s.stickyCol}>
              <TitleCard kicker="자주 묻는 질문" title="FAQ" />
            </div>
            <div className={`${s.glass} ${s.faq} ${s.faqCard}`}>
              {FAQ_ITEMS.map((f, i) => {
                const open = openFaq === i;
                return (
                  <div key={i} className={s.faqItem}>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={`sofa-faq-${i}`}
                      onClick={() => setOpenFaq(open ? null : i)}
                      className={s.faqQ}>
                      <span>
                        <b>Q{i + 1}</b>
                        {f.q}
                      </span>
                      <span className={s.plus} aria-hidden="true" />
                    </button>
                    <div id={`sofa-faq-${i}`} className={s.faqA} data-open={open} aria-hidden={!open}>
                      <div>
                        <p>{f.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </Scrub>

      {/* 9. CONTACT 밴드 */}
      <Scrub as="section" data-service-section="contact" className={s.contact}>
        <Star className={s.contactStar} />
        <RunCrew />
        <div className={s.wrap} style={{ position: "relative" }}>
          <a href={REQUEST_URL} className={s.contactBig} aria-label={KAKAO_CTA_LABEL} data-cta="sofa_request_contact_title">
            <RollText text="CONTACT" />
          </a>
          <div className={s.split}>
            <p className={s.labelSmall} style={{ color: "rgba(255,255,255,0.7)" }}>교체를 결정하기 전에</p>
            <div>
              <h2 className={s.contactTitle}>
                {region ? (
                  <>
                    {region} {sofaWord} {symptom},<br />
                    우리 집 소파부터 확인하세요
                  </>
                ) : (
                  <>
                    우리 집 소파도
                    <br />
                    다시 편하게 쓸 수 있을까요?
                  </>
                )}
              </h2>
              <p className={s.contactSub}>
                사진으로 가능한 작업과 예상 비용 범위, 방문 일정을 상담하세요.
              </p>
              <div className={s.btnRow}>
                <a href={REQUEST_URL} className={s.btnKakao} data-cta="sofa_request_contact">
                  <KakaoIcon />
                  {KAKAO_CTA_LABEL}
                </a>
                <a href={PHONE} className={s.btnGhost}>
                  <RollText text="1688-2957" />
                </a>
              </div>
              <div className={s.chips}>
                {["전체 모습", "꺼진 부분", "지역", "증상"].map((b) => (
                  <span key={b}>{b}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Scrub>

      <LandingIntake field="sofa" service="sofa" />
      <FloatingCTA compactMobile kakaoUrl={REQUEST_URL} newTab={false} />
    </main>
  );
}
