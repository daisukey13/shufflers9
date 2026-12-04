import type { Metadata } from 'next'
import { Geist } from 'next/font/google'
import './globals.css'

const geist = Geist({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: '豊浦マイナースポーツリーグ',
  description: '豊浦町のテーブルシャッフルボード・コーンホール・モルックのランキングと大会情報',
  icons: {
    icon: [
      { url: '/shuffleboard-puck-blue.png', type: 'image/png' },
    ],
    apple: '/shuffleboard-puck-blue.png',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ja">
      <body className={geist.className} style={{ overflowX: 'hidden' }}>
        {children}
      </body>
    </html>
  )
}
