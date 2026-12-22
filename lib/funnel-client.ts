import { VISITOR_COOKIE_NAME, isVisitorId, type Goal } from "./funnel";
import { isInternalBrowser } from "./internal-traffic";

const ONE_DAY_SECONDS = 60 * 60 * 24;

function visitorId() {
  const saved = document.cookie.split("; ").find(part => part.startsWith(`${VISITOR_COOKIE_NAME}=`))?.split("=")[1];
  if (isVisitorId(saved)) return saved;
  const id = crypto.randomUUID();
  document.cookie = `${VISITOR_COOKIE_NAME}=${id}; path=/; max-age=${ONE_DAY_SECONDS}; samesite=lax`;
  return id;
}

/** 방문(goal 없음) 또는 상담 버튼 클릭을 남긴다. 화면을 막지 않고, 실패해도 조용히 넘어간다. */
export function sendFlow(goal: Goal | null = null) {
  try {
    if (isInternalBrowser()) return;
    const body = JSON.stringify({
      visitor: visitorId(), path: window.location.pathname, search: window.location.search, referrer: document.referrer, goal,
    });
    if (!navigator.sendBeacon?.("/api/flow", body)) void fetch("/api/flow", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch {
    /* 기록보다 손님 화면이 먼저다 */
  }
}
