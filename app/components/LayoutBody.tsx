"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import AttributionTracker from "@/app/components/AttributionTracker";
import ServiceAnalytics from "@/app/components/ServiceAnalytics";
import KakaoAppOpener from "@/app/components/KakaoAppOpener";
import Navbar from "@/app/components/Navbar";
import YoutubeProblemFinder from "@/app/components/YoutubeProblemFinder";
import s from "./customer.module.css";

export default function LayoutBody({
  children,
  analytics,
}: {
  children: React.ReactNode;
  analytics: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");
  const isIntake = pathname === "/request";
  const isAcademy = pathname === "/academy" || pathname?.startsWith("/academy/");
  // 고릴라상부장은 자기 네브바(app/golillaupper/GolillaNavbar)를 쓴다
  const hasOwnNavbar = pathname === "/golillaupper" || pathname?.startsWith("/golillaupper/");

  return (
    <>
      {!isAdmin && !isIntake && (
        <>
          {analytics}
          <Suspense fallback={null}>
            <AttributionTracker />
            <ServiceAnalytics />
          </Suspense>
          <KakaoAppOpener />
        </>
      )}
      {!isAdmin && !isAcademy && !isIntake && !hasOwnNavbar && <Navbar />}
      {isAdmin || isIntake || isAcademy ? children : <div id="public-content" tabIndex={-1} className={s.content}>{children}</div>}
      {!isAdmin && !isAcademy && !isIntake && <YoutubeProblemFinder />}
    </>
  );
}
