import styles from "./GolillaLogo.module.css";

// >_golillaupper▌ 고릴라상부장
export default function GolillaLogo() {
  return (
    <span className={styles.mark}>
      <span className={styles.logo}>
        <span className={styles.prompt}>&gt;_</span>
        golillaupper
        <span className={styles.cursor} aria-hidden="true" />
      </span>
      <span className={styles.name} aria-hidden="true">
        고릴라상부장
      </span>
    </span>
  );
}
