// 유입 흐름(퍼널)의 규칙. 화면·데이터베이스·쿠키를 모르는 순수 함수만 둔다 (scripts/funnel.test.mjs 가 검사한다).
// 세는 단위: 하루에 기기 한 대 = 방문 1명. 하루는 한국 시간으로 바뀐다.

/** 오늘 하루만 쓰는 임의 번호. 브라우저가 만들고 24시간 뒤 사라진다. */
export const VISITOR_COOKIE_NAME = "restory_visit";
/** 마지막으로 들어온 길 (예: ad_meta~reel_pov_install). 30일 안에 직접 다시 온 손님을 처음 온 길로 센다. */
export const SOURCE_COOKIE_NAME = "restory_from";
export const SOURCE_COOKIE_SECONDS = 60 * 60 * 24 * 30;

export const GOALS = ["kakao", "phone", "request", "intake"] as const;
export type Goal = (typeof GOALS)[number];
export const isGoal = (value: unknown): value is Goal => GOALS.includes(value as Goal);

// ───────── 어디서 왔나 ─────────

export const SOURCE_LABEL = {
  ad_meta: "메타 광고",
  ad_naver: "네이버 광고",
  ad_google: "구글 광고",
  naver: "네이버 검색",
  naver_blog: "네이버 블로그·카페",
  instagram: "인스타 (광고 말고)",
  facebook: "페이스북 (광고 말고)",
  threads: "쓰레드",
  youtube: "유튜브",
  google: "구글 검색",
  daum: "다음 검색",
  bing: "빙 검색",
  ai: "AI (챗GPT 등)",
  kakao: "카톡에서 누른 링크",
  ebook: "전자책 PDF",
  link: "다른 사이트",
  direct: "직접·모름",
} as const;
export type SourceKey = keyof typeof SOURCE_LABEL;
export const isSource = (value: unknown): value is SourceKey => typeof value === "string" && Object.hasOwn(SOURCE_LABEL, value);
export type Entry = { source: SourceKey; tag: string };

const PAID = /^(paid|paid[_-]?social|cpc|ppc|cpm|ads?|display)$/i;
const AI = /chatgpt|openai|perplexity|gemini|claude|copilot/i;

/** 소재 이름처럼 짧은 표시만 남긴다. */
export function cleanTag(value: string | null | undefined) {
  return (value ?? "").replace(/[^\p{L}\p{N}_.\- ]/gu, "").trim().slice(0, 60);
}

function hostOf(referrer: string) {
  try { return new URL(referrer).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return ""; }
}
const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

function sourceByName(name: string): SourceKey | null {
  const n = name.toLowerCase();
  if (!n) return null;
  if (AI.test(n)) return "ai";
  if (/^(ig|insta|instagram)/.test(n)) return "instagram";
  if (/^(fb|facebook|meta)/.test(n)) return "facebook";
  if (/^threads/.test(n)) return "threads";
  if (/^(yt|youtube)/.test(n)) return "youtube";
  if (/blog|cafe/.test(n)) return "naver_blog";
  if (/^naver/.test(n)) return "naver";
  if (/^google/.test(n)) return "google";
  if (/^(daum|kakao)/.test(n)) return n.startsWith("daum") ? "daum" : "kakao";
  if (/ebook|pdf/.test(n)) return "ebook";
  return null;
}

