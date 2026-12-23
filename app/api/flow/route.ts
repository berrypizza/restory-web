import { after, NextResponse, type NextRequest } from "next/server";
import {
  cleanPath, isCountedPath, isGoal, isLinkCheck, isVisitorId, packEntry, SOURCE_COOKIE_NAME, SOURCE_COOKIE_SECONDS,
} from "@/lib/funnel";
import { countsAsCustomer, entryOf, recordVisit } from "@/lib/funnel-record";

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/** 우리 사이트 화면이 보내는 방문·상담 버튼 신호 (AttributionTracker). 무엇이 와도 204로 답한다. */
export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || !countsAsCustomer(request)) return done;

  const body = await request.text();
  if (body.length > 6000) return done;
  let input: Record<string, unknown>;
  try { input = JSON.parse(body); } catch { return done; }
  if (!input || !isVisitorId(input.visitor)) return done;
  // 접수 저장(intake)은 서버만 남길 수 있다
  const goal = isGoal(input.goal) && input.goal !== "intake" ? input.goal : null;
  const path = cleanPath(text(input.path, 1000));
  if (!isCountedPath(path)) return done;

  const search = text(input.search, 2000), referrer = text(input.referrer, 1000);
  // 상담 버튼까지 누르면 사람으로 보고 센다
  if (!goal && isLinkCheck({ search, referrer, userAgent: request.headers.get("user-agent") ?? "" })) return done;
  const { entry, fresh } = entryOf(request, search, referrer);
  const visitor = input.visitor;
  after(() => recordVisit({ visitor, entry, path, goal }));
  // 상담 버튼 신호는 새로 들어온 게 아니다. 안에서 옮겨 다니며 꼬리표가 사라진 주소로 처음 온 길을 덮지 않는다
  if (fresh && !goal) done.cookies.set(SOURCE_COOKIE_NAME, packEntry(entry), {
    path: "/", maxAge: SOURCE_COOKIE_SECONDS, sameSite: "lax", httpOnly: true, secure: request.nextUrl.protocol === "https:",
  });
  return done;
}
