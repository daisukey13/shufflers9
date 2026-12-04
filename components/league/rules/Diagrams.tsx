// ルール説明の図（SVG）。点の数え方がひと目でわかるよう、形は簡単にしている

const RED = '#d9534f'
const BLUE = '#3b7ddd'
const INK = '#eef3f8'
const MUTED = '#8fa3b8'
const FONT = 'system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif'

function Weight({ x, y, color, label, faded }: { x: number; y: number; color: string; label?: string; faded?: boolean }) {
  return (
    <g opacity={faded ? 0.45 : 1}>
      <circle cx={x} cy={y} r={15} fill={color} stroke="#fff" strokeWidth={2} />
      {label && <text x={x} y={y + 5} textAnchor="middle" fontSize={15} fontWeight={700} fill="#fff" fontFamily={FONT}>{label}</text>}
    </g>
  )
}

// テーブルシャッフルボード：得点する側の端と、ウエイトの数え方の例
export function ShuffleboardDiagram() {
  const top = 60, bot = 200, foul = 150, two = 470, three = 535, end = 600
  return (
    <svg viewBox="0 0 640 290" className="w-full h-auto" role="img" aria-label="テーブルシャッフルボードの得点ゾーンと数え方の例">
      {/* テーブル */}
      <rect x={10} y={top - 10} width={end - 10} height={bot - top + 20} rx={6} fill="#3a2a17" />
      <rect x={10} y={top} width={end - 10} height={bot - top} fill="#d9bb8a" />
      {/* 線 */}
      {[foul, two, three].map(x => <line key={x} x1={x} y1={top} x2={x} y2={bot} stroke="#5a3e1b" strokeWidth={3} />)}
      <line x1={end} y1={top - 10} x2={end} y2={bot + 10} stroke="#5a3e1b" strokeWidth={2} />
      {/* ゾーンの数字 */}
      <text x={(foul + two) / 2} y={top + 34} textAnchor="middle" fontSize={32} fontWeight={700} fill="#8a6a3c" fontFamily={FONT}>1</text>
      <text x={(two + three) / 2} y={top + 34} textAnchor="middle" fontSize={32} fontWeight={700} fill="#8a6a3c" fontFamily={FONT}>2</text>
      <text x={(three + end) / 2} y={top + 34} textAnchor="middle" fontSize={32} fontWeight={700} fill="#8a6a3c" fontFamily={FONT}>3</text>
      {/* ウエイト */}
      <Weight x={92} y={160} color={BLUE} faded />
      <text x={92} y={167} textAnchor="middle" fontSize={22} fontWeight={700} fill="#fff" fontFamily={FONT}>×</text>
      <Weight x={380} y={170} color={RED} label="×" />
      <Weight x={500} y={115} color={BLUE} />
      <Weight x={565} y={160} color={RED} label="3" />
      <Weight x={603} y={98} color={RED} label="4" />
      {/* 説明 */}
      <g fontFamily={FONT} fontSize={20} fill={MUTED}>
        <text x={foul} y={bot + 40} textAnchor="middle">ファウルライン</text>
        <text x={two} y={bot + 40} textAnchor="middle">2の線</text>
        <text x={three + 8} y={bot + 68} textAnchor="middle">3の線</text>
        <text x={end + 4} y={top - 22} textAnchor="end">台の端（はみ出す＝4点）</text>
        <text x={14} y={top - 22}>投げる方向 →</text>
      </g>
    </svg>
  )
}

