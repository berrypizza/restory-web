import { IBM_Plex_Mono, Nanum_Myeongjo, Nanum_Pen_Script } from "next/font/google";

// 편지 끝 손글씨 서명
export const pen = Nanum_Pen_Script({
  variable: "--font-pen",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  preload: false,
});

// 편지 본문 명조체 (기살 칼럼과 같은 글꼴, 한글 글리프는 unicode-range로 나눠 받아서 미리 불러오지 않는다)
export const serif = Nanum_Myeongjo({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: ["400", "700", "800"],
  display: "swap",
  preload: false,
});

// 기살과 같은 로고 글꼴. 네브바·푸터에서 같이 쓴다.
export const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});
