import { RulesShell, Sec, Steps, Bullets, PointTable, Figure, TourneyBox, NextLinks } from '@/components/league/rules/RulesShell'
import { CornholeCourtDiagram, CornholeScoringDiagram } from '@/components/league/rules/Diagrams'

export const metadata = {
  title: 'コーンホールのルール | 豊浦マイナースポーツリーグ',
  description: 'コーンホールの遊び方・点の数え方と、3種競技大会での決まり',
}

export default function CornholeRulesPage() {
  return (
    <RulesShell current="ch" title="コーンホール"
      lead="向かい合わせに置いた2つの台に、布のバッグ（お手玉のような袋）を投げる競技です。台の上に乗せたり、穴に入れたりして点を取ります。アメリカで人気のあるスポーツです。">

      <Sec title="道具と台の置き方">
        <Bullets items={[
          '台が2つ。大きさは約60cm×120cmで、奥のほうに直径約15cmの穴があいています。',
          'バッグは2色、各チーム4個ずつ。',
        ]} />
        <Figure caption="公式のルールでは、2つの台の前の端どうしを27フィート（約8.2m）離して置き（大会によって距離が変わることがあります）、台の横の「投げる位置」から投げます。">
          <CornholeCourtDiagram />
        </Figure>
      </Sec>

      <Sec title="進め方">
        <Steps items={[
          '片方の台の横に立ち、向かいの台をねらって投げます。両チームが1投ずつ交互に、4投ずつ（合計8投）投げたら、1エンドの終わりです。',
          '下手投げで投げます。台の前の端（ファウルライン）より前に足を出して投げると反則で、その投げは無効（0点）になり、バッグは取り除きます。',
          '8投そろったら、向かいの台で点を数えます。次のエンドは、反対側の台の横から投げます。',
          '点を取ったチームが、次のエンドで先に投げます。どちらも点が入らなかったときは、前のエンドで先に投げたチームが、また先に投げます。',
        ]} />
      </Sec>

      <Sec title="点の数え方">
        <Figure caption="穴に入ったバッグは3点、台の上に残ったバッグは1点。床に落ちたり、台からはみ出して床に触れたりしているバッグは0点です。">
          <CornholeScoringDiagram />
        </Figure>
        <PointTable rows={[
          ['穴に入った（ほかのバッグに押されて入ったものも）', '3点'],
          ['台の上に残った', '1点'],
          ['床に落ちた・床に触れている', '0点'],
          ['床で弾んでから台に乗った（すぐに取り除く）', '0点'],
        ]} />
        <p className="font-bold text-amber-100">打ち消し方式（差分を加点）</p>
        <p>エンドが終わったら、両チームの点を比べて、多いチームに<b>差の分だけ</b>点が入ります。1エンドで点が入るのは、片方のチームだけです。</p>
        <p className="rounded-xl bg-[#0f1d2e] border border-gray-700/60 px-4 py-3 text-sm text-gray-300">
          例：赤が穴に1つ・台の上に2つで5点、青が台の上に2つで2点なら、赤に<b className="text-amber-200">3点</b>が入ります。
        </p>
      </Sec>

      <Sec title="この大会での決まり" note="この大会では、次の決まりが上の説明より優先です。">
        <TourneyBox>
          <ul className="space-y-2">
            <li><b>15点</b>に先に届いたチームの勝ち。</li>
            <li>1エンドはチームで4投。4人チームは両サイドに2人ずつ立って1人2投、2人チームは各サイドに1人で1人4投（どちらもサイドは固定）。3人チームは順番に投げ、エンドが終わるごとに反対サイドへ移ります。</li>
            <li>時間切れ：笛のあと、進行中のエンドを最後までやって、得点の多いチームの勝ち。</li>
            <li>同点：予選は引き分け。決勝トーナメントは1エンド追加して決着をつけます。</li>
          </ul>
        </TourneyBox>
        <p className="font-bold text-amber-100">台が動いたとき</p>
        <Bullets items={[
          'バッグの勢いで台がずれても、そのエンドは動いたままの台で最後まで投げ、得点もその状態で数えます。エンドの途中で台に触ったり直したりしてはいけません。',
          '得点を両チームで確かめたら、次のエンドの前に床の印に合わせて台を元の位置に戻します。',
          '人がぶつかって台を動かしたときは、審判または本部の判断に従ってください。',
        ]} />
      </Sec>

      <NextLinks current="ch" />
    </RulesShell>
  )
}
