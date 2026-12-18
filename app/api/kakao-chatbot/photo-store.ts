import { put } from "@vercel/blob";

/*
 * 📷 사진 보내기(보안 이미지 플러그인)로 받은 사진 주소(secure.kakaocdn.net)는 서명된 임시 주소라 10분 뒤 410으로 막힘.
 * 고객 말풍선에는 "총 n장의 이미지를 안전하게 보안처리하여 전송하였습니다."라는 글만 남고, 그 주소를 그대로 답에 띄우면
 * 10분 뒤부터 고객 채팅방과 파트너센터 1:1 채팅의 사진 카드가 하얗게 비어 보임 (2026-12-17 파트너센터에서 확인).
 * 그래서 받자마자 사진을 우리 저장소(Vercel Blob 공개 저장소)에 옮겨 두고 그 주소를 띄움.
 * 사진은 긴 변 1600px JPEG로 줄이고, 촬영 위치 같은 메타데이터는 지움. 주소에는 고객 정보를 넣지 않음.
 * 저장소가 연결되지 않았거나 옮기지 못한 사진은 받은 주소를 그대로 씀 (예전과 같음).
 */

const MAX_SOURCE_BYTES = 20_000_000;
const MAX_SIDE = 1600;

type Sharp = typeof import("sharp");

async function loadSharp(): Promise<Sharp | null> {
  try {
    return (await import("sharp")).default;
  } catch {
    return null;
  }
}

/** 카카오 사진 주소만 받음 (다른 서버로 요청을 보내지 않도록) */
function isKakaoPhoto(url: string) {
  try {
    const { protocol, hostname } = new URL(url);
    return (protocol === "https:" || protocol === "http:") && /(?:^|\.)kakaocdn\.net$/i.test(hostname);
  } catch {
    return false;
  }
}

/** Vercel에서 Blob 저장소를 프로젝트에 연결하면 생기는 값 — 없으면 옮기지 않음 */
export const canKeepPhotos = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

async function shrink(sharp: Sharp | null, source: Buffer): Promise<Buffer | null> {
  if (!sharp) return null;
  try {
    return await sharp(source).rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

async function keepOne(url: string, sharp: Sharp | null, signal: AbortSignal): Promise<string> {
  if (!isKakaoPhoto(url)) throw new Error("NotKakaoPhoto");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Download${response.status}`);
  if (response.url && !isKakaoPhoto(response.url)) throw new Error("RedirectedAway");
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type && !type.startsWith("image/")) throw new Error("NotImage");
  if (Number(response.headers.get("content-length")) > MAX_SOURCE_BYTES) throw new Error("TooLarge");
  const source = Buffer.from(await response.arrayBuffer());
  if (!source.length || source.length > MAX_SOURCE_BYTES) throw new Error("TooLarge");
  // 줄이지 못한 사진(sharp가 못 여는 형식 등)은 받은 그대로 올림
  const jpeg = await shrink(sharp, source);
  const month = new Date().toISOString().slice(0, 7);
  const blob = await put(`kakao-chat/${month}/photo.jpg`, jpeg ?? source, {
    access: "public",
    addRandomSuffix: true,
    contentType: jpeg ? "image/jpeg" : type || "image/jpeg",
    cacheControlMaxAge: 31_536_000,
    abortSignal: signal,
  });
  return blob.url;
}

/**
 * 받은 사진을 우리 저장소에 옮기고, 같은 순서로 띄울 주소를 돌려줌.
 * 시간 안에 못 옮긴 사진은 받은 주소 그대로 — 이 함수는 실패해도 예외를 던지지 않음.
 */
export async function keepPhotos(urls: string[], timeoutMs: number): Promise<string[]> {
  if (!urls.length || !canKeepPhotos() || timeoutMs < 300) return urls;
  // AbortSignal.timeout은 TimeoutError로 끊겨 Blob 라이브러리가 중단이 아닌 오류로 보고 몇 분씩 다시 시도함 → 직접 abort()
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { signal } = controller;
    // 사진 줄이기처럼 중단 신호를 듣지 않는 일이 있어도 정한 시간에는 꼭 돌아옴 (카카오 5초·콜백 1분)
    const late = new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(new Error("Timeout")), { once: true });
    });
    const sharp = await Promise.race([loadSharp(), late]);
    const results = await Promise.allSettled(urls.map(url => Promise.race([keepOne(url, sharp, signal), late])));
    const failed = results.flatMap(result => (result.status === "rejected" ? [result.reason] : []));
    if (failed.length) {
      const reason = failed[0] instanceof Error ? failed[0].name === "Error" ? failed[0].message : failed[0].name : "UnknownError";
      console.error("KAKAO_CHATBOT_PHOTO_KEEP_ERROR", { failed: failed.length, total: urls.length, reason });
    }
    return results.map((result, i) => (result.status === "fulfilled" ? result.value : urls[i]));
  } catch (error) {
    const reason = error instanceof Error ? error.name === "Error" ? error.message : error.name : "UnknownError";
    console.error("KAKAO_CHATBOT_PHOTO_KEEP_ERROR", { failed: urls.length, total: urls.length, reason });
    return urls;
  } finally {
    // 끝났으면 남은 다운로드·업로드를 멈춤 (시간이 지나 원래 주소로 답한 뒤 뒤에서 계속 올리지 않게)
    clearTimeout(timer);
    controller.abort();
  }
}
