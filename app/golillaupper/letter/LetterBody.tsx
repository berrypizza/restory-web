import styles from "./letter.module.css";

// 편지 본문. 글은 고관호 대표가 쓴 그대로 두고 맞춤법·띄어쓰기만 고쳤다.
export default function LetterBody() {
  return (
    <div className={styles.body}>
      <p className={styles.hello}>안녕하세요</p>

      <p>저는 돈을 벌고 싶었습니다.</p>
      <p>
        그래서 원래 다니던 한샘 인테리어를 뛰쳐나와
        <br className={styles.wide} /> 집수리에 뛰어들었습니다.
      </p>
      <p>돈이 되는 건 다 했습니다.</p>
      <p className={styles.list}>싱크대, 붙박이, 소파, 가죽, 업소용 의자 등</p>
      <p>
        돈은 잘 벌게 되었습니다. 근데 문제는?
        <br />
        <span className={styles.ask}>나는 행복한가?</span>
      </p>
      <p className={styles.ask}>돈만 쫓는 돈무새인가?</p>
      <p className={styles.ask}>나는 왜 이걸 하지?</p>
      <p>그러다가 저는 저 자신을 발견했습니다.</p>

      <p className={styles.gap}>
        <strong className={styles.mark}>
          오히려 진짜 도움이 필요한 분들을 도와드렸을 때 제가 행복했습니다.
        </strong>
      </p>
      <p>아직도 용산에 계신 할머니가 기억납니다.</p>
      <p>
        진짜 상부장이 떨어져서 크게 <span className={styles.keep}>다치실 뻔하셨습니다.</span>
      </p>
      <p>튼튼하게 다시 복원해 드리고 감사하다는 말씀을 계속 하셨습니다.</p>

      <p className={styles.gap}>
        제가 누군가를 도와주는 게 저의 행복이라는 생각을 해 본 적이 없습니다.
      </p>
      <p>그래서 저는 결심했습니다.</p>

      <p className={styles.vow}>
        “돈이 되는 것보다 내가 도와줄 수 있는
        <br className={styles.wide} /> 가치가 제일 큰 것만 하자”
      </p>

      <p className={styles.final}>
        그게 싱크대 <span className={styles.keep}>상부장 처짐 수리였습니다.</span>
      </p>

      <p className={styles.sign}>
        <span className={styles.signFrom}>고릴라상부장</span>
        <span className={styles.signName}>고관호 드림</span>
      </p>
    </div>
  );
}