/** 주소의 꼬리표 → 이전 사이트 → 앱 안 브라우저 순서로 들어온 길을 알아본다. 모르면 direct. */
export function classifyEntry(input: { search: string; referrer: string; siteHost: string; userAgent: string }): Entry {
  const q = new URLSearchParams(input.search);
  // 유튜브 손님에게 뜨는 '서비스 찾기' 창에서 고른 주소는 새로 들어온 길이 아니다 (기억해 둔 영상 이름을 쓴다)
  if (q.get("utm_medium") === "problem_finder") return { source: "direct", tag: "" };
  const named = q.get("utm_source") || q.get("source") || q.get("from") || q.get("ref") || "";
  const tag = cleanTag(q.get("utm_content") || q.get("utm_campaign"));
  const byName = sourceByName(named);
  if (PAID.test(q.get("utm_medium") ?? "")) {
    if (byName === "naver") return { source: "ad_naver", tag };
    if (byName === "google") return { source: "ad_google", tag };
    // 예전 메타 광고는 utm_source 없이 utm_medium=paid 만 붙어 있다
    if (!named || ["facebook", "instagram", "threads"].includes(byName ?? "")) return { source: "ad_meta", tag };
  }
  if (q.has("n_media") || q.has("n_query") || q.has("n_ad")) return { source: "ad_naver", tag: tag || cleanTag(q.get("n_query")) };
  if (q.has("gclid")) return { source: "ad_google", tag };
  if (byName) return { source: byName, tag };
  if (named) return { source: "link", tag: cleanTag(named) };

  const host = hostOf(input.referrer);
  const inside = host && (under(host, "restorystudio.co.kr") || host === input.siteHost.toLowerCase().replace(/^www\./, "").replace(/:\d+$/, ""));
  if (host && !inside) {
    if (host === "com.google.android.googlequicksearchbox") return { source: "google", tag: "" };
    if (host === "ads.naver.com" || under(host, "ad.search.naver.com")) return { source: "ad_naver", tag: "" };
    if (/(^|\.)(blog|cafe)\.naver\.com$|naverblogwidget\.com$/.test(host)) return { source: "naver_blog", tag: "" };
    if (under(host, "naver.com")) return { source: "naver", tag: "" };
    if (AI.test(host)) return { source: "ai", tag: "" };
    if (/(^|\.)google\.[a-z.]+$/.test(host)) return { source: "google", tag: "" };
    if (under(host, "daum.net")) return { source: "daum", tag: "" };
    if (under(host, "bing.com")) return { source: "bing", tag: "" };
    if (under(host, "threads.com") || under(host, "threads.net")) return { source: "threads", tag: "" };
    if (under(host, "instagram.com")) return { source: "instagram", tag: "" };
    if (under(host, "facebook.com")) return { source: "facebook", tag: "" };
    if (under(host, "youtube.com") || host === "youtu.be") return { source: "youtube", tag: "" };
    if (under(host, "kakao.com")) return { source: "kakao", tag: "" };
    return { source: "link", tag: cleanTag(host) };
  }
  if (!inside) {
    if (/KAKAOTALK/i.test(input.userAgent)) return { source: "kakao", tag: "" };
    if (/Instagram/i.test(input.userAgent)) return { source: "instagram", tag: "" };
    if (/FBAN|FBAV/i.test(input.userAgent)) return { source: "facebook", tag: "" };
  }
  return { source: "direct", tag: "" };
}

export const packEntry = (entry: Entry) => `${entry.source}~${entry.tag}`;
export function unpackEntry(value: string | undefined): Entry | null {
  const [source, tag = ""] = (value ?? "").split("~");
  return isSource(source) && source !== "direct" ? { source, tag: cleanTag(tag) } : null;
}

// ───────── 사람만 세기 ─────────

// 검색 로봇·링크 미리보기·측정기. 인스타·카톡 앱 안 브라우저와 CUBOT 휴대폰은 사람이라 여기에 걸리면 안 된다 (검사에 있음)
const BOT = /(?<!cu)bot(?:\b|\/)|crawl|spider|slurp|externalhit|externalagent|scrap|slackbot|discordbot|whatsapp|telegram|headless|curl|wget|python|httpclient|okhttp|node-fetch|undici|axios|go-http|java\/|yeti|daumoa|googleother|google-|inspectiontool|lighthouse|pagespeed|ptst|validator|feedfetcher/i;
export const isBot = (userAgent: string) => !userAgent || BOT.test(userAgent);

