"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { GoogleAnalytics } from "@next/third-parties/google";
import { GA_ID, applyInternalFlagFromUrl, isInternalBrowser } from "@/lib/internal-traffic";

// 내부로 표시된 브라우저는 GA4에도 아무것도 보내지 않는다.
// GA 스크립트는 화면이 뜬 뒤(afterInteractive)에 실리므로, 이 모듈이 읽힐 때 막아 두면 첫 페이지뷰부터 빠진다.
if (typeof window !== "undefined") {
  applyInternalFlagFromUrl(window.location.search);
  if (isInternalBrowser()) {
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`] = true;
  }
}

// Vercel 분석: 페이지뷰와 contact_click 같은 이벤트 모두 이 함수를 거친다
function beforeSend(event: BeforeSendEvent) {
  try {
    applyInternalFlagFromUrl(new URL(event.url).search);
  } catch {
    // 주소를 못 읽으면 표시는 그대로 둔다
  }
  return isInternalBrowser() ? null : event;
}

export default function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={beforeSend} />
      <GoogleAnalytics gaId={GA_ID} />
    </>
  );
}