// コーンホール：2つの台の置き方と投げる位置
export function CornholeCourtDiagram() {
  const y0 = 80, h = 60
  return (
    <svg viewBox="0 0 640 236" className="w-full h-auto" role="img" aria-label="コーンホールの台の置き方">
      <defs>
        <marker id="chA" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={INK} />
        </marker>
      </defs>
      {/* 投げる位置（台の横） */}
      {[[20, 14], [20, 146], [500, 14], [500, 146]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width={120} height={60} rx={4} fill="none" stroke={MUTED} strokeDasharray="6 5" />
      ))}
      <g fontFamily={FONT} fontSize={19} fill={MUTED}>
        <text x={80} y={51} textAnchor="middle">投げる位置</text>
        <text x={560} y={51} textAnchor="middle">投げる位置</text>
      </g>
      {/* 台 */}
      <rect x={20} y={y0} width={120} height={h} rx={3} fill="#e07b1a" />
      <circle cx={43} cy={y0 + h / 2} r={10} fill="#0b1520" />
      <rect x={500} y={y0} width={120} height={h} rx={3} fill="#e07b1a" />
      <circle cx={597} cy={y0 + h / 2} r={10} fill="#0b1520" />
      {/* 距離 */}
      <line x1={148} y1={110} x2={492} y2={110} stroke={INK} strokeWidth={2.5} markerStart="url(#chA)" markerEnd="url(#chA)" />
      <text x={320} y={98} textAnchor="middle" fontSize={24} fontWeight={700} fill={INK} fontFamily={FONT}>27フィート（約8.2m）</text>
      <text x={320} y={136} textAnchor="middle" fontSize={18} fill={MUTED} fontFamily={FONT}>台の前の端どうし（公式）</text>
      <text x={20} y={228} fontSize={18} fill={MUTED} fontFamily={FONT}>台の前の端＝ファウルライン</text>
    </svg>
  )
}

function Bag({ x, y, r = 0, color, label }: { x: number; y: number; r?: number; color: string; label?: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <rect x={-16} y={-16} width={32} height={32} rx={6} fill={color} stroke="#fff" strokeWidth={2} />
      {label && <text x={0} y={6} textAnchor="middle" fontSize={16} fontWeight={700} fill="#fff" fontFamily={FONT} transform={`rotate(${-r})`}>{label}</text>}
    </g>
  )
}

// コーンホール：台の上のバッグの数え方
export function CornholeScoringDiagram() {
  const bx = 150, by = 20, bw = 130, bh = 250
  const hy = by + bh * (9 / 48)
  return (
    <svg viewBox="0 0 560 300" className="w-full h-auto max-w-[560px] mx-auto block" role="img" aria-label="コーンホールの点の数え方">
      <rect x={bx} y={by} width={bw} height={bh} rx={4} fill="#e07b1a" />
      <circle cx={bx + bw / 2} cy={hy} r={bh * (3 / 48)} fill="#0b1520" />
      <text x={bx + bw / 2} y={by + bh - 12} textAnchor="middle" fontSize={15} fill="#5a2f00" fontFamily={FONT}>台の前</text>
      {/* 穴に入った */}
      <Bag x={bx + bw / 2} y={hy} color={BLUE} label="3" r={12} />
      {/* 台の上 */}
      <Bag x={bx + 40} y={by + 140} color={BLUE} label="1" r={-18} />
      <Bag x={bx + 95} y={by + 178} color={RED} label="1" r={25} />
      {/* 台から床へはみ出して床に触れている */}
      <Bag x={bx + bw + 4} y={by + 100} color={RED} label="0" r={8} />
      {/* 床 */}
      <Bag x={bx - 80} y={by + 205} color={RED} label="0" r={-10} />
      {/* 説明 */}
      <g fontFamily={FONT} fontSize={19} fill={INK}>
        <text x={bx + bw + 30} y={hy + 6}>← 穴に入った：3点</text>
        <text x={bx + bw + 30} y={by + 98}>← はみ出して床に</text>
        <text x={bx + bw + 52} y={by + 122}>触れている：0点</text>
        <text x={bx + bw + 30} y={by + 172}>← 台の上：1点</text>
        <text x={8} y={by + 252}>床に落ちた：0点</text>
      </g>
    </svg>
  )
}