/**
 * 유튜브에 링크를 저장하면 구글이 그 링크를 PC 브라우저로 여러 번 열어 본다 (2026-12-22 하루에 36번). 로봇 이름표가 없어 isBot 에 안 걸린다.
 * 진짜 손님은 youtube.com 이나 유튜브 앱에서 오거나 이전 사이트가 비어 있다. google.com 에서 오지 않는다.
 */
export function isLinkCheck(input: { search: string; referrer: string; userAgent: string }) {
  return sourceByName(new URLSearchParams(input.search).get("utm_source") ?? "") === "youtube" &&
    /^https?:\/\/(www\.)?google\.[a-z.]+(\/|$)/i.test(input.referrer) &&
    !/Mobi|Android|iPhone|iPad/i.test(input.userAgent);
}

export const isVisitorId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

/** 세지 않는 화면: 관리자, 부스터 강의(academy), 커뮤니티 */
export const isCountedPath = (path: string) => !/^\/(admin|academy|community|api)(\/|$)/.test(path);

export function cleanPath(value: string) {
  let path = value.split(/[?#]/, 1)[0];
  try { path = decodeURIComponent(path); } catch { /* 깨진 주소는 그대로 둔다 */ }
  path = path.replace(/\/+$/, "").slice(0, 200);
  return path.startsWith("/") ? path : "/";
}

// ───────── 어느 페이지인가 ─────────

export const PAGE_GROUPS = ["door", "cabinet", "leather", "home"] as const;
export type PageGroup = (typeof PAGE_GROUPS)[number];
export const PAGE_GROUP_LABEL: Record<PageGroup, string> = { door: "문짝·주방", cabinet: "상·하부장", leather: "의자·소파", home: "홈·그 밖" };

const NAMED: Record<string, [PageGroup, string]> = {
  "/": ["home", "홈"],
  "/cases": ["home", "시공 사례"],
  "/tips": ["home", "수리 가이드"],
  "/request": ["home", "사진 접수 양식"],
  "/ebooks": ["home", "전자책 PDF"],
  "/landing/sink-door-swollen": ["door", "물먹은 문짝 (광고용)"],
  "/landing/sink-door-kitchen": ["door", "매일 보는 주방 (광고용)"],
  "/kitchen": ["door", "주방 전체"],
  "/kitchen/sink-door": ["door", "싱크대 문짝 교체"],
  "/kitchen/fridge-cabinet": ["door", "냉장고장"],
  "/repair": ["cabinet", "수리 전체"],
  "/repair/sangbujang": ["cabinet", "상부장 처짐"],
  "/repair/habujang": ["cabinet", "하부장"],
  "/repair/sink-top-crack": ["cabinet", "상판 크랙"],
  "/golillaupper": ["cabinet", "고릴라상부장"],
  "/leather": ["leather", "가죽 전체"],
  "/leather/restaurant-chair": ["leather", "식당 의자"],
  "/leather/meeting-table": ["leather", "회의 테이블"],
  "/sofa": ["leather", "소파 꺼짐"],
};
export const UNKNOWN_PATH = "?";

export function describePage(path: string): { group: PageGroup; label: string } {
  if (path === UNKNOWN_PATH) return { group: "home", label: "페이지 기록 없음" };
  const named = Object.hasOwn(NAMED, path) ? NAMED[path] : undefined;
  if (named) return { group: named[0], label: named[1] };
  const top = path.split("/")[1];
  if (top === "cases") return { group: "home", label: "시공 사례" };
  if (top === "tips") return { group: "home", label: "수리 가이드" };
  if (top === "golillaupper") return { group: "cabinet", label: "고릴라상부장" };
  // 지역·키워드 글은 수천 개라 서비스별로 묶는다
  if (top === "kitchen" || top === "landing") return { group: "door", label: "문짝·주방 지역 글" };
  if (top === "sofa" || top === "leather") return { group: "leather", label: "의자·소파 지역 글" };
  if (top === "repair") return /소파|쇼파|sofa/.test(path) ? { group: "leather", label: "의자·소파 지역 글" } : { group: "cabinet", label: "상·하부장 지역 글" };
  return { group: "home", label: "그 밖의 페이지" };
}
