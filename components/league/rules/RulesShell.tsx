import Link from 'next/link'

// ルール説明ページ（/league/rules 以下）の共通の枠
export const RULE_PAGES = [
  { key: 'common', href: '/league/rules', label: '大会の決まり' },
  { key: 'sb', href: '/league/rules/shuffleboard', label: 'シャッフルボード' },
  { key: 'ch', href: '/league/rules/cornhole', label: 'コーンホール' },
  { key: 'ml', href: '/league/rules/molkky', label: 'モルック' },
] as const

export type RuleKey = (typeof RULE_PAGES)[number]['key']

const ACCENT: Record<RuleKey, string> = {
  common: 'text-amber-300',
  sb: 'text-[#6aa8ee]',
  ch: 'text-[#f0a35a]',
  ml: 'text-[#4fc897]',
}

export function RulesShell({ current, title, lead, children }: {
  current: RuleKey
  title: string
  lead: string
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-[#0b1520] text-amber-50">
      <main className="max-w-3xl mx-auto px-5 pt-10 pb-16">
        <Link href="/league" className="text-sm text-gray-400 hover:text-amber-300">← 大会一覧</Link>
        <p className="mt-4 text-xs tracking-widest text-gray-500">豊浦マイナースポーツリーグ　ルール説明</p>
        <nav className="mt-3 flex flex-wrap gap-2" aria-label="ルール説明のページ">
          {RULE_PAGES.map(p => (
            <Link key={p.key} href={p.href}
              aria-current={p.key === current ? 'page' : undefined}
              className={`rounded-full px-3.5 py-1.5 text-sm border transition ${p.key === current
                ? 'bg-amber-400 text-[#2b2000] border-amber-400 font-bold'
                : 'border-gray-600 text-gray-300 hover:border-amber-400 hover:text-amber-200'}`}>
              {p.label}
            </Link>
          ))}
        </nav>
        <h1 className={`mt-7 text-2xl sm:text-3xl font-bold ${ACCENT[current]}`}>{title}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-gray-300">{lead}</p>
        <div className="mt-2">{children}</div>
      </main>
    </div>
  )
}

export function Sec({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg sm:text-xl font-bold text-amber-100 border-b border-gray-700 pb-2">{title}</h2>
      {note && <p className="mt-2 text-xs text-gray-500">{note}</p>}
      <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-gray-200">{children}</div>
    </section>
  )
}

export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex-none w-6 h-6 rounded-full bg-amber-400/15 text-amber-300 text-sm font-bold flex items-center justify-center mt-0.5">{i + 1}</span>
          <span>{it}</span>
        </li>
      ))}
    </ol>
  )
}

export function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex-none w-1.5 h-1.5 rounded-full bg-amber-400 mt-[0.6em]" aria-hidden="true" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  )
}

// 点数の表（左：場面、右：点数）
export function PointTable({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <table className="w-full border-collapse text-[15px]">
      <tbody>
        {rows.map(([a, b], i) => (
          <tr key={i} className="border-b border-gray-700/70">
            <td className="py-2.5 pr-3">{a}</td>
            <td className="py-2.5 text-right whitespace-nowrap font-bold text-amber-200 text-lg">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Figure({ children, caption }: { children: React.ReactNode; caption: React.ReactNode }) {
  return (
    <figure className="rounded-2xl bg-[#0f1d2e] border border-gray-700/60 p-4">
      {children}
      <figcaption className="mt-3 text-sm leading-relaxed text-gray-400">{caption}</figcaption>
    </figure>
  )
}

// この大会だけの決まり（公式ルールと違うところ）を目立たせる
export function TourneyBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-[15px] leading-relaxed text-amber-50">
      {children}
    </div>
  )
}

export function NextLinks({ current }: { current: RuleKey }) {
  return (
    <div className="mt-12 grid gap-3 sm:grid-cols-3">
      {RULE_PAGES.filter(p => p.key !== current).map(p => (
        <Link key={p.key} href={p.href}
          className="rounded-xl border border-gray-700 px-4 py-3 text-sm text-gray-300 hover:border-amber-400 hover:text-amber-200">
          {p.key === 'common' ? '大会の決まり' : `${p.label}のルール`} →
        </Link>
      ))}
    </div>
  )
}
