import PuckBackground from '@/components/layout/PuckBackground'
import { shufflersMetadata } from '@/lib/site'

export const metadata = shufflersMetadata

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PuckBackground />
      {children}
    </>
  )
}