function Pin({ x, y, n, color = '#f3e4c6', ink = '#4a3416' }: { x: number; y: number; n: number; color?: string; ink?: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={21} fill={color} stroke="#8a6a3c" strokeWidth={2} />
      <text x={x} y={y + 7} textAnchor="middle" fontSize={19} fontWeight={700} fill={ink} fontFamily={FONT}>{n}</text>
    </g>
  )
}

// モルック：スキットルの最初の並べ方（投げる側から見た図。下が手前）
export function MolkkyPinsDiagram() {
  const rows: [number, number[]][] = [[50, [7, 9, 8]], [92, [5, 11, 12, 6]], [134, [3, 10, 4]], [176, [1, 2]]]
  return (
    <svg viewBox="0 0 360 330" className="w-full h-auto max-w-[360px] mx-auto block" role="img" aria-label="モルックのスキットルの並べ方">
      {rows.map(([y, ns]) => ns.map((n, i) => <Pin key={n} x={180 + (i - (ns.length - 1) / 2) * 44} y={y} n={n} />))}
      <text x={180} y={20} textAnchor="middle" fontSize={15} fill={MUTED} fontFamily={FONT}>奥</text>
      <line x1={180} y1={208} x2={180} y2={280} stroke={INK} strokeWidth={2} strokeDasharray="4 4" />
      <text x={192} y={252} fontSize={20} fontWeight={700} fill={INK} fontFamily={FONT}>3.5m</text>
      <path d="M128 318 L148 290 L212 290 L232 318" fill="none" stroke="#1f9d6b" strokeWidth={6} strokeLinejoin="round" />
      <text x={240} y={312} fontSize={15} fill={MUTED} fontFamily={FONT}>モルッカーリ</text>
      <text x={240} y={294} fontSize={15} fill={MUTED} fontFamily={FONT}>ここから投げる</text>
    </svg>
  )
}

function LyingPin({ x, y, r, n }: { x: number; y: number; r: number; n: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <rect x={-34} y={-13} width={68} height={26} rx={6} fill="#f3e4c6" stroke="#8a6a3c" strokeWidth={2} />
      <text x={0} y={6} textAnchor="middle" fontSize={16} fontWeight={700} fill="#4a3416" fontFamily={FONT}>{n}</text>
    </g>
  )
}

// モルック：点の数え方の例（スマホでは縦に3つ並ぶ）
function Panel({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 220 200" className="w-full h-auto max-w-[260px] mx-auto block rounded-xl bg-[#13263a]" role="img" aria-label={title}>
      {children}
      <text x={110} y={160} textAnchor="middle" fontSize={20} fontWeight={700} fill={INK} fontFamily={FONT}>{title}</text>
      <text x={110} y={186} textAnchor="middle" fontSize={15} fill={MUTED} fontFamily={FONT}>{sub}</text>
    </svg>
  )
}

export function MolkkyScoringDiagram() {
  return (
    <div className="grid gap-3 grid-cols-1 min-[480px]:grid-cols-3">
      <Panel title="1本だけ → 8点" sub="書かれた数字が点数">
        <Pin x={72} y={46} n={5} /><Pin x={148} y={46} n={11} />
        <LyingPin x={110} y={108} r={-12} n={8} />
      </Panel>
      <Panel title="3本 → 3点" sub="倒れた本数が点数">
        <LyingPin x={70} y={46} r={18} n={12} />
        <LyingPin x={152} y={66} r={-25} n={4} />
        <LyingPin x={92} y={112} r={5} n={9} />
      </Panel>
      <Panel title="寄りかかり → 数えない" sub="床に完全に倒れたものだけ">
        <Pin x={136} y={84} n={6} />
        <g transform="translate(88 81) rotate(-38)">
          <rect x={-34} y={-13} width={68} height={26} rx={6} fill="#f3e4c6" stroke="#8a6a3c" strokeWidth={2} />
          <text x={0} y={6} textAnchor="middle" fontSize={16} fontWeight={700} fill="#4a3416" fontFamily={FONT}>10</text>
        </g>
      </Panel>
    </div>
  )
}
