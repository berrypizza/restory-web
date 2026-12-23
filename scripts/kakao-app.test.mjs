import test from "node:test";
import assert from "node:assert/strict";
import { KAKAO_CHAT_URL, kakaoAppUrl } from "../lib/attribution.ts";

const INSTA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 361.0.0.35.82 (iPhone16,1; iOS 18_1; ko_KR; ko; scale=3.00; 1179x2556; 665280022)";
const INSTA_GALAXY = "Mozilla/5.0 (Linux; Android 14; SM-S928N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 480dpi; 1080x2340; samsung; SM-S928N; e3q; qcom; ko_KR)";

test("인스타 앱 안에서는 웹 주소와 같은 채널의 카톡 상담창을 바로 연다", () => {
  assert.equal(KAKAO_CHAT_URL, "http://pf.kakao.com/_hQExjX/chat");
  const iphone = new URL(kakaoAppUrl(INSTA_IPHONE));
  assert.equal(iphone.host, "talk-apps.kakao.com");
  assert.equal(decodeURIComponent(iphone.pathname), "/scheme/kakaoplus://plusfriend/chat/_hQExjX?fromtype=web");
  assert.equal(kakaoAppUrl(`${INSTA_IPHONE} Safari/604.1`), iphone.href);
  assert.equal(kakaoAppUrl(INSTA_GALAXY), "intent://plusfriend/chat/_hQExjX?fromtype=web#Intent;scheme=kakaoplus;package=com.kakao.talk;end");
});

test("인스타가 아니면 원래 링크 그대로다", () => {
  for (const userAgent of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; SM-S928N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK 25.1.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 2000; 12.9.0)",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "",
  ]) assert.equal(kakaoAppUrl(userAgent), null, userAgent);
});
