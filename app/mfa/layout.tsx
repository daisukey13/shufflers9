export const metadata = {
  title: '2段階認証 | 豊浦マイナースポーツリーグ',
  robots: { index: false, follow: false },
}

// QR コードの読み取りの邪魔にならないよう、透かし背景は付けない
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
