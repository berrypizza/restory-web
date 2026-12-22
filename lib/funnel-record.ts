import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import {
  classifyEntry, cleanPath, isBot, isCountedPath, isVisitorId, SOURCE_COOKIE_NAME, unpackEntry, VISITOR_COOKIE_NAME,
  type Entry, type Goal,
} from "./funnel";
import { INTERNAL_COOKIE_NAME } from "./internal-traffic";

type Visit = { visitor: string; entry: Entry; path: string; goal: Goal | null };

/** 우리 기기·로봇·해외 접속은 세지 않는다 (지금까지 유입 분석과 같은 기준). */
export function countsAsCustomer(request: NextRequest) {
  const country = request.headers.get("x-vercel-ip-country");
  return request.cookies.get(INTERNAL_COOKIE_NAME)?.value !== "1" &&
    !isBot(request.headers.get("user-agent") ?? "") && (!country || country === "KR");
}

/** 이번에 들어온 길. 직접 왔으면 30일 안에 기억해 둔 길을 쓴다. */
export function entryOf(request: NextRequest, search: string, referrer: string) {
  const found = classifyEntry({ search, referrer, siteHost: request.headers.get("host") ?? request.nextUrl.host, userAgent: request.headers.get("user-agent") ?? "" });
  if (found.source !== "direct") return { entry: found, fresh: true };
  return { entry: unpackEntry(request.cookies.get(SOURCE_COOKIE_NAME)?.value) ?? found, fresh: false };
}

/** 기록이 실패해도 손님 화면에는 아무 영향이 없어야 한다. */
export async function recordVisit({ visitor, entry, path, goal }: Visit) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return;
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { error } = await db.rpc("record_site_visit", {
      p_visitor: visitor, p_source: entry.source, p_tag: entry.tag, p_path: path, p_goal: goal,
    });
    if (error) console.error("유입 기록 실패", error.code);
  } catch {
    console.error("유입 기록 실패");
  }
}

/** 서버에서 확실히 아는 목표(접수 저장, 전자책 속 링크)를 남긴다. */
export async function recordGoal(request: NextRequest, goal: Goal, path: string) {
  if (!countsAsCustomer(request)) return;
  const saved = request.cookies.get(VISITOR_COOKIE_NAME)?.value;
  const visitor = isVisitorId(saved) ? saved : crypto.randomUUID();
  const { entry } = entryOf(request, "", "");
  const page = cleanPath(path);
  if (isCountedPath(page)) await recordVisit({ visitor, entry: entry.source === "direct" && page === "/ebooks" ? { source: "ebook", tag: "" } : entry, path: page, goal });
}
