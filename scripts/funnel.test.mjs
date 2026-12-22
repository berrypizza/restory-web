import test from "node:test";
import assert from "node:assert/strict";
import { classifyEntry, cleanPath, describePage, isBot, isCountedPath, packEntry, SOURCE_LABEL, unpackEntry } from "../lib/funnel.ts";

const PHONE = "Mozilla/5.0 (Linux; Android 15; SM-S938N) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";
const from = (search, referrer = "", userAgent = PHONE) => {
  const { source, tag } = classifyEntry({ search, referrer, userAgent, siteHost: "www.restorystudio.co.kr" });
  return tag ? `${source}:${tag}` : source;
};

test("광고는 꼬리표로 알아본다", () => {
  assert.equal(from("?utm_source=meta&utm_medium=paid_social&utm_campaign=sink_door_reel_2026_12&utm_content=reel_pov_install", "https://www.instagram.com/"), "ad_meta:reel_pov_install");
  assert.equal(from("?utm_medium=paid&utm_campaign=120249403978660561&fbclid=x"), "ad_meta:120249403978660561");
  assert.equal(from("?utm_source=tiktok&utm_medium=paid"), "link:tiktok");
  assert.equal(from("?n_media=27758&n_query=%EC%8B%B1%ED%81%AC%EB%8C%80"), "ad_naver:싱크대");
  assert.equal(from("", "https://m.ad.search.naver.com/x"), "ad_naver");
});

test("검색·앱·다른 사이트를 나눈다", () => {
  assert.equal(from("?utm_source=ig&utm_medium=social&utm_content=link_in_bio&fbclid=x", "https://l.instagram.com/"), "instagram:link_in_bio");
  assert.equal(from("", "https://m.search.naver.com/search.naver?query=a"), "naver");
  assert.equal(from("", "https://m.blog.naver.com/a/1"), "naver_blog");
  assert.equal(from("", "https://www.google.co.kr/"), "google");
  assert.equal(from("", "https://gemini.google.com/app"), "ai");
  assert.equal(from("?utm_source=chatgpt.com"), "ai");
  assert.equal(from("?from=youtube"), "youtube");
  assert.equal(from("", "https://www.ddanzi.com/free/1"), "link:ddanzi.com");
  assert.equal(from("", "", `${PHONE} KAKAOTALK 25.1.0`), "kakao");
  assert.equal(from("", "", `${PHONE} Instagram 360.0.0`), "instagram");
});

test("직접 방문과 사이트 안 이동은 direct", () => {
  assert.equal(from(""), "direct");
  assert.equal(from("", "https://restorystudio.co.kr/sofa"), "direct");
  assert.equal(from("", "https://www.restorystudio.co.kr/", `${PHONE} Instagram 360.0.0`), "direct");
  assert.equal(from("", "엉뚱한 값"), "direct");
  assert.equal(classifyEntry({ search: "", referrer: "http://localhost:3000/a", userAgent: PHONE, siteHost: "localhost:3000" }).source, "direct");
});

test("앱 안 브라우저는 사람, 로봇은 뺀다", () => {
  for (const agent of [`${PHONE} Instagram 360.0.0`, `${PHONE} KAKAOTALK 25.1.0`, `${PHONE} [FBAN/FBIOS;FBAV/1]`, `${PHONE} NAVER(inapp; search; 2000)`, `${PHONE} CUBOT NOTE`]) assert.equal(isBot(agent), false, agent);
  for (const agent of ["", "facebookexternalhit/1.1", "Mozilla/5.0 (compatible; Yeti/1.1)", "Mozilla/5.0 (compatible; Googlebot/2.1)", "kakaotalk-scrap/1.0", "Mozilla/5.0 HeadlessChrome/131", "curl/8"]) assert.equal(isBot(agent), true, agent);
});

test("주소를 페이지 묶음으로 바꾼다", () => {
  assert.equal(cleanPath("/kitchen/%EC%9D%B8%EC%B2%9C/?a=1#b"), "/kitchen/인천");
  assert.equal(cleanPath("https://evil.test"), "/");
  assert.equal(cleanPath("/%E0%A4%A"), "/%E0%A4%A");
  assert.equal(describePage("/landing/sink-door-kitchen").group, "door");
  assert.equal(describePage("/repair/인천-소파-수리").group, "leather");
  assert.equal(describePage("/repair/검단-싱크대-상부장-수리").group, "cabinet");
  assert.equal(describePage("/constructor").label, "그 밖의 페이지");
  assert.equal(isCountedPath("/admin"), false);
  assert.equal(isCountedPath("/academy/consult"), false);
  assert.equal(isCountedPath("/administrator"), true);
});

test("기억해 둔 길은 아는 값만 되돌린다", () => {
  assert.deepEqual(unpackEntry(packEntry({ source: "ad_meta", tag: "reel_pov_install" })), { source: "ad_meta", tag: "reel_pov_install" });
  for (const bad of [undefined, "", "direct~", "nope~x", "__proto__~x"]) assert.equal(unpackEntry(bad), null);
  for (const key of Object.keys(SOURCE_LABEL)) assert.match(key, /^[a-z_]{2,16}$/);
});
