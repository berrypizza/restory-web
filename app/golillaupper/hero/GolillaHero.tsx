import HeroWall from "./HeroWall";
import styles from "./hero.module.css";

export default function GolillaHero() {
  return (
    <section className={styles.hero} aria-labelledby="golilla-hero-title">
      <HeroWall />
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.content}>
        <h1 id="golilla-hero-title" className={styles.title}>
          <span className={styles.line}>
            <span>상부장 처짐만</span>
          </span>{" "}
          <span className={styles.line}>
            <span>수리합니다.</span>
          </span>
        </h1>
      </div>
    </section>
  );
}
