import { Barlow_Condensed, Noto_Sans_JP } from 'next/font/google'
import './league.css'

// 大会ライブ用の文字（数字は細身で読みやすい Barlow Condensed）
const barlow = Barlow_Condensed({ weight: ['500', '600', '700'], subsets: ['latin'], variable: '--font-barlow', display: 'swap' })
const noto = Noto_Sans_JP({ weight: ['400', '500', '700'], subsets: ['latin'], variable: '--font-noto', display: 'swap', preload: false })

export default function LeagueLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${barlow.variable} ${noto.variable}`}>{children}</div>
}
