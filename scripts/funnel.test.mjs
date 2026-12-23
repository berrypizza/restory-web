import test from "node:test";
import assert from "node:assert/strict";
import { classifyEntry, cleanPath, describePage, isBot, isCountedPath, isLinkCheck, packEntry, SOURCE_LABEL, unpackEntry } from "../lib/funnel.ts";
import { youtubeLinkTarget, youtubeName } from "../lib/youtube-links.ts";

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

test("유튜브 짧은 주소는 영상에 맞는 페이지로 보내고 영상 이름을 남긴다", () => {
  const open = (slug, query = "") => {
    const url = new URL(youtubeLinkTarget(slug, new URLSearchParams(query)), "https://www.restorystudio.co.kr");
    assert.equal(url.host, "www.restorystudio.co.kr", slug);
    return [url.pathname, from(url.search, "https://www.youtube.com/")];
  };
  assert.deepEqual(open("upper-0829"), ["/repair/sangbujang", "youtube:upper-0829"]);
  assert.deepEqual(open("door-1222"), ["/kitchen/sink-door", "youtube:door-1222"]);
  assert.deepEqual(open("sofa-0705"), ["/sofa", "youtube:sofa-0705"]);
  assert.deepEqual(open("chair-0518"), ["/leather/restaurant-chair", "youtube:chair-0518"]);
  assert.deepEqual(open("table-0713"), ["/leather/meeting-table", "youtube:table-0713"]);
  assert.deepEqual(open("channel"), ["/", "youtube:channel"]);
  // 도착 페이지는 모두 유입 흐름이 이름을 아는 페이지다
  for (const topic of ["door", "upper", "sofa", "chair", "table"]) assert.doesNotMatch(describePage(open(`${topic}-0101`)[0]).label, /지역 글|그 밖/);
  // 새 영상은 코드에 안 적어도 되고, 대문자·오타여도 손님은 들어온다
  assert.deepEqual(open("Door-0105"), ["/kitchen/sink-door", "youtube:door-0105"]);
  assert.deepEqual(open("dor-0105"), ["/", "youtube:dor-0105"]);
  assert.deepEqual(open("constructor-1"), ["/", "youtube:constructor-1"]);
  assert.deepEqual(open("//evil.test"), ["/", "youtube:eviltest"]);
  assert.deepEqual(open("upper-0829", "utm_source=x&utm_content=y&finder=1"), ["/repair/sangbujang", "youtube:upper-0829"]);
});

test("유튜브 영상 이름을 한국말로 보여 준다", () => {
  assert.equal(youtubeName("upper-0829"), "할머니 상부장 추락 (8/29)");
  assert.equal(youtubeName("channel"), "채널 프로필 링크");
  assert.equal(youtubeName("door-0105"), "문짝 영상 (1/5)");
  assert.equal(youtubeName("door-event"), "문짝 영상 (event)");
  assert.equal(youtubeName("door"), "문짝 영상");
  assert.equal(youtubeName("dor-0105"), "dor-0105");
  assert.equal(youtubeName("constructor"), "constructor");
});

test("이미 퍼진 유튜브 주소도 유튜브로 센다", () => {
  assert.equal(from("?from=youtube", "https://www.youtube.com/"), "youtube");
  assert.equal(from("", "https://www.youtube.com/"), "youtube");
  assert.equal(from("", "https://youtu.be/"), "youtube");
  // 유튜브 손님용 '서비스 찾기' 창에서 고른 주소는 새로 들어온 길이 아니다
  assert.equal(from("?utm_source=youtube&utm_medium=problem_finder&utm_campaign=choice_sangbujang", "https://www.youtube.com/"), "direct");
});

test("유튜브에 링크를 저장할 때 구글이 열어 보는 건 세지 않는다", () => {
  const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36";
  const video = "?utm_source=youtube&utm_medium=video&utm_campaign=door-1222";
  const check = (referrer, search = video, userAgent = PC) => isLinkCheck({ search, referrer, userAgent });
  assert.equal(check("https://www.google.com/"), true);
  assert.equal(check("https://google.com"), true);
  // 진짜 유튜브 손님: PC, 휴대폰 웹, 안드로이드 앱, 이전 사이트가 비어 있는 앱
  assert.equal(check("https://www.youtube.com/"), false);
  assert.equal(check("https://m.youtube.com/", video, PHONE), false);
  assert.equal(check("android-app://com.google.android.youtube/", video, PHONE), false);
  assert.equal(check("android-app://com.google.android.youtube/"), false);
  assert.equal(check(""), false);
  assert.equal(check("https://www.google.com/", video, PHONE), false);
  // 구글에서 검색해 온 손님, 다른 꼬리표
  assert.equal(check("https://www.google.com/", ""), false);
  assert.equal(check("https://www.google.com/", "?utm_source=ig&utm_medium=social"), false);
  assert.equal(check("https://www.google.com/", "?utm_source=google&utm_medium=cpc"), false);
});
