const KAKAO_CHANNEL_ID = "_hQExjX";
export const KAKAO_CHAT_URL = `http://pf.kakao.com/${KAKAO_CHANNEL_ID}/chat`;
export const PHONE_HREF = "tel:1688-2957";
/** 사이트 공통 카톡 상담 버튼 문구 (노란 카카오 버튼) */
export const KAKAO_CTA_LABEL = "카톡 1초 상담";

export const ATTRIBUTION_COOKIE_NAME = "restory_attribution";
export const ATTRIBUTION_STORAGE_KEY = "restory-attribution";

export const ATTRIBUTION_PARAM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "source",
  "from",
  "ref",
] as const;

export type AttributionParamKey = (typeof ATTRIBUTION_PARAM_KEYS)[number];

export type AttributionData = Partial<Record<AttributionParamKey, string>> & {
  landing_path?: string;
  referrer?: string;
  captured_at?: string;
};

export function hasAttributionParams(searchParams: URLSearchParams) {
  return ATTRIBUTION_PARAM_KEYS.some((key) => searchParams.has(key));
}

export function attributionFromSearchParams(
  searchParams: URLSearchParams,
): AttributionData {
  const data: AttributionData = {};

  ATTRIBUTION_PARAM_KEYS.forEach((key) => {
    const value = searchParams.get(key);
    if (value) data[key] = value.slice(0, 120);
  });

  return data;
}

export function encodeAttributionCookie(data: AttributionData) {
  return encodeURIComponent(JSON.stringify(data));
}

export function decodeAttributionCookie(value?: string): AttributionData {
  if (!value) return {};

  try {
    const parsed = JSON.parse(decodeURIComponent(value));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    return parsed as AttributionData;
  } catch {
    return {};
  }
}

export function buildTrackedContactPath(channel: "kakao" | "phone", cta?: string) {
  const params = new URLSearchParams();
  if (cta) params.set("cta", cta);

  const query = params.toString();
  return `/go/${channel}${query ? `?${query}` : ""}`;
}

/**
 * 인스타 앱 안에서 카톡 상담창을 바로 여는 주소. 인스타 앱이 아니면 null.
 * 인스타 안에서 pf.kakao.com 을 열면 '카카오톡에서 시작하기'를 더 눌러야 하는 안내 화면이 먼저 뜬다 (2026-12-23 확인).
 * 그 버튼이 여는 주소를 그대로 쓴다: 아이폰은 유니버설 링크, 안드로이드는 인텐트.
 */
export function kakaoAppUrl(userAgent: string): string | null {
  if (!/Instagram/i.test(userAgent)) return null;

  const chat = `plusfriend/chat/${KAKAO_CHANNEL_ID}?fromtype=web`;
  if (/Android/i.test(userAgent)) return `intent://${chat}#Intent;scheme=kakaoplus;package=com.kakao.talk;end`;
  if (/iPhone|iPad|iPod/i.test(userAgent)) return `https://talk-apps.kakao.com/scheme/${encodeURIComponent(`kakaoplus://${chat}`)}`;
  return null;
}
