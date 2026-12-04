import { RulesShell, Sec, Steps, Bullets, PointTable, Figure, TourneyBox, NextLinks } from '@/components/league/rules/RulesShell'
import { MolkkyPinsDiagram, MolkkyScoringDiagram } from '@/components/league/rules/Diagrams'

export const metadata = {
  title: 'モルックのルール | 豊浦マイナースポーツリーグ',
  description: 'モルックの遊び方・点の数え方と、3種競技大会での決まり',
}

export default function MolkkyRulesPage() {
  return (
    <RulesShell current="ml" title="モルック"
      lead="木の棒「モルック」を投げて、1〜12の数字が書かれた12本のピン「スキットル」を倒す競技です。点数を足していき、決められた点数にちょうど届いたチームの勝ちです。フィンランド生まれのスポーツです。">

      <Sec title="道具と並べ方">
        <Bullets items={[
          'モルック：投げる木の棒。',
          'スキットル：1〜12の数字が書かれた木のピン、12本。',
          'モルッカーリ：投げる位置の印。ここから投げます。',
        ]} />
        <Figure caption="モルッカーリから3.5m先に（大会によって距離が変わることがあります）、図のようにスキットルをくっつけて並べます。手前から「1・2」「3・10・4」「5・11・12・6」「7・9・8」の順です。">
          <MolkkyPinsDiagram />
        </Figure>
      </Sec>

      <Sec title="進め方">
        <Steps items={[
          '両チームが1投ずつ交互に投げます。チームの中では、全員が順番に投げます。',
          '下手投げで投げます。モルッカーリを踏んだり越えたりして投げると反則で、その投げは無効（0点）になり、ミスに数えます。',
          '点を数えたら、倒れたスキットルを倒れた場所で立て直し、数字を投げる側に向けます。ゲームが進むにつれてスキットルが散らばり、だんだん倒しにくくなります。',
        ]} />
      </Sec>

      <Sec title="点の数え方">
        <Figure caption="スキットルが床に完全に倒れたときだけ数えます。ほかのスキットルやモルックに寄りかかっているものは、倒れていないことになります。">
          <MolkkyScoringDiagram />
        </Figure>
        <PointTable rows={[
          ['1本だけ倒れた', '書かれた数字'],
          ['2本以上倒れた', '倒れた本数'],
          ['1本も倒れなかった（ミス）', '0点'],
        ]} />
        <p className="text-sm text-gray-400">ふつうのモルック（公式ルール）は、50点ちょうどで勝ち、50点を超えると25点に戻り、3回続けてミスすると失格です。この大会では次のように変えています。</p>
      </Sec>

      <Sec title="この大会での決まり" note="この大会では、次の決まりが上の説明より優先です。">
        <TourneyBox>
          <ul className="space-y-2">
            <li><b>30点ちょうど</b>に先に届いたチームの勝ち。</li>
            <li>30点を超えたら、<b>15点</b>に戻ります。</li>
            <li>3回続けてミスしたら、<b>0点</b>に戻ります。失格にはなりません。</li>
            <li>2人・3人・4人のどのチームも、全員が順番に投げます。</li>
            <li>時間切れ：笛のあと、両チームの投げた回数をそろえてから、得点の多いチームの勝ち。</li>
            <li>同点：予選は引き分け。決勝トーナメントは1巡追加して決着をつけます。</li>
          </ul>
        </TourneyBox>
      </Sec>

      <NextLinks current="ml" />
    </RulesShell>
  )
}
