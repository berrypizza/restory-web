import { NextRequest, NextResponse, after } from "next/server";
import { track } from "@vercel/analytics/server";
import {
  ATTRIBUTION_COOKIE_NAME,
  KAKAO_CHAT_URL,
  PHONE_HREF,
  decodeAttributionCookie,
} from "@/lib/attribution";
import { isVisitorId, VISITOR_COOKIE_NAME } from "@/lib/funnel";
import { recordGoal } from "@/lib/funnel-record";
import { INTERNAL_COOKIE_NAME } from "@/lib/internal-traffic";
import { SITE_URL } from "@/lib/landing-seo";

export const dynamic = "force-dynamic";

const ALLOWED_CHANNELS = new Set(["kakao", "phone"]);

// 서버 기록은 운영 도메인의 분석 수신 주소로 보낸다.
// (기본값인 배포 주소 *.vercel.app 은 배포 보호에 막힐 수 있다)
if (process.env.VERCEL_ENV === "production") {
  process.env.VERCEL_WEB_ANALYTICS_ENDPOINT ??= `${SITE_URL}/_vercel/insights/event`;
}

function siteHost(host: string) {
  return host.replace(/^www\./, "");
}

/**
 * 우리 사이트의 페이지에서 누른 버튼인지.
 * 그런 클릭은 브라우저(AttributionTracker)가 이미 contact_click 으로 남기므로 서버에서 다시 세지 않는다.
 * 전자책 PDF 속 링크처럼 사이트 밖에서 들어온 클릭만 서버가 남긴다.
 */
function cameFromSitePage(request: NextRequest) {
  const referer = request.headers.get("referer");
  if (!referer) return false;

  try {
    const from = new URL(referer);
    if (siteHost(from.host) !== siteHost(request.nextUrl.host)) return false;
    // /ebooks/....pdf 처럼 파일 안의 링크는 사이트 페이지가 아니다
    return !/\.[a-z0-9]{2,5}$/i.test(from.pathname);
  } catch {
    return false;
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ channel: string }> },
) {
  const { channel } = await context.params;
  const safeChannel = ALLOWED_CHANNELS.has(channel) ? channel : "kakao";
  const cta = request.nextUrl.searchParams.get("cta") || "unknown";
  const attribution = decodeAttributionCookie(
    request.cookies.get(ATTRIBUTION_COOKIE_NAME)?.value,
  );
  const isInternal = request.cookies.get(INTERNAL_COOKIE_NAME)?.value === "1";

  if (!isInternal && !cameFromSitePage(request)) {
    const headers = new Headers(request.headers);
    // 분석에서 이 클릭의 '페이지'가 /go/kakao 로 잡히게 한다 (안 그러면 홈 '/'으로 잡힐 수 있음)
    headers.set("referer", request.url);
    after(() =>
      track(
        "contact_click",
        {
          channel: safeChannel,
          cta,
          landing_path: attribution.landing_path || "",
          utm_source:
            attribution.utm_source ||
            attribution.source ||
            attribution.from ||
            attribution.ref ||
            "",
          utm_medium: attribution.utm_medium || "",
          utm_campaign: attribution.utm_campaign || "",
          via: "redirect",
        },
        { headers },
      ).catch(() => {
        // 기록이 실패해도 손님은 그대로 카톡·전화로 넘어간다
      }),
    );
  }

  // 관리자 '유입 흐름' 기록. 브라우저가 보낸 신호가 화면이 넘어가며 끊길 수 있어 서버도 남긴다.
  // 하루·기기당 한 줄이라 둘 다 남아도 한 명이다. 방문 기록이 없는 요청(로봇 등)은 전자책 PDF 버튼만 센다.
  const fromPdf = /_pdf$/.test(cta);
  if (fromPdf || isVisitorId(request.cookies.get(VISITOR_COOKIE_NAME)?.value)) {
    const goal = safeChannel === "phone" ? "phone" : "kakao";
    const page = fromPdf ? "/ebooks" : cameFromSitePage(request) ? new URL(request.headers.get("referer")!).pathname : "/";
    after(() => recordGoal(request, goal, page));
  }

  const destination =
    safeChannel === "phone" ? new URL(PHONE_HREF) : new URL(KAKAO_CHAT_URL);

  if (safeChannel === "kakao") {
    destination.searchParams.set(
      "utm_source",
      attribution.utm_source ||
        attribution.source ||
        attribution.from ||
        attribution.ref ||
        "site",
    );
    destination.searchParams.set("utm_medium", attribution.utm_medium || "cta");
    destination.searchParams.set(
      "utm_campaign",
      attribution.utm_campaign || cta,
    );
    destination.searchParams.set("utm_content", cta);
  }

  return NextResponse.redirect(destination, 307);
}
