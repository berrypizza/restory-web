import { NextResponse, type NextRequest } from "next/server";
import { youtubeLinkTarget } from "@/lib/youtube-links";

/** 유튜브 영상별 짧은 주소 (/y/upper-0829). 영상에 맞는 페이지로 보내고 어느 영상인지 꼬리표를 붙인다. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ video: string }> }) {
  const { video } = await params;
  const target = new URL(youtubeLinkTarget(video, request.nextUrl.searchParams), request.nextUrl);
  // 도착할 페이지를 나중에 바꿀 수 있게 브라우저가 기억하지 않게 한다
  return NextResponse.redirect(target, { status: 307, headers: { "Cache-Control": "no-store" } });
}
