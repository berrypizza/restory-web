/**
 * AI 답 거르기 — 정해 둔 사실 밖의 일을 AI가 단정하지 못하게 함.
 * 문장마다 "담당자가 알려드려요·상담해 드려요"처럼 약속만 하거나, 되묻거나, 안전 안내일 때만 그대로 씀.
 * ("방수 자재도 있어요", "작업 중 화장실은 삼가 주세요"처럼 지어낸 사실·규칙은 정해진 답으로 바뀜)
 */
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
/** 담당자가 확인해서 알려준다는 약속으로 끝나는 문장 */
const DEFERS = /(?:알려|안내해|안내|확인해|살펴|봐|도와|상담해|연락)\s?드(?:려요|릴게요|립니다)$|(?:볼게요|확인할게요|안내해요|안내할게요|전해\s?둘게요|적어\s?둘게요)$|상담(?:은|도)?\s?가능해요$/;
/** 사진·번호를 채팅에 남겨 달라는 부탁 */
const ASKS = /(?:사진|번호|채팅|말씀)[^.!?]*(?:주세요|주시면 돼요)$/;
const ACK = /^(?:네|좋아요|감사합니다|고마워요|알겠어요)$/;
/** 사실을 말하지 않는 인사·배려 문장 ("네, 천천히 다녀오세요", "많이 불편하셨겠어요") */
const SOCIAL = /^(?:네|그럼요|괜찮아요)?[,\s]*(?:천천히|편하게|편하실 때)[^.!?\d]{0,16}(?:하세요|오세요|다녀오세요|보세요|말씀해 주세요|말 걸어 주세요)$|^(?:많이 )?(?:불편하셨겠어요|걱정되셨겠어요|놀라셨겠어요|속상하셨겠어요|번거로우셨겠어요)$/;
/** 상부장이 떨어질 위험 안내 (SYSTEM_PROMPT가 시키는 안전 문장) */
const SAFETY = /사용을\s?멈추|장\s?아래|아래를\s?피/;
/** 약속 문장 안에 끼어든 단정 — "여러 색이 있어서 담당자가…", "바로 쓰셔도 되니…", "대체로 합리적인 가격으로…", "실측 후 알려드릴게요"(사진으로 먼저 알려 줌) */
const CLAIM = /대체로|합리적|저렴|싸게|최저|업계|실측\s?(?:후|하고|해서|뒤)|있으니|있고 |없어서|없으니|가능한 |가능하니|가능하고|괜찮|필요\s?없|않아도|해도 되|해도 돼|바로 (?:사용|쓸|쓰)|보통 |대부분|여러 |항상|무료|선택할 수|고를 수|중에서|드릴까요|해드릴까|제공|어려|어렵|불가|안 ?돼|못 ?해/;

/** 고객이 말하지 않은 증상·부품 — AI가 끌어오면 엇나간 답 ("문이 안 닫혀요"에 "곰팡이 냄새나 손잡이 문제도 함께 확인할게요") */
const PROBLEM_WORDS = /곰팡|냄새|손잡이|경첩|누수|얼룩|타일|조명|수전|배수|벌레|가스|레일/g;
export function staysOnTopic(text: string, said: string) {
  const heard = said.replace(/\s+/g, "");
  return [...text.matchAll(PROBLEM_WORDS)].every(([word]) => heard.includes(word));
}

export function onlyDefers(text: string) {
  if (/모름|모르겠|모릅니다/.test(text)) return false;
  const sentences = text.replace(EMOJI, "")
    .split(/(?<=[.!?？])\s+|\n+/)
    .map(line => line.trim().replace(/^네,\s*/, "").replace(/[.!~]+$/, "").trim())
    .filter(Boolean);
  return sentences.length > 0 && sentences.every(line => SAFETY.test(line)
    || (!CLAIM.test(line) && (ACK.test(line) || SOCIAL.test(line) || DEFERS.test(line) || ASKS.test(line) || /[?？]$/.test(line))));
}
