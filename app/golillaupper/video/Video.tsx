import styles from "./video.module.css";

// 편지 밑: 리스토리 스튜디오 유튜브 영상 (편지 속 할머니 현장)
const VIDEO_ID = "tDAtB2ClG08";
const TITLE = "스파이더 센스로 싱크대 상부장 추락 피하신 할머니";

export default function Video() {
  return (
    <section className={styles.video} aria-labelledby="golilla-video-title">
      <div className={styles.in}>
        <p className={styles.label}>{"// 영상"}</p>
        <div className={styles.frame}>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?rel=0&playsinline=1`}
            title={TITLE}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <h2 id="golilla-video-title" className={styles.title}>
          {TITLE}
        </h2>
        <p className={styles.channel}>
          <span className={styles.prompt}>&gt;_</span> 리스토리 스튜디오
        </p>
      </div>
    </section>
  );
}
