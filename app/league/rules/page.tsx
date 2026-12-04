import Link from 'next/link'
import { RulesShell, Sec, Steps, Bullets, PointTable, TourneyBox, NextLinks } from '@/components/league/rules/RulesShell'

export const metadata = {
  title: 'ルール説明 | 豊浦マイナースポーツリーグ',
  description: 'テーブルシャッフルボード・コーンホール・モルックの3競技を回る大会の決まりと、各競技の遊び方',
}

const SPORTS = [
  { href: '/league/rules/shuffleboard', name: 'テーブルシャッフルボード', short: 'SB', target: '15点', color: 'border-[#2f7fd8]/60 from-[#2f7fd8]/20', text: '長いテーブルの上でウエイトをすべらせ、相手より奥に止める' },
  { href: '/league/rules/cornhole', name: 'コーンホール', short: 'CH', target: '15点', color: 'border-[#e07b1a]/60 from-[#e07b1a]/20', text: '向かいの台へバッグを投げ、台の上に乗せたり穴に入れたりする' },
  { href: '/league/rules/molkky', name: 'モルック', short: 'ML', target: '30点ちょうど', color: 'border-[#1f9d6b]/60 from-[#1f9d6b]/20', text: '木の棒を投げて数字の書かれたピンを倒し、点数ちょうどをめざす' },
]

// ルール説明のトップ：3競技を回る大会の決まり
export default function RulesIndexPage() {
  return (
    <RulesShell current="common" title="大会の決まり"
      lead="テーブルシャッフルボード・コーンホール・モルックの3競技をチームで回り、合計の成績で優勝を決めます。各競技の遊び方と点の数え方は、競技ごとのページで説明しています。">

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {SPORTS.map(s => (
          <Link key={s.href} href={s.href} className={`block rounded-2xl border bg-gradient-to-br to-transparent p-4 hover:brightness-125 transition ${s.color}`}>
            <p className="text-xs text-gray-400">{s.short}</p>
            <h2 className="font-bold leading-snug">{s.name}</h2>
            <p className="mt-2 text-sm text-gray-300">{s.text}</p>
            <p className="mt-3 text-sm font-semibold text-amber-300">遊び方を見る →</p>
          </Link>
        ))}
      </div>

      <Sec title="勝ち方">
        <p>どの競技も、目標点に先に届いたチームの勝ちです。</p>
        <PointTable rows={SPORTS.map(s => [s.name, s.target] as [string, string])} />
        <p className="text-sm text-gray-400">モルックは30点を超えると15点に戻ります。くわしくはモルックのページを見てください。</p>
      </Sec>

      <Sec title="チームと投げ方">
        <p>1チーム2〜4人です。どの人数でも、シャッフルボードとコーンホールは1エンドにチームで4投、モルックは自分の番に1投ずつです。投げる順番はチームの中で自由に決めてください。</p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="border-b border-gray-600 text-left text-sm text-gray-400">
                <th className="py-2 pr-3 font-medium w-14">人数</th>
                <th className="py-2 pr-3 font-medium">シャッフルボード・コーンホール</th>
                <th className="py-2 font-medium">モルック</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-gray-700/70 align-top">
                <td className="py-2.5 pr-3 font-bold">4人</td>
                <td className="py-2.5 pr-3">両サイドに2人ずつ立ち、1人2投。サイドは固定</td>
                <td className="py-2.5">4人が順番に投げる</td>
              </tr>
              <tr className="border-b border-gray-700/70 align-top">
                <td className="py-2.5 pr-3 font-bold">3人</td>
                <td className="py-2.5 pr-3">順番に投げる。エンドが終わるごとに反対サイドへ移り、投げる順番も交代していく</td>
                <td className="py-2.5">3人が順番に投げる</td>
              </tr>
              <tr className="border-b border-gray-700/70 align-top">
                <td className="py-2.5 pr-3 font-bold">2人</td>
                <td className="py-2.5 pr-3">各サイドに1人立ち、1人4投。サイドは固定</td>
                <td className="py-2.5">2人が交互に投げる</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Sec>

      <Sec title="試合の進み方">
        <p>1ラウンドは「試合」と、次の競技へ移る「インターバル（移動・練習）」でできています。ふだんは試合13分・インターバル7分です。時刻は大会ごとに決めるので、各大会のページの「当日スケジュール」で確かめてください。</p>
        <Steps items={[
          '試合開始の合図で始めます。',
          '終了の笛が鳴ったら、進行中のエンド（モルックはその巡）を最後までやって終わります。',
          'インターバルの間に次の競技の場所へ移り、そのまま練習できます。',
          '時間内に決着したら、笛が鳴るまで同じ場所で練習試合をしてかまいません。',
        ]} />
      </Sec>

      <Sec title="時間切れ・同点のとき">
        <p>時間内に目標点に届かなかったときは、その時点の得点が多いチームの勝ちです。</p>
        <Bullets items={[
          'シャッフルボード・コーンホール：笛のあと、進行中のエンドを最後までやってから得点を比べます。',
          'モルック：笛のあと、両チームの投げた回数をそろえてから得点を比べます。',
          '同点のとき：予選は引き分けです。決勝トーナメントは1エンド（モルックは1巡）追加して決着をつけます。',
        ]} />
      </Sec>

      <Sec title="順位の決め方">
        <p className="font-bold text-amber-100">予選の順位</p>
        <Steps items={[
          '勝ち点の合計（勝ち3点・引き分け1点・負け0点）',
          '勝ち点が並んだら、「得点率差」の合計',
          'それも並んだら、直接対決の結果',
        ]} />
        <p>得点率差は、点差を目標点で割った数です。例えばシャッフルボードで15対9なら「6÷15＝0.4」、モルックで30対18なら「12÷30＝0.4」。点数の大きいモルックだけが有利にならないようにしています。</p>
        <p className="font-bold text-amber-100 pt-2">決勝トーナメント</p>
        <Bullets items={[
          '6チームのとき：予選1位と2位で決勝、3位と4位で3位決定戦。',
          '7・8チームのとき：準決勝（1位対4位、2位対3位）のあと、決勝と3位決定戦。',
          '最終順位：1〜4位は決勝と3位決定戦の結果で、5位以下は予選の順位で決まります。',
        ]} />
        <TourneyBox>
          決勝トーナメントのどの対戦も、3競技の3試合のうち<b>先に2勝したチームの勝ち</b>です。2勝で決着したら、3試合目は行いません。空いた場所は、敗退チームや見学の方の体験に使えます。
        </TourneyBox>
      </Sec>

      <Sec title="参加者へのお願い">
        <Bullets items={[
          '試合終了の笛が鳴ったら、すぐに次の競技の場所へ移ってください。インターバルの中で移動と練習を済ませます。',
          '試合が終わったら、両チームで記録用紙の得点を確かめてから本部に出してください。',
          '判定に迷ったときは、審判または本部の判断に従ってください。',
        ]} />
      </Sec>

      <NextLinks current="common" />
    </RulesShell>
  )
}
