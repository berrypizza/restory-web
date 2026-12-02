import { services } from "@/lib/consultation-services";
import { isItem, type Item } from "./conversation";

/*
 * 사진을 받으면 어떤 가구인지, 겉으로 보이는 상태가 어떤지 한 줄로 알려줌.
 * 카카오 콜백(최대 1분) 안에서만 돌림 — 원인·금액·수리 가능 여부는 말하지 않고 담당자에게 넘김.
 */

export type PhotoRead = { item: Item | null; observation: string };

const VISION_TIMEOUT_MS = 20_000;
const MAX_IMAGES = 3;

const itemGuide = Object.entries(services).map(([key, s]) => `${key}: ${s.label}`).join(", ");

const INSTRUCTIONS = `너는 가구 수리 회사의 상담 보조다. 고객이 보낸 가구 사진을 보고 두 가지를 JSON으로 답한다.
item: 다음 중 하나 — ${itemGuide}, other: 그 밖의 가구, unknown: 가구가 아니거나 알아보기 어려움.
observation: 사진에서 눈에 보이는 것만 해요체 한 문장(50자 이내)으로 쓴다. 예) "싱크대 위 수납장 문이 아래로 처져 보여요."
원인, 수리 가능 여부, 비용, 일정은 말하지 않는다. 손상이 잘 안 보이면 "어느 부분이 불편한지는 사진만으로 확인이 어려워요."라고 쓴다.
item이 unknown이면 observation은 빈 문자열로 둔다.`;

export async function readPhotos(urls: string[], apiKey: string): Promise<PhotoRead | null> {
  const images = urls.slice(0, MAX_IMAGES);
  if (!images.length) return null;
  const { default: OpenAI } = await import("openai");
  const openai = new OpenAI({ apiKey, maxRetries: 0, timeout: VISION_TIMEOUT_MS });
  const response = await openai.responses.create({
    model: "gpt-4.1-mini",
    instructions: INSTRUCTIONS,
    input: [{
      role: "user",
      content: [
        { type: "input_text", text: "고객이 보낸 사진이에요." },
        ...images.map(url => ({ type: "input_image" as const, image_url: url, detail: "low" as const })),
      ],
    }],
    text: {
      format: {
        type: "json_schema",
        name: "photo_read",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["item", "observation"],
          properties: {
            item: { type: "string", enum: [...Object.keys(services), "other", "unknown"] },
            observation: { type: "string" },
          },
        },
      },
    },
    max_output_tokens: 160,
  }, { signal: AbortSignal.timeout(VISION_TIMEOUT_MS) });

  if (response.status !== "completed") return null;
  const parsed = JSON.parse(response.output_text) as { item?: unknown; observation?: unknown };
  const item = isItem(parsed.item) ? parsed.item : null;
  const observation = typeof parsed.observation === "string" ? parsed.observation.trim() : "";
  // 말이 길거나 금액·확답이 섞이면 버림 — 담당자가 확인할 내용
  const safe = observation.length <= 70 && !/\d+\s*(?:만\s*)?원|가능해요|가능합니다|교체해야|고칠 수 있/.test(observation);
  return { item, observation: item && safe ? observation : "" };
}
