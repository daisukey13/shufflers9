import type { NextConfig } from "next";

// ランキングサイトを /shufflers に移したので、古いアドレスは新しいアドレスへ転送する
// （ブックマーク・LINEで送ったリンク・バナーのリンク先が切れないように）
const movedToShufflers = [
  'about',
  'matches',
  'notices',
  'players',
  'rankings',
  'schedule',
  'teams',
  'tournaments',
  'mypage',
  'admin',
];

const nextConfig: NextConfig = {
  async redirects() {
    return movedToShufflers.flatMap(p => [
      { source: `/${p}`, destination: `/shufflers/${p}`, permanent: false },
      { source: `/${p}/:path*`, destination: `/shufflers/${p}/:path*`, permanent: false },
    ]);
  },
};

export default nextConfig;
