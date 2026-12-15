import type { MetadataRoute } from "next";
import { cases } from "@/lib/case-data";
import { events } from "@/lib/event-data";
import {
  REPAIR_KEYWORD_SLUGS,
  KITCHEN_KEYWORD_SLUGS,
  LEATHER_KEYWORD_SLUGS,
  SOFA_KEYWORD_SLUGS,
} from "@/lib/keyword-slugs";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://www.restorystudio.co.kr";

  // ── 정적 페이지 ──────────────────────────────────────────
  const staticPages = [
    {
      path: "",
      priority: 1.0,
      changeFrequency: "weekly" as const,
      lastModified: "2026-06-01",
    },
    {
      path: "/philosophy",
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: "2026-10-07",
    },
    {
      path: "/academy",
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: "2026-10-31",
    },
    {
      path: "/repair",
      priority: 0.85,
      changeFrequency: "weekly" as const,
      lastModified: "2026-10-08",
    },
    {
      path: "/kitchen",
      priority: 0.85,
      changeFrequency: "weekly" as const,
      lastModified: "2026-10-08",
    },
    {
      path: "/leather",
      priority: 0.8,
      changeFrequency: "weekly" as const,
      lastModified: "2026-10-08",
    },
    {
      path: "/repair/sangbujang",
      priority: 0.9,
      changeFrequency: "weekly" as const,
      lastModified: "2026-12-14",
    },
    {
      path: "/golillaupper",
      priority: 0.8,
      changeFrequency: "weekly" as const,
      lastModified: "2026-12-10",
    },
    {
      path: "/kitchen/sink-door",
      priority: 0.9,
      changeFrequency: "weekly" as const,
      lastModified: "2026-10-12",
    },
    {
      path: "/leather/restaurant-chair",
      priority: 0.9,
      changeFrequency: "weekly" as const,
      lastModified: "2026-06-01",
    },
    {
      path: "/leather/meeting-table",
      priority: 0.8,
      changeFrequency: "weekly" as const,
      lastModified: "2026-07-13",
    },
    {
      path: "/sofa",
      priority: 0.9,
      changeFrequency: "weekly" as const,
      lastModified: "2026-06-01",
    },
    {
      path: "/cases",
      priority: 0.8,
      changeFrequency: "weekly" as const,
      lastModified: "2026-06-01",
    },
    {
      path: "/events",
      priority: 0.7,
      changeFrequency: "weekly" as const,
      lastModified: "2026-10-12",
    },
    {
      path: "/repair/habujang",
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: "2026-05-01",
    },
    {
      path: "/repair/sink-top-crack",
      priority: 0.8,
      changeFrequency: "weekly" as const,
      lastModified: "2026-08-25",
    },
    {
      path: "/kitchen/fridge-cabinet",
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: "2026-05-01",
    },
    {
      path: "/kitchen/rocheong",
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: "2026-05-01",
    },
  ];

  const staticEntries = staticPages.map((page) => ({
    url: `${base}${page.path}`,
    lastModified: new Date(page.lastModified).toISOString(),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));

  // ── 키워드 랜딩 페이지 ───────────────────────────────────
  // priority 0.5 — 메인/서비스 페이지보다 낮게 설정 (네이버 크롤 우선순위 조정)
  // 상부장 키워드 페이지는 2026-12-14에 가격(25·30·35만 원)을 뺐습니다.
  // app/repair/[slug]/page.tsx의 getLandingType과 같은 기준으로 고릅니다.
  const isSangbujangKeyword = (slug: string) => {
    const kw = slug.replace(/-/g, " ");
    if (kw.includes("하부장") || kw.includes("밑판")) return false;
    return kw.includes("상부장") || kw.includes("주방장");
  };
  const repairKeywordEntries = REPAIR_KEYWORD_SLUGS.map((slug) => ({
    url: `${base}/repair/${encodeURIComponent(slug)}`,
    lastModified: new Date(
      isSangbujangKeyword(slug) ? "2026-12-14" : "2026-06-01",
    ).toISOString(),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  const kitchenKeywordEntries = KITCHEN_KEYWORD_SLUGS.map((slug) => ({
    url: `${base}/kitchen/${encodeURIComponent(slug)}`,
    lastModified: new Date("2026-10-12").toISOString(),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  const leatherKeywordEntries = LEATHER_KEYWORD_SLUGS.map((slug) => ({
    url: `${base}/leather/${encodeURIComponent(slug)}`,
    lastModified: new Date("2026-06-01").toISOString(),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  const sofaKeywordEntries = SOFA_KEYWORD_SLUGS.map((slug) => ({
    url: `${base}/sofa/${encodeURIComponent(slug)}`,
    lastModified: new Date("2026-06-01").toISOString(),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  // ── 케이스 페이지 ────────────────────────────────────────
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // 실제 제목 수정일을 반영합니다. 현장 작업 날짜는 변경하지 않습니다.
  const revisedCaseIds = new Set([
    "case-009", "case-017", "case-019", "case-020", "case-021",
    "case-022", "case-029", "case-030", "case-035", "case-038",
  ]);
  const caseEntries = cases.map((c) => {
    const caseDate = c.date ? new Date(c.date) : new Date(0);
    const isRecent = caseDate >= thirtyDaysAgo;
    return {
      url: `${base}/cases/${c.id}`,
      lastModified: revisedCaseIds.has(c.id)
        ? new Date("2026-10-12").toISOString()
        : caseDate.toISOString(),
      changeFrequency: "monthly" as const,
      priority: isRecent ? 0.8 : 0.6,
    };
  });

  const eventEntries = events.map((event) => ({
    url: base + "/events/" + event.id,
    lastModified: new Date("2026-10-12").toISOString(),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  return [
    ...staticEntries,
    ...eventEntries,
    ...repairKeywordEntries,
    ...kitchenKeywordEntries,
    ...leatherKeywordEntries,
    ...sofaKeywordEntries,
    ...caseEntries,
  ];
}
