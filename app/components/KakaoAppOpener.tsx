"use client";

import { track } from "@vercel/analytics";
import { useEffect, useRef, useState } from "react";
import KakaoIcon from "@/app/components/KakaoIcon";
import { buildTrackedContactPath, kakaoAppUrl } from "@/lib/attribution";
import { contactChannel } from "@/lib/service-analytics";
import s from "./kakaoHelp.module.css";

/** 이만큼 기다려도 카톡으로 넘어가지 않으면 안 열린 것으로 본다 */
const WAIT_MS = 1500;

/**
 * 인스타 앱 안에서는 카톡 버튼을 누르면 카카오톡 앱의 상담창을 바로 연다.
 *
 * 바로 안 열렸을 때, 손님이 "앱을 열까요?" 같은 창을 보고 있는지 앱 열기가 막혔는지는 페이지에서 구분할 수 없다.
 * 그래서 다른 화면으로 넘기지 않고, 이 페이지 위에 도움 창(다시 열기 · 전화)을 띄운다. 뒤늦게 열리면 도움 창은 사라진다.
 * 다시 열기까지 안 되면 원래 링크(카카오 안내 화면)로 보낸다.
 */
export default function KakaoAppOpener() {
  // ready → opening 여는 중 → help 도움 창 → reopening 다시 여는 중 → link 안 열리는 폰이니 원래 링크로
  const step = useRef<"ready" | "opening" | "help" | "reopening" | "link">("ready");
  const [helpHref, setHelpHref] = useState<string | null>(null);

  useEffect(() => {
    const appUrl = kakaoAppUrl(navigator.userAgent);
    if (!appUrl) return;

    const os = appUrl.startsWith("intent:") ? "android" : "ios";
    let timer: ReturnType<typeof setTimeout> | undefined;

    // app 바로 열림 · late 도움 창이 뜬 뒤에 열림 · web 카톡 대신 다른 웹 화면으로 바뀜 · link 다시 해도 안 열림
    const finish = (result: "app" | "late" | "web" | "link") => {
      clearTimeout(timer);
      step.current = result === "app" || result === "late" ? "ready" : "link";
      setHelpHref(null);
      track("kakao_app_open", { os, result });
    };
    const opened = () => finish(step.current === "opening" ? "app" : "late");

    // 클릭 기록(AttributionTracker·ServiceAnalytics)은 캡처 단계라 여기보다 먼저 원래 주소를 읽는다
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || contactChannel(link.href, window.location.origin) !== "kakao") return;
      if (step.current === "link") return;

      event.preventDefault();
      if (step.current === "opening" || step.current === "reopening") return; // 연달아 누른 것. 이미 여는 중이다

      const attempt = step.current === "help" ? "reopening" : "opening";
      step.current = attempt;
      const startedAt = Date.now();
      const href = link.getAttribute("href")!; // 적힌 그대로 써야 도움 창에서 누른 것도 클릭 기록에 잡힌다
      timer = setTimeout(() => {
        if (step.current !== attempt) return; // 그 사이 도움 창을 닫았거나 전화를 골랐다
        if (Date.now() - startedAt > WAIT_MS + 1000) return opened(); // 카톡에 가 있는 동안 멈췄다가 돌아와서야 울렸다
        if (attempt === "reopening") {
          finish("link");
          window.location.assign(href);
          return;
        }
        step.current = "help";
        setHelpHref(href);
        track("kakao_app_open", { os, result: "help" });
      }, WAIT_MS);
      window.location.assign(appUrl);
    };
    const waiting = () => step.current !== "ready" && step.current !== "link";
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden" && waiting()) opened();
    };
    // 화면이 다른 웹 페이지로 바뀌면 visibilitychange 보다 먼저 온다
    const onPageHide = () => {
      if (waiting()) finish("web");
    };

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

  if (!helpHref) return null;
  return <KakaoHelp href={helpHref} onLeave={() => { step.current = "ready"; setHelpHref(null); }} />;
}

function KakaoHelp({ href, onLeave }: { href: string; onLeave: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.focus(); // 그냥 두면 아이폰에서 첫 버튼에 파란 테두리가 생긴다
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} tabIndex={-1} className={s.sheet} aria-labelledby="kakao-help-title"
      onCancel={event => { event.preventDefault(); onLeave(); }}
      onClick={event => { if (event.target === event.currentTarget) onLeave(); }}>
      <div className={s.body}>
        <h2 id="kakao-help-title">카톡이 안 열렸나요?</h2>
        <p>다시 열거나, 전화로 편하게 물어보세요.</p>
        <a href={href} className={s.kakao} data-cta="kakao_help"><KakaoIcon />카톡 다시 열기</a>
        <a href={buildTrackedContactPath("phone", "kakao_help")} className={s.phone} data-cta="kakao_help_phone" onClick={onLeave}>전화 1688-2957</a>
        <button type="button" className={s.close} onClick={onLeave}>닫기</button>
      </div>
    </dialog>
  );
}
