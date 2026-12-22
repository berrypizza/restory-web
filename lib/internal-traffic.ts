// 우리(대표·직원·배포 확인용 브라우저)가 연 방문을 통계에서 빼기 위한 표시.
// 아무 주소 뒤에 ?internal=1 을 붙여 한 번 열면 그 브라우저는 '내부'로 표시되고,
// ?internal=0 으로 열면 표시가 지워진다. (Vercel 분석·GA4·/go 서버 기록 모두 건너뜀)

export const INTERNAL_STORAGE_KEY = "restory-internal";
export const INTERNAL_COOKIE_NAME = "restory_internal";
export const GA_ID = "G-ZT8HRBBXVR";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** 주소의 ?internal=1 / ?internal=0 을 읽어 이 브라우저의 내부 표시를 켜고 끈다. */
export function applyInternalFlagFromUrl(search: string) {
  const value = new URLSearchParams(search).get("internal");
  if (value !== "1" && value !== "0") return;

  try {
    if (value === "1") {
      localStorage.setItem(INTERNAL_STORAGE_KEY, "1");
      document.cookie = `${INTERNAL_COOKIE_NAME}=1; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    } else {
      localStorage.removeItem(INTERNAL_STORAGE_KEY);
      document.cookie = `${INTERNAL_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    }
  } catch {
    // 저장소를 막아 둔 브라우저에서는 그냥 넘어간다
  }
}

/** 직원이 관리자 화면에 로그인한 브라우저를 '내부'로 표시한다. ?internal=0 으로 지울 수 있다. */
export function markInternalBrowser() {
  try {
    if (localStorage.getItem(INTERNAL_STORAGE_KEY) !== "1") applyInternalFlagFromUrl("?internal=1");
  } catch {
    // 저장소를 막아 둔 브라우저에서는 그냥 넘어간다
  }
}

/** 내부로 표시된 브라우저이거나, 자동화 도구(Playwright 등)가 띄운 브라우저인지 */
export function isInternalBrowser() {
  if (typeof window === "undefined") return false;
  if (navigator.webdriver) return true;

  try {
    return localStorage.getItem(INTERNAL_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
