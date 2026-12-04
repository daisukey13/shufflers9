'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { safeNext } from '@/lib/auth/mfa'

// 管理者の2段階認証（認証アプリ）。
// ・まだ登録していない管理者 → QR コードを読み取って登録
// ・登録済みでパスワードだけのログイン → 認証アプリの6桁の数字を入力
// ・2段階認証が済んでいる → 登録した端末の確認・追加・解除

type Factor = { id: string; friendly_name?: string | null; created_at: string }
type Enrolling = { factorId: string; qr: string; secret: string }
type View = 'loading' | 'notadmin' | 'enroll' | 'verify' | 'manage'

// ブラウザ用の Supabase クライアント（@supabase/ssr がブラウザでは1つだけ作って使い回す）
const sb = () => createClient()

const ISSUER = '豊浦マイナースポーツリーグ'
const DEFAULT_NEXT = '/shufflers/admin'

const box = 'bg-purple-900/20 border border-purple-800/30 rounded-2xl p-6 space-y-5'
const input = 'w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500'
const primary = 'w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-2.5 rounded-lg text-sm font-medium transition'
const sub = 'text-sm text-gray-400 hover:text-white transition'

function fmtDate(s: string) {
  const d = new Date(s)
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

// Supabase が返す QR コード（SVG をそのまま埋めた data URL）を、記号を含んでも表示できる形にする
function qrSrc(qr: string) {
  const m = qr.match(/^data:image\/svg\+xml;utf-8,([\s\S]*)$/)
  return m ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m[1])}` : qr
}

// 端末の名前に付ける日時（同じ名前でも区別できるように）
function stamp() {
  const d = new Date()
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

function codeError(message?: string) {
  if (message && /expired|invalid|code/i.test(message)) return '数字が違うか、時間切れです。アプリに出ている今の数字を入れてください'
  return '確認できませんでした。もう一度お試しください'
}

export default function MfaPage() {
  const router = useRouter()

  const [view, setView] = useState<View>('loading')
  const [next, setNext] = useState<string | null>(null)
  const [factors, setFactors] = useState<Factor[]>([])
  const [selected, setSelected] = useState<string>('')
  const [enrolling, setEnrolling] = useState<Enrolling | null>(null)
  const [adding, setAdding] = useState(false)
  const [deviceName, setDeviceName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [armRemove, setArmRemove] = useState<string | null>(null)

  const goNext = useCallback((target: string | null) => {
    router.replace(target || DEFAULT_NEXT)
    router.refresh()
  }, [router])

  const loadFactors = useCallback(async () => {
    const { data, error } = await sb().auth.mfa.listFactors()
    if (error || !data) throw error ?? new Error('listFactors')
    const verified = (data.totp ?? []).filter(f => f.status === 'verified') as Factor[]
    const unverified = (data.all ?? []).filter(f => f.status !== 'verified' && f.factor_type === 'totp')
    return { verified, unverified }
  }, [])

  // 登録を始める（QR コードを作る）。読み取り途中でやめた古い登録は先に消す。
  const startEnroll = useCallback(async (name: string) => {
    setError('')
    setBusy(true)
    try {
      const { unverified } = await loadFactors()
      for (const f of unverified) await sb().auth.mfa.unenroll({ factorId: f.id })
      const label = (name.trim() || '認証アプリ').slice(0, 30)
      const { data, error } = await sb().auth.mfa.enroll({
        factorType: 'totp',
        issuer: ISSUER,
        friendlyName: `${label}（${stamp()} 登録）`,
      })
      if (error || !data) throw error ?? new Error('enroll')
      setEnrolling({ factorId: data.id, qr: qrSrc(data.totp.qr_code), secret: data.totp.secret })
      setCode('')
    } catch {
      setError('QR コードを作れませんでした。ページを開き直してください')
    } finally {
      setBusy(false)
    }
  }, [loadFactors])

  useEffect(() => {
    const target = safeNext(new URLSearchParams(window.location.search).get('next'))
    setNext(target)
    ;(async () => {
      const { data: { user } } = await sb().auth.getUser()
      if (!user) {
        const back = '/mfa' + (target ? `?next=${encodeURIComponent(target)}` : '')
        router.replace(`/login?next=${encodeURIComponent(back)}`)
        return
      }
      const { data: player } = await sb().from('players').select('is_admin').eq('user_id', user.id).maybeSingle()
      if (!player?.is_admin) { setView('notadmin'); return }

      const { data: aal } = await sb().auth.mfa.getAuthenticatorAssuranceLevel()
      const { verified } = await loadFactors()
      setFactors(verified)
      setSelected(verified[0]?.id ?? '')

      if (aal?.currentLevel === 'aal2') {
        if (target) { goNext(target); return }
        setView('manage')
      } else if (verified.length > 0) {
        setView('verify')
      } else {
        setView('enroll')
        await startEnroll('')
      }
    })().catch(() => setError('読み込めませんでした。ページを開き直してください'))
  }, [router, goNext, loadFactors, startEnroll])

  // QR コードを読み取ったあと、アプリの数字で登録を完了する
  async function finishEnroll(e: React.FormEvent) {
    e.preventDefault()
    if (!enrolling) return
    setBusy(true)
    setError('')
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: enrolling.factorId, code: code.trim() })
    setBusy(false)
    if (error) { setError(codeError(error.message)); return }
    setEnrolling(null)
    setCode('')
    if (adding) {
      setAdding(false)
      setDeviceName('')
      const { verified } = await loadFactors()
      setFactors(verified)
      setNotice('端末を追加しました')
      return
    }
    goNext(next)
  }

  // 登録済みの端末の数字を確かめる（毎回のログイン）
  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!selected) return
    setBusy(true)
    setError('')
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: selected, code: code.trim() })
    setBusy(false)
    if (error) { setError(codeError(error.message)); setCode(''); return }
    goNext(next)
  }

  async function removeFactor(id: string) {
    if (armRemove !== id) { setArmRemove(id); return }
    setArmRemove(null)
    setBusy(true)
    setError('')
    const { error } = await sb().auth.mfa.unenroll({ factorId: id })
    setBusy(false)
    if (error) { setError('外せませんでした。ログインし直してからお試しください'); return }
    const { verified } = await loadFactors()
    setFactors(verified)
    setNotice('端末を外しました')
  }

  async function cancelAdd() {
    if (enrolling) await sb().auth.mfa.unenroll({ factorId: enrolling.factorId }).catch(() => {})
    setEnrolling(null)
    setAdding(false)
    setCode('')
    setError('')
  }

  async function logout() {
    await sb().auth.signOut()
    router.replace('/login')
    router.refresh()
  }

  const codeInput = (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      required
      autoFocus
      value={code}
      onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
      placeholder="123456"
      className={`${input} text-center text-2xl tracking-[0.4em] font-mono`}
      aria-label="認証アプリの6桁の数字"
    />
  )

  const enrollForm = enrolling && (
    <form onSubmit={finishEnroll} className="space-y-4">
      <ol className="text-sm text-gray-300 space-y-2 list-decimal list-inside">
        <li>スマホの認証アプリ（Google Authenticator など）を開き、「＋」から QR コードを読み取ります。</li>
        <li>アプリに「{ISSUER}」が追加され、6桁の数字が出ます。その数字を下に入れてください。</li>
      </ol>
      <div className="flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={enrolling.qr} alt="認証アプリで読み取る QR コード" className="w-52 h-52 bg-white rounded-xl p-2" />
      </div>
      <details className="text-xs text-gray-400">
        <summary className="cursor-pointer">QR コードを読み取れないとき</summary>
        <p className="mt-2">アプリで「セットアップキーを入力」を選び、次の文字を入れてください（種類は「時間ベース」）。</p>
        <p className="mt-1 font-mono text-sm text-white break-all select-all bg-black/30 rounded px-2 py-1">{enrolling.secret}</p>
      </details>
      <p className="text-xs text-amber-200/80 bg-amber-500/10 border border-amber-400/20 rounded-lg px-3 py-2">
        スマホをなくしたときに備えて、タブレットや家族のスマホなど2台目の端末でも、いま同じ QR コードを読み取っておくと安心です。
      </p>
      {codeInput}
      <button type="submit" disabled={busy || code.length !== 6} className={primary}>
        {busy ? '確認中…' : '登録する'}
      </button>
    </form>
  )

  return (
    <div className="min-h-screen bg-transparent flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">2段階認証</h1>
          <p className="text-sm text-gray-400 mt-1">管理者用</p>
        </div>

        <div className={box}>
          {error && <p className="text-sm text-red-400 bg-red-900/20 px-3 py-2 rounded-lg">{error}</p>}
          {notice && <p className="text-sm text-emerald-300 bg-emerald-900/20 px-3 py-2 rounded-lg">{notice}</p>}

          {view === 'loading' && !error && <p className="text-sm text-gray-400 text-center">読み込み中…</p>}

          {view === 'notadmin' && (
            <div className="space-y-3 text-sm text-gray-300">
              <p>2段階認証は管理者のアカウント用です。このアカウントでは設定は要りません。</p>
              <button type="button" onClick={() => goNext(next || '/shufflers/mypage')} className={primary}>戻る</button>
            </div>
          )}

          {view === 'enroll' && (
            <>
              <p className="text-sm text-gray-300">管理者のアカウントは、パスワードに加えて認証アプリの数字でも本人確認をします。最初に一度だけ登録してください。</p>
              {enrollForm || (busy && <p className="text-sm text-gray-400 text-center">QR コードを作っています…</p>)}
            </>
          )}

          {view === 'verify' && (
            <form onSubmit={verify} className="space-y-4">
              <p className="text-sm text-gray-300">認証アプリを開いて、「{ISSUER}」の6桁の数字を入れてください。</p>
              {factors.length > 1 && (
                <div className="space-y-1">
                  <p className="text-xs text-gray-400">使う端末</p>
                  {factors.map(f => (
                    <label key={f.id} className="flex items-center gap-2 text-sm text-gray-200">
                      <input type="radio" name="factor" checked={selected === f.id} onChange={() => setSelected(f.id)} />
                      {f.friendly_name || '認証アプリ'}
                    </label>
                  ))}
                </div>
              )}
              {codeInput}
              <button type="submit" disabled={busy || code.length !== 6} className={primary}>
                {busy ? '確認中…' : '確認する'}
              </button>
              <p className="text-xs text-gray-500">端末をなくして数字が出せないときは、ほかの管理者に連絡してください（Supabase の管理画面から登録を外せます）。</p>
            </form>
          )}

          {view === 'manage' && (
            <div className="space-y-4">
              <p className="text-sm text-emerald-300">2段階認証は済んでいます。</p>
              <div>
                <p className="text-xs text-gray-400 mb-2">登録している端末</p>
                <ul className="space-y-2">
                  {factors.map(f => (
                    <li key={f.id} className="flex items-center gap-2 text-sm bg-black/20 rounded-lg px-3 py-2">
                      <span className="flex-1 text-gray-200">{f.friendly_name || '認証アプリ'}<span className="block text-xs text-gray-500">{fmtDate(f.created_at)}</span></span>
                      {factors.length > 1 && (
                        <button type="button" disabled={busy} onClick={() => removeFactor(f.id)}
                          className={armRemove === f.id ? 'text-xs text-white bg-red-600 rounded px-2 py-1' : 'text-xs text-red-400 hover:text-red-300'}>
                          {armRemove === f.id ? '本当に外す' : '外す'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {factors.length === 1 && <p className="mt-2 text-xs text-gray-500">最後の1台は外せません。機種変更のときは、先に新しい端末を追加してから古い端末を外してください。</p>}
              </div>

              {!adding && (
                <button type="button" className="w-full border border-purple-600/60 text-purple-200 hover:bg-purple-800/30 py-2 rounded-lg text-sm"
                  onClick={() => { setAdding(true); setNotice(''); setError('') }}>
                  別の端末を追加する
                </button>
              )}

              {adding && !enrolling && (
                <form onSubmit={e => { e.preventDefault(); startEnroll(deviceName) }} className="space-y-3">
                  <label className="block text-sm text-gray-300">
                    端末の名前（例：iPad、妻のスマホ）
                    <input type="text" value={deviceName} onChange={e => setDeviceName(e.target.value)} maxLength={30} className={`${input} mt-1 text-sm`} />
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy} className={primary}>QR コードを出す</button>
                    <button type="button" onClick={cancelAdd} className="px-4 text-sm text-gray-400 hover:text-white">やめる</button>
                  </div>
                </form>
              )}

              {adding && enrolling && (
                <>
                  {enrollForm}
                  <button type="button" onClick={cancelAdd} className={sub}>やめる</button>
                </>
              )}

              <button type="button" onClick={() => goNext(next)} className={primary}>管理画面へ</button>
            </div>
          )}

          <div className="flex justify-between pt-1">
            <Link href="/league" className={sub}>大会一覧へ</Link>
            <button type="button" onClick={logout} className={sub}>ログアウト</button>
          </div>
        </div>
      </div>
    </div>
  )
}
