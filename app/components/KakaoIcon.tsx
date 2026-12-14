/* 카톡 상담 버튼용 말풍선 아이콘 (글자색을 따라감) */
export default function KakaoIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
      <path fill="currentColor" d="M12 3C6.48 3 2 6.58 2 11c0 2.86 1.88 5.37 4.7 6.78-.2.74-.74 2.68-.85 3.1-.13.52.19.51.4.37.17-.11 2.66-1.8 3.74-2.53.66.09 1.33.14 2.01.14 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
    </svg>
  );
}
