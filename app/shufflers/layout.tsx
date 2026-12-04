import PuckBackground from '@/components/layout/PuckBackground'
import { shufflersMetadata } from '@/lib/site'

export const metadata = shufflersMetadata

export default function ShufflersLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PuckBackground />
      {children}
    </>
  )
}
