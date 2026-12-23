"use client";

import { track } from "@vercel/analytics";
import { useEffect } from "react";
import { kakaoAppUrl } from "@/lib/attribution";
import { contactChannel } from "@/lib/service-analytics";

/** 이 시간 안에 카톡으로 넘어가지 않으면 원래 링크(카카오 안내 화면)로 보낸다 */
const FALLBACK_MS = 2000;

/**
 * 인스타 앱 안에서 카톡 버튼을 누르면 카카오 안내 화면을 거치지 않고 카톡 앱을 바로 연다.
 * 안 열리면 원래 링크로 넘어가고, 한 번 안 열린 화면에서는 계속 원래 링크를 쓴다. 다른 브라우저에서는 아무 일도 하지 않는다.
 *
 * 결과는 Vercel 분석에 kakao_app_open 으로 남긴다.
 * app = 카톡이 열림, web = 카톡 대신 웹 화면이 열림, link = 안 열려서 원래 링크로 보냄
 */
export default function KakaoAppOpener() {
  useEffect(() => {
    const appUrl = kakaoAppUrl(navigator.userAgent);
    if (!appUrl) return;

    const os = appUrl.startsWith("intent:") ? "android" : "ios";
    let state: "ready" | "trying" | "failed" = "ready";
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (result: "app" | "web" | "link") => {
      if (state !== "trying") return;
      clearTimeout(timer);
      state = result === "app" ? "ready" : "failed";
      track("kakao_app_open", { os, result });
    };

    // 클릭 기록(AttributionTracker·ServiceAnalytics)은 캡처 단계라 여기보다 먼저 원래 주소를 읽는다
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || contactChannel(link.href, window.location.origin) !== "kakao") return;
      if (state !== "ready") {
        // 여는 중에 또 눌렀거나 이미 안 열린 적이 있으면 원래 링크 그대로 간다
        finish("link");
        return;
      }

      event.preventDefault();
      state = "trying";
      const startedAt = Date.now();
      const originalUrl = link.href;
      timer = setTimeout(() => {
        // 카톡에 다녀와서야 깨어난 타이머면 이미 열린 것이다
        if (Date.now() - startedAt > FALLBACK_MS + 1000) return finish("app");
        finish("link");
        window.location.assign(originalUrl);
      }, FALLBACK_MS);
      window.location.assign(appUrl);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") finish("app");
    };
    // 화면이 다른 웹 페이지로 바뀌면 visibilitychange 보다 먼저 온다
    const onPageHide = () => finish("web");

    document.addEventListener("click", onClick);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", onClick);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  return null;
}
