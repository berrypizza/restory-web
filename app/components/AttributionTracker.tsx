"use client";

import { track } from "@vercel/analytics";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import {
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_STORAGE_KEY,
  AttributionData,
  attributionFromSearchParams,
  encodeAttributionCookie,
  hasAttributionParams,
} from "@/lib/attribution";
import { isCountedPath } from "@/lib/funnel";
import { sendFlow } from "@/lib/funnel-client";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function saveAttribution(data: AttributionData) {
  const encoded = encodeAttributionCookie(data);

  localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(data));
  document.cookie = `${ATTRIBUTION_COOKIE_NAME}=${encoded}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

function readAttribution(): AttributionData {
  const saved = localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
  if (!saved) return {};

  try {
    const parsed = JSON.parse(saved);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function eventData(channel: string, cta: string | null) {
  const saved = readAttribution();
  return {
    channel,
    cta: cta || "unknown",
    landing_path: saved.landing_path || "",
    utm_source: saved.utm_source || saved.source || saved.from || saved.ref || "",
    utm_medium: saved.utm_medium || "",
    utm_campaign: saved.utm_campaign || "",
  };
}

export default function AttributionTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // 관리자 '유입 흐름' 화면용 방문 기록. 사이트를 새로 열 때 한 번만 보낸다 (안에서 옮겨 다닌 건 세지 않는다)
  useEffect(() => {
    if (isCountedPath(window.location.pathname)) sendFlow();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    const shouldCapture = hasAttributionParams(params);

    if (!shouldCapture) return;

    const data: AttributionData = {
      ...attributionFromSearchParams(params),
      landing_path: `${pathname || "/"}${params.toString() ? `?${params}` : ""}`,
      referrer: document.referrer ? new URL(document.referrer).hostname : "",
      captured_at: new Date().toISOString(),
    };

    saveAttribution(data);
    track("attribution_visit", eventData("visit", "landing"));
  }, [pathname, searchParams]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const link = target?.closest("a");
      const href = link?.getAttribute("href") || "";
      const cta = link?.dataset.cta || link?.textContent?.trim().slice(0, 40) || null;

      if (href.startsWith("/go/kakao") || href.includes("pf.kakao.com")) {
        track("contact_click", eventData("kakao", cta));
        sendFlow("kakao");
      }

      if (href.startsWith("/go/phone") || href.startsWith("tel:")) {
        track("contact_click", eventData("phone", cta));
        sendFlow("phone");
      }

      // 무료 전자책 내려받기 (2026-12-16, 상부장 처짐 페이지)
      if (href.startsWith("/ebooks/")) {
        track("ebook_download", eventData("ebook", cta));
      }

      // 자체 사진 접수 양식으로 가는 클릭도 상담 시작으로 집계
      if (link && link.origin === window.location.origin && /^\/request\/?$/.test(link.pathname)) {
        track("contact_click", eventData("request", cta));
        sendFlow("request");
      }
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}

