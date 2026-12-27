/* eslint-disable */
// @ts-nocheck
// 大会ライブ画面（プロジェクタ・得点入力・本部・観客向け）。claude.ai の試作版から移植。
// データの読み書きは opts.claude.use('db' | 'user' | 'assets') 経由（lib/league/shim.ts）。
export function startLeagueApp(root, opts) {
'use strict';
'use strict';
var $app = root;
var CLAUDE = opts.claude;
var DISPOSERS = [];
function on(target, type, fn, opt){ target.addEventListener(type, fn, opt); DISPOSERS.push(function(){ target.removeEventListener(type, fn, opt); }); }
var MIN = 60000;
// 当日スケジュールの設定（本部の「大会の設定」で変えられる。タイマーも同じ分数で進む）
// rs/re 受付、os/oe 大会開始あいさつ・ルール説明、pr 練習、mt 試合、iv インターバル、
// lc ラストエンドの合図（試合終了の何分前か。0ならなし。合図のときのエンドを最後までやって試合終了）、
// an 予選後の集計・結果発表、lu 昼食休憩（未設定なら6チームは0分・7〜8チームは40分）、pp 次の段階までの準備、aw 表彰式・閉会
var SCHED_DEF = {rs:'9:30', re:'9:45', os:'9:45', oe:'10:00', pr:5, mt:13, iv:7, an:12, lu:null, pp:2, aw:15, lc:0};
// 4チーム・2種競技の時刻の初期値（午後の開催）
var SCHED_DEF4 = {rs:'13:30', re:'13:30', os:'13:30', oe:'13:45', pr:15, iv:5, lc:3};
var SCHED_LIM = {pr:[0,30], mt:[3,40], iv:[0,30], an:[0,90], lu:[0,120], pp:[0,30], aw:[0,90], lc:[0,10]};
var SCHED_TIMES = ['rs','re','os','oe'];
var TIMEUP_SHOW = 90*1000;
var SPORTS = [
  {k:'SB', name:'シャッフルボード', target:15},
  {k:'CH', name:'コーンホール', target:15},
  {k:'ML', name:'モルック', target:30}
];
// 対戦表（「3種競技大会 対戦表・時刻表・記録用紙」シートの内容）
// 4チームは2種競技（SB・CH）。同じ相手と両方の競技で1試合ずつ当たる組を、1〜4ラウンド（各競技2試合ずつ）に置く。
// 5・6ラウンドまで行うと、全チームと両競技で当たる総当たりになる（初期値は6ラウンド・決勝戦なし。本部の設定で選ぶ）
var P4 = [['AB','CD'],['BD','AC'],['CD','AB'],['AC','BD'],['AD','BC'],['BC','AD']];
var SCHED = {
  4:{teams:'ABCD', get stages(){ return S.config && S.config.ko === true ? ['P','F'] : ['P']; }, get P(){ return p4Rounds() === 6 ? P4 : P4.slice(0, 4); }},
  6:{teams:'ABCDEF', stages:['P','F'],
     P:[['BC','EF','AD'],['AF','BD','CE'],['BE','AC','DF'],['CD','AE','BF'],['DE','CF','AB']]},
  7:{teams:'ABCDEFG', stages:['P','S','F'],
     P:[['BG','AD','CF'],['AC','FG','BE'],['DE','AB','CG'],['AF','CE','BD'],['DG','BF','AE'],['BC','EG','DF'],['EF','CD','AG']]},
  8:{teams:'ABCDEFGH', stages:['P','S','F'],
     P:[['CH','BD','EG'],['AF','GH','CD'],['BE','CF','AG'],['DH','AB','EF'],['AC','DG','BH'],['BG','AE','DF'],['DE','FH','BC'],['FG','CE','AH']]}
};
var KO = {
  S:[['S1','S2','X'],['X','S1','S2'],['S2','X','S1']],
  F:[['F','T','X'],['X','F','T'],['T','X','F']]
};
var KO4 = {F:[['F','T'],['T','F'],['F','T']]};
function koOf(f){ return f === 4 ? KO4 : KO; }
function p4Rounds(){ return Number(S.config && S.config.p4) === 4 ? 4 : 6; }
function sportsOf(f){ return f === 4 ? SPORTS.slice(0, 2) : SPORTS; }
// 準決勝がなく、予選のあとすぐ決勝・3位決定戦になるチーム数か
function direct(f){ return SCHED[f].stages.indexOf('S') < 0; }
// 決勝戦なし（対抗戦の順位だけで優勝を決める）か
function noKO(f){ return SCHED[f || fmt()].stages.length === 1; }
var STAGE_LABEL = {get P(){ return noKO() ? '対抗戦' : '予選'; }, S:'準決勝', F:'決勝・3位決定戦'};
var STAGE_SHORT = {get P(){ return STAGE_LABEL.P; }, S:'準決勝', F:'決勝'};
var TIE_LABEL = {S1:'準決勝①', S2:'準決勝②', F:'決勝', T:'3位決定戦', X:'体験・エキシビション'};
var DEFAULT_TITLE = opts.title || '3種競技大会';
var AGES = ['', '10代', '20代', '30代', '40代', '50代', '60代', '70代', '80代', '90代'];
var MAX_PHOTOS = 12;

var S = {
  db:null, user:null, canWrite:null, config:null, timer:null, matches:{},
  confirmed:false, offline:false, noDb:false, readOnlyHit:false,
  local:{}, draft:{}, fd:{}, pushing:false, photos:[], rot:{page:null, since:0}, fixedPage:null, lastPushAt:0, maxAt:null, upBusy:false,
  view:'top', scoreSel:'auto', soundOn:false, audio:null,
  lastSig:null, lastKind:null, lastRemain:null, dispSig:null, clearArm:false, pendingRender:false, prSel:null
};

function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function fmt(){ var f = Number(S.config && S.config.format); return SCHED[f] ? f : 6; }
function title(){ var t = S.config && S.config.title; return (t && String(t).trim()) || DEFAULT_TITLE; }
function teamName(L){ var n = S.config && S.config.teams && S.config.teams[L]; return (n && String(n).trim()) || ('チーム' + L); }
function mkey(f, st, r, i){ return f + '-' + st + r + '-' + SPORTS[i].k; }
function getM(k){
  var base = S.matches[k];
  if (S.local[k]) { var o = {}; var p; for (p in (base||{})) o[p] = base[p]; for (p in S.local[k]) o[p] = S.local[k][p]; return o; }
  return base;
}
function roundsOf(st, f){ return st === 'P' ? SCHED[f].P.length : 3; }
function mmss(ms){ var s = Math.max(0, Math.ceil(ms/1000)); return String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0'); }
function hhmm(t){ var d = new Date(t); return d.getHours() + ':' + String(d.getMinutes()).padStart(2,'0'); }
function num(v){ v = Number(v); return isFinite(v) ? v : 0; }
// 保存前のフォーム入力を、画面の書き換えで消さないために持っておく
function fd(key, def){ return Object.prototype.hasOwnProperty.call(S.fd, key) ? S.fd[key] : def; }

/* ---------- day schedule ---------- */
function toMin(v){ var m = /^(\d{1,2}):(\d{2})$/.exec(String(v == null ? '' : v).trim()); if (!m) return null; var hh = +m[1], mi = +m[2]; return (hh < 24 && mi < 60) ? hh * 60 + mi : null; }
function minStr(n){ n = ((Math.round(n) % 1440) + 1440) % 1440; return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); }
function timeVal(n){ var t = minStr(n); return t.length < 5 ? '0' + t : t; }  // <input type="time"> 用（09:30）
function blank(v){ return v == null || String(v).trim() === ''; }
// チーム数が未定か（本部で「未定」を選んでいる間）。未定の間はスケジュールを 6・7・8チームの目安で出す
function fmtUndecided(){ return !!(S.config && S.config.fmtFixed === false); }
function schedCfg(f){
  var c = (S.config && S.config.sched) || {}, o = {}, k;
  var ff = f || fmt();
  SCHED_TIMES.forEach(function(k){ var v = toMin(c[k]); o[k] = v != null ? v : toMin((ff === 4 ? SCHED_DEF4 : SCHED_DEF)[k]); });
  for (k in SCHED_LIM) {
    var d = k === 'lu' ? (direct(ff) ? 0 : 40) : (ff === 4 && SCHED_DEF4[k] != null ? SCHED_DEF4[k] : SCHED_DEF[k]), v = Number(c[k]);
    o[k] = (!blank(c[k]) && isFinite(v)) ? Math.min(SCHED_LIM[k][1], Math.max(SCHED_LIM[k][0], Math.round(v))) : d;
  }
  return o;
}
function durs(){ var c = schedCfg(); return {practice:c.pr * MIN, match:c.mt * MIN, interval:c.iv * MIN}; }
// 設定した時刻と分数から、当日の流れ（各ラウンドの開始・終了時刻）を順に計算する。時刻は0時からの分
function daySchedule(f){
  var c = schedCfg(f), items = [], stages = {}, t = c.oe, list = SCHED[f].stages;
  items.push({k:'rec', label:'受付', s:c.rs, e:c.re});
  items.push({k:'open', label:'大会開始あいさつ・ルール説明', s:c.os, e:c.oe});
  list.forEach(function(st, si){
    if (si === 1) {
      items.push({k:'ann', label:'予選の集計・結果発表', s:t, e:t + c.an}); t += c.an;
      if (c.lu > 0) { items.push({k:'lunch', label:'昼食休憩', s:t, e:t + c.lu}); t += c.lu; }
    }
    if (si > 0) t += c.pp;
    var g = {k:'stage', st:st, label:STAGE_LABEL[st], s:t, practice:null, rounds:[]};
    if (c.pr > 0) { g.practice = {s:t, e:t + c.pr}; t += c.pr; }
    for (var r = 1; r <= roundsOf(st, f); r++) {
      if (r > 1) t += c.iv;
      g.rounds.push({r:r, s:t, e:t + c.mt}); t += c.mt;
    }
    g.e = t; items.push(g); stages[st] = g;
  });
  if (noKO(f)) { items.push({k:'ann', label:'集計・結果発表', s:t, e:t + c.an}); t += c.an; }
  t += c.pp;
  items.push({k:'award', label:'表彰式・閉会', s:t, e:t + c.aw}); t += c.aw;
  items.push({k:'end', label:'解散', s:t});
  return {cfg:c, items:items, stages:stages};
}
// 大会の当日か（アドレスの /league/2026-12-20 から判断）。当日だけ、時計に合わせて今の項目を目立たせる
// チーム数ごとの目安（6・7・8チームの時刻を並べた表）
var GUIDE_ROWS = [['rec','受付'],['open','あいさつ・ルール説明'],['P','予選'],['ann','集計・結果発表'],['lunch','昼食休憩'],['S','準決勝'],['F','決勝・3位決定戦'],['award','表彰式・閉会']];
function guideTable(fs, cls){
  var g = fs.map(function(f){ var m = {}; daySchedule(f).items.forEach(function(it){ m[it.k === 'stage' ? it.st : it.k] = it; }); return {f:f, m:m}; });
  var h = '<table class="' + cls + '"><thead><tr><th></th>' + g.map(function(x){ return '<th>' + x.f + 'チーム</th>'; }).join('') + '</tr></thead><tbody>';
  GUIDE_ROWS.forEach(function(row){
    h += '<tr class="g-' + row[0] + '"><th>' + row[1] + '</th>' + g.map(function(x){ var it = x.m[row[0]]; return '<td>' + (it ? '<b>' + minStr(it.s) + '</b><span class="sep">〜</span><span class="e">' + minStr(it.e) + '</span>' : '<span class="na">なし</span>') + '</td>'; }).join('') + '</tr>';
  });
  h += '<tr class="g-end"><th>解散</th>' + g.map(function(x){ return '<td><b>' + minStr(x.m.end.s) + '</b></td>'; }).join('') + '</tr>';
  return h + '</tbody></table>';
}
// 大会ページ（スマホ・事前案内）用の当日スケジュール
function scheduleCard(f){
  var h = '<section class="card sched-card"><h2>当日スケジュール' + (fmtUndecided() ? '（目安）' : '') + '</h2>';
  if (fmtUndecided()) {
    h += '<p class="note" style="margin-top:0">参加チーム数によって終わりの時刻が変わります。チーム数が決まりしだい、対戦表と時刻をここにのせます。</p>';
    return h + '<div class="gd-wrap">' + guideTable([6,7,8], 'gd') + '</div></section>';
  }
  var ds = daySchedule(f), c = ds.cfg;
  h += '<ul class="tl-list">' + ds.items.map(function(it){
    if (it.k === 'end') return '<li class="end"><span class="t">' + minStr(it.s) + '</span><span class="l">解散</span></li>';
    var sub = '';
    if (it.k === 'stage') sub = '<small>' + (it.st === 'P' ? '全' + it.rounds.length + 'ラウンド　' : '3試合のうち先に2勝で勝ち抜け　') + (it.practice ? '練習' + c.pr + '分のあと ' : '') + '第1ラウンド ' + minStr(it.rounds[0].s) + '</small>';
    return '<li class="' + it.k + '"><span class="t">' + minStr(it.s) + '〜' + minStr(it.e) + '</span><span class="l">' + it.label + sub + '</span></li>';
  }).join('') + '</ul><p class="note">各ラウンドは試合' + c.mt + '分' + (lcMs() ? '（終了' + c.lc + '分前にラストエンドのアラート）' : '') + '。ラウンドの間にインターバル' + c.iv + '分（移動・練習）があります。ラウンドごとの時刻と対戦は、下の「対戦表と結果」にあります。</p></section>';
  return h;
}
function isEventDay(){
  var m = /\/league\/(\d{4})-(\d{2})-(\d{2})/.exec(location.pathname), d = new Date();
  return !!m && +m[1] === d.getFullYear() && +m[2] === d.getMonth() + 1 && +m[3] === d.getDate();
}

/* ---------- timer ---------- */
function phases(st, f){
  var DUR = durs(), n = roundsOf(st, f), a = [{kind:'practice', round:1, dur:DUR.practice}];
  for (var r = 1; r <= n; r++) {
    a.push({kind:'match', round:r, dur:DUR.match});
    if (r < n) a.push({kind:'interval', round:r+1, prev:r, dur:DUR.interval});
  }
  return a;
}
function phaseDur(ph, adj, i){ return Math.max(0, ph[i].dur + num(adj && adj[i])); }
function tstate(now){
  now = now || Date.now();
  var t = S.timer, f = fmt();
  if (!t || !t.stage || !STAGE_LABEL[t.stage] || SCHED[f].stages.indexOf(t.stage) < 0) return {idle:true};
  var ph = phases(t.stage, f), adj = t.adj || {};
  var el = (t.pausedAt || now) - (t.startedAt || now) - num(t.pausedTotal);
  if (el < 0) el = 0;
  for (var i = (t.startPhase || 0); i < ph.length; i++) {
    var d = phaseDur(ph, adj, i);
    if (el < d) return {stage:t.stage, idx:i, phase:ph[i], phases:ph, el:el, dur:d, remaining:d-el, paused:!!t.pausedAt};
    el -= d;
  }
  return {stage:t.stage, done:true, phases:ph, paused:!!t.pausedAt};
}
// ラストエンドの合図：残り何ミリ秒で出すか（0なら合図なし）
function lcMs(){ var c = schedCfg(); return c.lc > 0 && c.lc < c.mt ? c.lc * MIN : 0; }
function lastCall(ts){ var l = lcMs(); return !!(l && ts.phase && ts.phase.kind === 'match' && ts.remaining <= l); }
function warnMs(){ return lcMs() || 60000; }
function nextMatch(ts, now){
  if (ts.idx == null) return null;
  var adj = (S.timer && S.timer.adj) || {}, acc = ts.remaining;
  for (var j = ts.idx + 1; j < ts.phases.length; j++) {
    if (ts.phases[j].kind === 'match') return {round:ts.phases[j].round, at:(now||Date.now()) + acc};
    acc += phaseDur(ts.phases, adj, j);
  }
  return null;
}
function phaseText(ts){
  if (ts.idle) return {stage:'', phase:'開始前', cls:'idle'};
  var sl = STAGE_LABEL[ts.stage];
  if (ts.done) return {stage:sl, phase:'終了', cls:'done'};
  var p = ts.phase;
  if (p.kind === 'practice') return {stage:sl, phase: ts.paused ? '一時停止中' : '練習', cls: ts.paused ? 'paused' : 'practice'};
  if (p.kind === 'match') return {stage:sl + ' 第' + p.round + 'ラウンド', phase: ts.paused ? '一時停止中' : lastCall(ts) ? 'ラストエンド' : '試合中', cls: ts.paused ? 'paused' : lastCall(ts) ? 'match lastend' : 'match'};
  return {stage:sl + ' 第' + p.round + 'ラウンド前', phase: ts.paused ? '一時停止中' : '移動・練習', cls: ts.paused ? 'paused' : 'interval'};
}

/* ---------- standings / knockout ---------- */
function standings(f){
  var L = SCHED[f].teams.split(''), rows = {}, h2h = {};
  L.forEach(function(x){ rows[x] = {t:x, pl:0, w:0, d:0, l:0, pts:0, diff:0}; });
  SCHED[f].P.forEach(function(rd, ri){
    rd.forEach(function(pair, i){
      var m = getM(mkey(f,'P',ri+1,i));
      if (!m || m.status !== 'final') return;
      var a = pair[0], b = pair[1], sa = num(m.sa), sb = num(m.sb), tg = SPORTS[i].target, A = rows[a], B = rows[b], pa, pb;
      A.pl++; B.pl++; A.diff += (sa-sb)/tg; B.diff += (sb-sa)/tg;
      if (sa > sb) { pa = 3; pb = 0; A.w++; B.l++; } else if (sa < sb) { pa = 0; pb = 3; A.l++; B.w++; } else { pa = pb = 1; A.d++; B.d++; }
      A.pts += pa; B.pts += pb; h2h[a+b] = (h2h[a+b] || 0) + pa; h2h[b+a] = (h2h[b+a] || 0) + pb;
    });
  });
  var arr = L.map(function(x){ return rows[x]; });
  function cmp(x, y){
    if (y.pts !== x.pts) return y.pts - x.pts;
    if (Math.abs(y.diff - x.diff) > 1e-9) return y.diff - x.diff;
    var hx = h2h[x.t+y.t], hy = h2h[y.t+x.t];
    if (hx != null && hx !== hy) return hy - hx;
    return 0;
  }
  arr.sort(function(x, y){ return cmp(x, y) || x.t.localeCompare(y.t); });
  arr.forEach(function(r, i){ r.rank = (i > 0 && cmp(arr[i-1], r) === 0) ? arr[i-1].rank : i + 1; });
  return arr;
}
function prelimProgress(f){
  var done = 0, total = 0;
  SCHED[f].P.forEach(function(rd, ri){ rd.forEach(function(p, i){ total++; var m = getM(mkey(f,'P',ri+1,i)); if (m && m.status === 'final') done++; }); });
  return {done:done, total:total};
}
function seeds(){ var s = S.config && S.config.seeds; return (Array.isArray(s) && s.length >= 4) ? s : null; }
function tieTeams(f, st, tie){
  var sd = seeds(), map;
  if (st === 'S' || (st === 'F' && direct(f))) {
    map = st === 'S' ? {S1:[0,3], S2:[1,2]}[tie] : {F:[0,1], T:[2,3]}[tie];
    if (!map) return null;
    return {teams: sd ? [sd[map[0]], sd[map[1]]] : [null, null], labels:['予選' + (map[0]+1) + '位', '予選' + (map[1]+1) + '位']};
  }
  if (st === 'F') {
    var s1 = series(f,'S','S1'), s2 = series(f,'S','S2');
    if (tie === 'F') return {teams:[s1.winner, s2.winner], labels:['準決勝①の勝者','準決勝②の勝者']};
    if (tie === 'T') return {teams:[s1.loser, s2.loser], labels:['準決勝①の敗者','準決勝②の敗者']};
  }
  return null;
}
function series(f, st, tie){
  var tm = tieTeams(f, st, tie);
  var res = {tie:tie, label:TIE_LABEL[tie], teams:tm ? tm.teams : [null,null], labels:tm ? tm.labels : ['',''], wins:[0,0], rates:[0,0], played:0, done:false, winner:null, loser:null};
  if (!tm || !tm.teams[0] || !tm.teams[1]) return res;
  for (var r = 1; r <= 3; r++) {
    koOf(f)[st][r-1].forEach(function(tc, i){
      if (tc !== tie) return;
      var m = getM(mkey(f, st, r, i));
      if (!m || m.status !== 'final') return;
      var sa = num(m.sa), sb = num(m.sb), tg = SPORTS[i].target;
      res.played++; res.rates[0] += sa/tg; res.rates[1] += sb/tg;
      if (sa > sb) res.wins[0]++; else if (sb > sa) res.wins[1]++;
    });
  }
  // 先に2勝したら決着（3試合目は行わない）。引き分けがあって3試合で決まらないときだけ得点率の合計で決める
  if (res.wins[0] >= 2 || res.wins[1] >= 2 || res.played === 3) {
    res.done = true;
    var w = res.wins[0] - res.wins[1];
    if (w === 0) w = res.rates[0] - res.rates[1];
    if (w > 1e-9) { res.winner = res.teams[0]; res.loser = res.teams[1]; }
    else if (w < -1e-9) { res.winner = res.teams[1]; res.loser = res.teams[0]; }
    res.early = res.played < 3;
  }
  return res;
}
// 最終順位：1〜4位は決勝・3位決定戦の結果、5位以下は予選順位
function leagueRows(f){
  return standings(f).map(function(r){ return {rank:r.rank, t:r.t, ko:r.w + '勝' + r.l + '敗' + (r.d ? r.d + '分' : ''), pre:r}; });
}
// 優勝チーム（決勝戦なしで勝ち点・得点率差・直接対決まで並んだときは同率優勝）
function champs(rows){ return rows.filter(function(r){ return r.rank === 1; }).map(function(r){ return teamName(r.t); }).join('・'); }
function finalRanking(f){
  if (noKO(f)) return podium(f).done ? leagueRows(f) : null;
  var pd = podium(f); if (!pd.done) return null;
  var F = series(f,'F','F'), T = series(f,'F','T'), st = standings(f), pre = {};
  st.forEach(function(r){ pre[r.t] = r; });
  function rec(s, L){ var j = s.teams[0] === L ? 0 : 1; return s.wins[j] + '勝' + s.wins[1-j] + '敗'; }
  var rows = [], used = {};
  function add(rank, L, ko){ if (!L || used[L]) return; used[L] = 1; rows.push({rank:rank, t:L, ko:ko, pre:pre[L]}); }
  add(1, F.winner, '決勝 ' + rec(F, F.winner));
  add(2, F.loser, '決勝 ' + rec(F, F.loser));
  if (T.done && T.winner) { add(3, T.winner, '3位決定戦 ' + rec(T, T.winner)); add(4, T.loser, '3位決定戦 ' + rec(T, T.loser)); }
  else { add(3, T.teams[0], '3位決定戦 ' + (T.played ? '途中' : '未実施')); add(3, T.teams[1], '3位決定戦 ' + (T.played ? '途中' : '未実施')); }
  var n = rows.length;
  st.forEach(function(r){ if (!used[r.t]) { n++; add(n, r.t, '—'); } });
  return rows;
}
// その対戦で、得点を反映済みでまだ確定していない試合
function liveGame(f, st, tie){
  var g = null;
  tieGames(f, st, tie).forEach(function(x, k){ if (x.m && x.m.status === 'live') g = {n:k + 1, i:x.i, m:x.m}; });
  return g;
}
// 途中経過の順位（決勝トーナメントの途中でも見られる）。決着していない対戦は「1〜2位」のように幅で示す
function provisionalRanking(f){
  if (noKO(f)) return leagueRows(f);
  var st = standings(f), pre = {}, sd = seeds(), rows = [], used = {};
  st.forEach(function(r){ pre[r.t] = r; });
  function rec(s, L){ var j = s.teams[0] === L ? 0 : 1; return s.wins[j] + '勝' + s.wins[1-j] + '敗'; }
  function add(rank, L, ko){ if (!L || used[L]) return; used[L] = 1; rows.push({rank:rank, t:L, ko:ko, pre:pre[L]}); }
  function tie(s, name, r1, r2){
    if (!(s.teams[0] && s.teams[1])) return false;
    if (s.done && s.winner) { add(r1, s.winner, name + ' ' + rec(s, s.winner)); add(r2, s.loser, name + ' ' + rec(s, s.loser)); return true; }
    var lv = liveGame(f, 'F', s.tie), txt = s.played ? name + ' ' : name + (lv ? '（対戦中）' : '（試合前）');
    [0, 1].forEach(function(j){ add(r1 + '〜' + r2, s.teams[j], s.played ? txt + rec(s, s.teams[j]) + '（対戦中）' : txt); });
    return true;
  }
  if (sd) {
    var F = series(f,'F','F'), T = series(f,'F','T');
    var fk = tie(F, '決勝', 1, 2), tk = tie(T, '3位決定戦', 3, 4);
    if (!direct(f) && !(fk && tk)) {
      ['S1','S2'].forEach(function(k){
        var S2_ = series(f,'S',k), nm = TIE_LABEL[k];
        if (!(S2_.teams[0] && S2_.teams[1])) return;
        if (S2_.done && S2_.winner) { add('1〜2', S2_.winner, nm + ' ' + rec(S2_, S2_.winner) + '（決勝へ）'); add('3〜4', S2_.loser, nm + ' ' + rec(S2_, S2_.loser) + '（3位決定戦へ）'); }
        else [0, 1].forEach(function(j){ add('1〜4', S2_.teams[j], S2_.played ? nm + ' ' + rec(S2_, S2_.teams[j]) + '（対戦中）' : nm + (liveGame(f, 'S', k) ? '（対戦中）' : '（試合前）')); });
      });
    }
    st.forEach(function(r, i){ if (!used[r.t]) add(i + 1, r.t, '—'); });
  } else {
    // 決勝進出チームが決まる前は、予選の順位どおり
    st.forEach(function(r, i){ add(i + 1, r.t, '—'); });
  }
  return rows;
}
function podium(f){
  if (noKO(f)) { var pp = prelimProgress(f); return {done: pp.done === pp.total}; }
  var fs = series(f,'F','F'), t3 = series(f,'F','T');
  return {first:fs.winner, second:fs.loser, third:t3.winner, done:fs.done && !!fs.winner};
}
function slots(f, st, r){
  return sportsOf(f).map(function(sp, i){
    var k = mkey(f, st, r, i);
    if (st === 'P') { var p = SCHED[f].P[r-1][i]; return {sp:sp, i:i, k:k, a:p[0], b:p[1], la:'', lb:'', tie:null, ex:false, m:getM(k)}; }
    var tc = koOf(f)[st][r-1][i];
    if (tc === 'X') return {sp:sp, i:i, k:k, ex:true, tie:TIE_LABEL.X};
    var tm = tieTeams(f, st, tc), m0 = getM(k);
    if (!(m0 && m0.status) && series(f, st, tc).done) return {sp:sp, i:i, k:k, ex:true, skip:true, tie:TIE_LABEL[tc] + '（決着済み）'};
    return {sp:sp, i:i, k:k, a:tm.teams[0], b:tm.teams[1], la:tm.labels[0], lb:tm.labels[1], tie:TIE_LABEL[tc], ex:false, m:m0};
  });
}
function restTeams(f, r){ var used = SCHED[f].P[r-1].join(''); return SCHED[f].teams.split('').filter(function(x){ return used.indexOf(x) < 0; }); }
function sideName(s, side){ var L = s[side]; return L ? teamName(L) : s['l'+side]; }

/* ---------- writes ---------- */
function toast(msg){
  var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  $app.appendChild(t); setTimeout(function(){ t.remove(); }, 3200);
}
function writeErr(e){
  var c = e && e.code;
  if (c === 'invalid_argument') { S.readOnlyHit = true; toast('保存できませんでした（編集権限がない可能性があります）'); render(); }
  else if (c === 'resource_exhausted') toast('操作が多すぎます。少し待ってからもう一度どうぞ');
  else toast('保存できませんでした。通信を確認してください');
}
function canWrite(){ return S.db && S.canWrite !== false && !S.readOnlyHit; }
function setTimer(obj){
  if (!canWrite()) return;
  S.timer = obj; S.dispSig = null; render();
  S.db.doc('event/timer').set(obj).catch(writeErr);
}
function saveConfig(patch){
  if (!canWrite()) return Promise.resolve();
  var c = {}; var p, cur = S.config || {};
  for (p in cur) c[p] = cur[p];
  for (p in patch) c[p] = patch[p];
  if (!c.title) c.title = DEFAULT_TITLE;
  if (!c.format) c.format = 6;
  if (!c.teams) c.teams = {};
  S.config = c; render();
  return S.db.doc('event/config').set(c).catch(writeErr);
}
// 本部が途中経過を入力 →「更新」でまとめて画面に反映
function curVal(k){ var d = S.draft[k], m = S.matches[k] || {}; return d ? {sa:d.sa, sb:d.sb} : {sa:num(m.sa), sb:num(m.sb)}; }
function editDraft(k, side, val, i){
  var max = SPORTS[i].k === 'ML' ? 30 : 99;
  val = Math.max(0, Math.min(max, Math.round(num(val))));
  var c = curVal(k); c['s' + side] = val;
  var m = S.matches[k] || {};
  if (m.status && c.sa === num(m.sa) && c.sb === num(m.sb)) delete S.draft[k]; else S.draft[k] = c;
  return val;
}
function draftKeys(){ return Object.keys(S.draft); }
function sportIdx(k){ var t = k.split('-').pop(); for (var i = 0; i < SPORTS.length; i++) if (SPORTS[i].k === t) return i; return 0; }
// 目標点に達して決着したか（SB・CHは15点以上で差がある、MLは30点ちょうど）
function decided(i, sa, sb){ var tg = SPORTS[i].target; if (SPORTS[i].k === 'ML') return (sa === tg) !== (sb === tg); return Math.max(sa, sb) >= tg && sa !== sb; }
async function writeMatch(k, status){
  var c = curVal(k);
  var d = {sa:c.sa, sb:c.sb, status:status, at:Date.now()};
  try { await S.db.doc('matches/' + k).set(d); S.matches[k] = d; delete S.draft[k]; return true; }
  catch(e){ writeErr(e); return false; }
}
async function pushDrafts(){
  if (!canWrite() || S.pushing) return;
  var keys = draftKeys(); if (!keys.length) { toast('変更はありません'); return; }
  S.pushing = true; updateDirtyUI();
  var ok = 0, fin = 0;
  for (var j = 0; j < keys.length; j++) {
    var m = S.matches[keys[j]] || {}, c = curVal(keys[j]), dec = decided(sportIdx(keys[j]), c.sa, c.sb);
    if (await writeMatch(keys[j], (dec || m.status === 'final') ? 'final' : 'live')) { ok++; if (dec && m.status !== 'final') fin++; } else break;
  }
  S.pushing = false;
  var un = unsettled(fmt(), tstate()).filter(function(g){ return keys.indexOf(g.s.k) >= 0; }).length;
  if (ok) toast(ok + ' 試合の得点を画面に反映しました' + (fin ? '（決着した ' + fin + ' 試合は確定済み）' : '') + (un ? '。時間が終わった試合は「この得点で確定」を押してください' : ''));
  render();
}
async function setStatus(k, status){
  if (!canWrite()) return;
  var before = scoreSel();
  if (await writeMatch(k, status)) {
    var msg = status === 'final' ? '結果を確定しました' : '修正できる状態に戻しました';
    if (status === 'final') {
      var f = fmt(), rs = roundState(f, before.st, before.r);
      if (rs.done && before.r < roundsOf(before.st, f)) {
        if (S.scoreSel !== 'auto') S.scoreSel = before.st + (before.r + 1);
        msg = '第' + before.r + 'ラウンドがすべて確定しました。第' + (before.r + 1) + 'ラウンドの対戦を表示します';
      }
    }
    toast(msg);
  }
  render();
}
function updateDirtyUI(){
  var n = draftKeys().length;
  $app.querySelectorAll('.sc-card[data-key]').forEach(function(card){
    var k = card.getAttribute('data-key'), d = !!S.draft[k];
    card.classList.toggle('dirty', d);
    var stt = card.querySelector('.stt'), m = S.matches[k] || {}, st = m.status || 'none';
    if (stt) { stt.className = 'stt ' + (d ? 'dirty' : st); stt.textContent = d ? '未反映' : st === 'final' ? '確定済み' : st === 'live' ? '試合中' : '未入力'; }
    var dc = card.querySelector('[data-act=discard]'); if (dc) dc.hidden = !d;
  });
  $app.querySelectorAll('[data-act=push]').forEach(function(b){
    b.textContent = S.pushing ? '反映中…' : (n ? '更新して画面に反映（' + n + '試合）' : '更新して画面に反映');
    b.classList.toggle('pri', n > 0);
  });
  $app.querySelectorAll('.pushbar').forEach(function(x){ x.classList.toggle('on', n > 0); });
}

/* ---------- sound ---------- */
function tone(freq, start, dur){
  var a = S.audio; if (!a) return;
  var o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + start;
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
  g.gain.setValueAtTime(0.22, t0 + dur - 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.05);
}
function beep(kind){
  if (!S.audio || !S.soundOn) return;
  try { if (S.audio.state === 'suspended') S.audio.resume(); } catch(e){}
  if (kind === 'start') { tone(880, 0, 0.25); tone(880, 0.35, 0.25); tone(1175, 0.7, 0.9); }
  else if (kind === 'warn') { tone(988, 0, 0.22); tone(988, 0.32, 0.22); tone(988, 0.64, 0.22); tone(1319, 1.0, 0.6); }
  else if (kind === 'last') { for (var q = 0; q < 3; q++) { tone(988, q * 1.5, 0.3); tone(1319, q * 1.5 + 0.35, 0.3); tone(1568, q * 1.5 + 0.7, 0.55); } }
  else { tone(523, 0, 0.6); tone(523, 0.8, 0.6); tone(392, 1.6, 1.3); }
}
function enableSound(){
  try {
    if (!S.audio) S.audio = new (window.AudioContext || window.webkitAudioContext)();
    S.audio.resume(); S.soundOn = true; tone(880, 0, 0.15); render();
  } catch(e){ toast('このブラウザでは音を出せません'); }
}

/* ---------- common UI bits ---------- */
function notices(){
  var h = '';
  if (S.noDb) h += '<div class="banner err">データに接続できません。通信状態を確認して、ページを読み込み直してください。</div>';
  else if (S.offline && !S.confirmed) h += '<div class="banner">データの読み込みに時間がかかっています。通信状態を確認してください（表示が古い可能性があります）。</div>';
  if ((S.view === 'score' || S.view === 'admin') && S.db && (S.canWrite === false || S.readOnlyHit)) {
    // ログイン・2段階認証のあとは、このページ（#score / #admin）に戻ってくる
    var back = encodeURIComponent(location.pathname + location.search + location.hash);
    if (S.role === 'admin_mfa') h += '<div class="banner">閲覧のみです。得点の入力やタイマーの操作は、2段階認証（認証アプリの数字）を済ませると使えます。<a href="/mfa?next=' + back + '">2段階認証へ</a></div>';
    else if (S.role === 'member') h += '<div class="banner">閲覧のみです。得点の入力やタイマーの操作は、管理者のアカウントでログインすると使えます。</div>';
    else h += '<div class="banner">閲覧のみです。得点の入力やタイマーの操作は、管理者としてログインすると使えます。<a href="/login?next=' + back + '">ログインする</a></div>';
  }
  return h;
}
function standingsTable(f){
  var rows = standings(f), q = noKO(f) ? 1 : f === 4 ? 2 : 4, anyPlayed = rows.some(function(r){ return r.pl > 0; });
  return '<table class="st"><thead><tr><th></th><th class="l">チーム</th><th>試合</th><th>勝</th><th>分</th><th>敗</th><th>勝点</th><th>得点率差</th></tr></thead><tbody>' +
    rows.map(function(r, i){
      return '<tr class="' + (i < q ? 'q' : '') + (i === q-1 ? ' cut' : '') + '"><td class="rk">' + (anyPlayed ? r.rank : '–') + '</td><td class="l"><span class="tl">' + r.t + '</span>' + esc(teamName(r.t)) + '</td><td>' + r.pl + '</td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td><td><b>' + r.pts + '</b></td><td>' + (r.diff >= 0 ? '+' : '') + r.diff.toFixed(2) + '</td></tr>';
    }).join('') + '</tbody></table>';
}
function seriesRow(s){
  var A = s.teams[0] ? esc(teamName(s.teams[0])) : '<span class="ph">' + esc(s.labels[0]) + '</span>';
  var B = s.teams[1] ? esc(teamName(s.teams[1])) : '<span class="ph">' + esc(s.labels[1]) + '</span>';
  var wa = s.winner && s.winner === s.teams[0], wb = s.winner && s.winner === s.teams[1];
  var sc = s.played > 0 ? (s.wins[0] + ' - ' + s.wins[1]) : '対';
  return '<div class="ser"><span class="lab">' + esc(s.label) + (s.done ? '（終了）' : s.played ? '（' + s.played + '/3 試合）' : '') + '</span><div class="' + (wa ? 'w' : '') + '">' + A + '</div><div class="sc">' + sc + '</div><div class="b ' + (wb ? 'w' : '') + '">' + B + '</div></div>';
}
function koSeries(f){
  var list = [];
  if (SCHED[f].stages.indexOf('S') >= 0) { list.push(series(f,'S','S1')); list.push(series(f,'S','S2')); }
  list.push(series(f,'F','F')); list.push(series(f,'F','T'));
  return list;
}

/* ---------- views ---------- */
function render(){
  var v = S.view;
  if (v !== 'display' && document.activeElement && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'file' && $app.contains(document.activeElement)) { S.pendingRender = true; return; }
  S.pendingRender = false;
  $app.classList.toggle('display', v === 'display');
  if (v !== 'display') $app.classList.remove('d-scroll');
  if (v === 'display') return renderDisplay(true);
  if (v === 'score') return renderScore();
  if (v === 'admin') return renderAdmin();
  if (v === 'print') return renderPrint();
  return renderTop();
}

function renderTop(){
  var f = fmt(), ts = tstate(), pt = phaseText(ts), h = '';
  h += '<div class="pg"><header class="pg-h"><a class="back" href="/league">← 大会一覧</a><div class="lg">豊浦マイナースポーツリーグ</div><h1>' + esc(title()) + '</h1>';
  h += '<div class="now"><span class="badge ' + pt.cls + '">' + pt.phase + '</span><span>' + esc(pt.stage) + '</span><b data-tick="remain"></b></div></header>';
  h += notices();
  h += '<nav class="nav"><a class="btn pri" href="#display">プロジェクタ画面（会場と同じ）</a><a class="btn" href="/league/rules">ルール説明</a>' + (S.canWrite === true && !S.readOnlyHit ? '<a class="btn" href="#score">結果入力</a><a class="btn" href="#admin">本部（タイマー・設定）</a><a class="btn" href="#print">試合報告用紙</a>' : '') + '</nav><div class="nav sub"><a href="#display-auto">自動切り替え（全ページ）</a>' + pageOrder().map(function(p){ return '<a href="#display-' + p + '">' + PAGES[p] + 'だけを映す</a>'; }).join('') + '</div>';
  h += scheduleCard(f);
  if (fmtUndecided()) { h += '</div>'; $app.innerHTML = h; tick(); return; }
  if (f === 4) h += '<section class="card"><h2>この大会の決まり</h2><ul class="evr"><li><b>競技</b>シャッフルボード（SB）とコーンホール（CH）の2種競技。どちらも15点先取</li><li><b>チーム</b>4チーム、1チーム2〜3人（人数がちがう対戦もできます）</li><li><b>投げ方</b>どのチームも1エンド4投。2人は各サイドに1人ずつで4投、3人は順番に投げてエンドごとに反対サイドへ移動</li><li><b>' + STAGE_LABEL.P + '</b>全' + roundsOf('P', f) + 'ラウンド、各競技' + (roundsOf('P', f) / 2) + '試合ずつ。' + (roundsOf('P', f) === 6 ? '3チームすべてと両方の競技で対戦' : '2チームと、両方の競技で1試合ずつ対戦') + '</li>' + (noKO(f) ? '<li><b>優勝</b>決勝戦は行わず、勝ち点（勝3・分1・負0）→ 得点率差 → 直接対決の順で決めた1位が優勝</li>' : '') + '<li><b>試合の終わり</b>' + (lcMs() ? '終了' + schedCfg().lc + '分前にアラートが鳴ります。そのとき進行中のエンドが最後で、終わったら試合終了です（新しいエンドは始めません）。得点の多いチームの勝ち' : '時間切れのときは進行中のエンドを最後までやり、合計得点で決着') + '。同点は' + (noKO(f) ? '引き分け' : '予選は引き分け、決勝は1エンド追加') + '</li></ul></section>';
  var fr = finalRanking(f);
  if (fr) {
    h += '<section class="card fin-card"><h2>最終順位</h2><div class="champ"><small>優勝</small><b>' + esc(champs(fr)) + '</b></div><table class="st"><thead><tr><th></th><th class="l">チーム</th><th class="l">' + (noKO(f) ? '成績' : '決勝トーナメント') + '</th><th>' + (noKO(f) ? '勝点' : '予選') + '</th></tr></thead><tbody>' +
      fr.map(function(r){ return '<tr' + (r.rank === 1 ? ' class="q"' : '') + '><td class="rk">' + r.rank + '</td><td class="l"><span class="tl">' + r.t + '</span>' + esc(teamName(r.t)) + '</td><td class="l" style="font-size:13px">' + esc(r.ko) + '</td><td>' + (noKO(f) ? r.pre.pts : r.pre ? r.pre.rank + '位' : '') + '</td></tr>'; }).join('') + '</tbody></table></section>';
  }
  h += '<section class="card"><h2>' + PAGES.standings + '</h2>' + standingsTable(f) + '<p class="note">順位の決め方：勝ち点（勝3・分1・負0）→ 得点率差（' + (f === 4 ? '得点÷15' : 'SB・CHは得点÷15、MLは得点÷30') + '）→ 直接対決。' + (noKO(f) ? '決勝戦は行わず、1位のチームが優勝です。' : (f === 4 ? '1位と2位が決勝、3位と4位が3位決定戦' : '上位4チームが' + (direct(f) ? '決勝（1位対2位）と3位決定戦（3位対4位）' : '決勝トーナメント')) + 'へ進みます。') + '</p></section>';
  var pd = podium(f);
  if (!noKO(f)) {
  h += '<section class="card"><h2>' + (direct(f) ? '決勝・3位決定戦' : '決勝トーナメント') + '</h2>';
  if (pd.done) h += '<div class="podium"><div><small>優勝</small><b>' + esc(teamName(pd.first)) + '</b></div><div><small>準優勝</small><b>' + esc(teamName(pd.second)) + '</b></div>' + (pd.third ? '<div><small>3位</small><b>' + esc(teamName(pd.third)) + '</b></div>' : '') + '</div>';
  h += koSeries(f).map(seriesRow).join('');
  h += '<p class="note">各対戦は3試合で、先に2勝したチームの勝ち。2勝で決着したら3試合目は行いません。' + (f === 4 ? '決勝は SB → CH → SB、3位決定戦は CH → SB → CH の順です。' : '') + '</p></section>';
  }
  h += '<section class="card"><h2>対戦表と結果</h2>' + roundsList(f) + '</section></div>';
  $app.innerHTML = h; tick();
}
function roundsList(f){
  var h = '', ds = daySchedule(f);
  SCHED[f].stages.forEach(function(st){
    var n = roundsOf(st, f);
    h += '<h3>' + STAGE_LABEL[st] + '</h3>';
    for (var r = 1; r <= n; r++) {
      var rt0 = ds.stages[st] && ds.stages[st].rounds[r-1];
      h += '<div class="rd"><div class="rd-h"><span>' + (st === 'P' ? '' : STAGE_SHORT[st] + ' ') + '第' + r + 'ラウンド</span>' + (rt0 ? '<span class="rd-t">' + minStr(rt0.s) + '〜' + minStr(rt0.e) + '</span>' : '') + '</div>';
      slots(f, st, r).forEach(function(s){
        h += '<div class="rl sp-' + s.sp.k + '"><span><span class="chip">' + s.sp.name + '</span></span>';
        if (s.ex) { h += '<span class="ex">' + (s.skip ? esc(s.tie) + '　試合なし' : '体験・エキシビション') + '</span></div>'; return; }
        var m = s.m || {}, fin = m.status === 'final', live = m.status === 'live';
        var sa = num(m.sa), sb = num(m.sb);
        h += '<span class="a ' + (fin && sa > sb ? 'w' : '') + '">' + (s.tie ? '<small>' + esc(s.tie) + '</small><br>' : '') + esc(sideName(s,'a')) + '</span>';
        h += (fin || live) ? '<span class="sc">' + sa + '-' + sb + (live ? '<small> 中</small>' : '') + '</span>' : '<span class="sc pend">対</span>';
        h += '<span class="' + (fin && sb > sa ? 'w' : '') + '">' + esc(sideName(s,'b')) + '</span></div>';
      });
      if (st === 'P') { var rt = restTeams(f, r); if (rt.length) h += '<div class="rest">休み：' + rt.map(function(x){ return esc(teamName(x)); }).join('・') + '</div>'; }
      h += '</div>';
    }
  });
  return h;
}

/* ---------- projector ---------- */
var PAGES = {live:'スコア', schedule:'スケジュール', get standings(){ return noKO() ? '順位' : '予選順位'; }, bracket:'決勝トーナメント', photos:'会場の様子', teams:'チーム紹介', final:'最終順位'};
var PAGE_ORDER = ['live','schedule','standings','bracket','photos','teams','final'];
function pageOrder(){ return PAGE_ORDER.filter(function(p){ return p !== 'bracket' || !noKO(); }); }
var DEFAULT_ROT = ['live','schedule','standings','bracket','photos','final'];
function dispCfg(){
  var d = (S.config && S.config.display) || {};
  var pages = Array.isArray(d.pages) ? d.pages.filter(function(p){ return PAGES[p]; }) : DEFAULT_ROT.slice();
  if (!pages.length) pages = ['live'];
  return {mode: PAGES[d.mode] ? d.mode : 'auto', pages: pages, sec: [8,10,15,20,30].indexOf(+d.sec) >= 0 ? +d.sec : 15};
}
// 見ている人が選んだ「自動切り替え」（#display-auto）は、本部の固定表示に関係なく、見られるページを全部順に回す
function viewCfg(){
  var dc = dispCfg();
  return S.autoAll ? {mode:'auto', pages:PAGE_ORDER.slice(), sec:dc.sec} : dc;
}
function pageAvail(p, ts, f){
  if (p === 'live' || p === 'teams') return true;
  if (p === 'standings') return prelimProgress(f).done > 0 || ts.stage === 'P';
  if (p === 'bracket' && noKO(f)) return false;
  if (p === 'bracket') return !!seeds() || ts.stage === 'S' || ts.stage === 'F';
  if (p === 'photos') return S.photos.length > 0;
  if (p === 'final') return podium(f).done || !!seeds();
  if (p === 'schedule') return !podium(f).done;
  return false;
}
// 大事な場面（残り1分・タイムアップ・試合開始直後・得点更新直後）はスコア画面に固定
function forceLive(ts, now){
  if (ts.idle || ts.done) return false;
  var p = ts.phase;
  if (p.kind === 'match' && (ts.remaining <= warnMs() || ts.el < 20000)) return true;
  if (p.kind === 'interval' && ts.el < TIMEUP_SHOW) return true;
  if (S.lastPushAt && now - S.lastPushAt < 15000) return true;
  return false;
}
function currentPage(ts, now, f){
  if (S.fixedPage) return S.fixedPage;
  var dc = viewCfg();
  if (dc.mode !== 'auto') return dc.mode;
  // 大事な場面でスコアに戻すのは、自動切り替えに「スコア」を入れているときだけ
  if (dc.pages.indexOf('live') >= 0 && forceLive(ts, now)) { S.rot.page = 'live'; S.rot.since = now; return 'live'; }
  var list = dc.pages.filter(function(p){ return pageAvail(p, ts, f); });
  if (!list.length) list = ['live'];
  if (list.indexOf(S.rot.page) < 0) { S.rot.page = list[0]; S.rot.since = now; }
  var dur = ((S.rot.page === 'live' || (S.rot.page === 'photos' && S.photos[0] && S.photos[0].kind === 'video')) ? 2 : 1) * dc.sec * 1000;
  if (now - S.rot.since >= dur) { S.rot.page = list[(list.indexOf(S.rot.page) + 1) % list.length]; S.rot.since = now; }
  return S.rot.page;
}
function rotList(ts, f){
  if (S.fixedPage) return [S.fixedPage];
  var dc = viewCfg(); if (dc.mode !== 'auto') return [dc.mode];
  var l = dc.pages.filter(function(p){ return pageAvail(p, ts, f); });
  return l.length ? l : ['live'];
}
function roundStarted(f, st, r){ return slots(f, st, r).some(function(s){ return !s.ex && s.m && s.m.status; }); }
// スコア画面に出すラウンド：全試合が確定したら、すぐ次のラウンドを 0-0 で「次の対戦」として出す
function displayFocus(ts){
  var f = fmt(), st, r, mode, n;
  if (ts.idle || ts.done) {
    var a = autoRound(); st = a.st; r = a.r;
    if (roundState(f, st, r).done) mode = 'done';
    else mode = roundStarted(f, st, r) ? 'live' : 'next';
    return {mode:mode, st:st, r:r};
  }
  var p = ts.phase; st = ts.stage; n = roundsOf(st, f);
  if (p.kind === 'practice') { r = 1; mode = 'next'; }
  else if (p.kind === 'match') { r = p.round; mode = 'live'; }
  else if (ts.el < TIMEUP_SHOW && !roundState(f, st, p.prev).done) { r = p.prev; mode = 'timeup'; }
  else { r = p.round; mode = 'next'; }
  if ((mode === 'live' || mode === 'timeup') && roundState(f, st, r).done) {
    if (r < n) { r++; mode = 'next'; } else mode = 'done';
  }
  while (mode === 'next' && r < n && roundState(f, st, r).done) r++;
  return {mode:mode, st:st, r:r};
}
function dCard(s, mode){
  if (s.ex) return '<div class="dc ex sp-' + s.sp.k + '"><div class="dc-sp"><span>' + s.sp.name + '</span>' + (s.skip ? '<em class="sk">' + esc(s.tie) + '</em>' : '') + '</div><div class="dc-row">' + (s.skip ? '2勝で決着したため試合なし' : '体験・エキシビション') + '</div></div>';
  var m = s.m || {}, st = m.status || 'none', fin = st === 'final';
  var showScore = !!(s.a && s.b);
  var sa = num(m.sa), sb = num(m.sb), wa = fin && sa > sb, wb = fin && sb > sa, draw = fin && sa === sb;
  var A = s.a ? '<i>' + s.a + '</i>' + esc(teamName(s.a)) : esc(s.la);
  var B = s.b ? esc(teamName(s.b)) + '<i>' + s.b + '</i>' : esc(s.lb);
  var mark = '';
  if (fin && showScore) mark = '<b class="dc-mark' + (draw ? ' draw' : '') + '">' + (draw ? '試合終了・引き分け' : '試合終了　' + esc(teamName(wa ? s.a : s.b)) + ' の勝利') + '</b>';
  else if (st === 'live') mark = '<b class="live">途中経過' + (m.at ? '（' + hhmm(m.at) + '）' : '') + '</b>';
  function tcls(L, w, side){ return 'dc-team' + (side === 'b' ? ' b' : '') + (fin && showScore ? (w ? ' win' : (draw ? '' : ' lose')) : '') + (L ? (teamName(L).length > 7 ? ' long' : '') : ' ph'); }
  return '<div class="dc sp-' + s.sp.k + (fin && showScore && !draw ? ' fin' : '') + '"><div class="dc-sp"><span>' + s.sp.name + '</span>' + (s.tie ? '<em>' + esc(s.tie) + '</em>' : '') + '<small>' + s.sp.target + '点先取</small>' + mark + '</div>' +
    '<div class="dc-row"><div class="' + tcls(s.a, wa, 'a') + '">' + A + '</div>' +
    (showScore ? '<div class="dc-score' + (fin ? ' f' : '') + '"><span class="' + (wa ? 'win' : fin && !draw ? 'lose' : '') + '">' + sa + '</span><small>-</small><span class="' + (wb ? 'win' : fin && !draw ? 'lose' : '') + '">' + sb + '</span></div>' : '<div class="dc-vs">対</div>') +
    '<div class="' + tcls(s.b, wb, 'b') + '">' + B + '</div></div></div>';
}
function liveMain(ts, f){
  var fo = displayFocus(ts), h = '<main class="d-main"><section class="d-st">';
  var rdl = STAGE_SHORT[fo.st] + ' 第' + fo.r + 'ラウンド';
  var moving = !ts.idle && !ts.done && ts.phase && ts.phase.kind !== 'match';
  if (fo.mode === 'live' && lastCall(ts)) h += '<div class="d-head now le"><span class="d-pill le">ラストエンド</span><span class="d-rd">' + rdl + '</span><span class="sub">いまのエンドで試合終了</span></div>';
  else if (fo.mode === 'live') h += '<div class="d-head now"><span class="d-pill now">いまの対戦</span><span class="d-rd">' + rdl + '</span><span class="sub">試合中</span></div>';
  else if (fo.mode === 'timeup') h += '<div class="d-head up"><span class="d-pill up">タイムアップ</span><span class="d-rd">' + rdl + '</span><span class="sub">進行中のエンドを最後まで</span></div>';
  else if (fo.mode === 'next') h += '<div class="d-head next"><span class="d-pill next">次の対戦</span><span class="d-rd">' + rdl + '</span><span class="sub">' + (moving ? '次の競技に移動してください' : (!ts.idle && !ts.done && ts.phase && ts.phase.kind === 'match' ? '第' + ts.phase.round + 'ラウンドの時間が終わったら開始' : 'まもなく開始')) + '</span></div>';
  else h += '<div class="d-head res"><span class="d-pill res">結果</span><span class="d-rd">' + rdl + '</span><span class="sub">全試合終了</span></div>';
  slots(f, fo.st, fo.r).forEach(function(s){ h += dCard(s, fo.mode); });
  if (fo.st === 'P') { var rt = restTeams(f, fo.r); if (rt.length) h += '<div class="d-rest">休み：' + rt.map(function(x){ return esc(teamName(x)); }).join('・') + '</div>'; }
  h += '</section><aside class="d-side">';
  var showKO = (ts.stage === 'S' || ts.stage === 'F') || (ts.idle && seeds() && prelimProgress(f).done === prelimProgress(f).total);
  if (showKO) h += '<h2>' + (direct(f) ? '決勝・3位決定戦' : '決勝トーナメント') + '</h2>' + koSeries(f).map(seriesRow).join('') + '<p class="note">3試合のうち先に2勝したチームの勝ち</p>';
  else { var pg = prelimProgress(f); h += '<h2>' + PAGES.standings + ' <span class="sub">（' + pg.done + '/' + pg.total + ' 試合終了）</span></h2>' + standingsTable(f) + '<p class="note">勝ち点（勝3・分1・負0）→ 得点率差 → 直接対決　' + (noKO(f) ? '1位が優勝' : f === 4 ? '1位・2位が決勝へ' : '上位4チームが決勝へ') + '</p>'; }
  return h + '</aside></main>';
}
function finalMain(f){
  var done = podium(f).done, rows = done ? finalRanking(f) : provisionalRanking(f); if (!rows || !rows.length) return '';
  var h = '<main class="d-main frm">';
  if (done) {
    var c = rows[0], cn = champs(rows), mem = cn === teamName(c.t) ? roster(c.t) : [];
    h += '<section class="fr-champ"><div class="fr-k">優勝</div><div class="fr-n' + (cn.length > 6 ? ' long' : '') + '">' + esc(cn) + '</div>';
    if (mem.length) h += '<div class="fr-m">' + mem.map(function(m){ return esc(m.n || ''); }).filter(Boolean).join('　') + '</div>';
    h += '<div class="fr-s">' + esc(c.ko) + '</div></section>';
  } else {
    // 優勝が決まる前：決勝の対戦と勝数、決まっていなければ今の段階を出す
    var F = series(f,'F','F'), pg = prelimProgress(f);
    h += '<section class="fr-champ pend"><div class="fr-k">優勝</div>';
    if (F.teams[0] && F.teams[1]) {
      h += '<div class="fr-vs">' + [0, 1].map(function(j){ return '<div class="fr-vt"><span class="fr-vn">' + esc(teamName(F.teams[j])) + '</span><span class="fr-vw">' + F.wins[j] + '<small>勝</small></span></div>'; }).join('<div class="fr-vx">対</div>') + '</div>';
      var lg = liveGame(f, 'F', 'F');
      if (lg) h += '<div class="fr-live">いま 第' + lg.n + '試合（' + SPORTS[lg.i].name + '） <b>' + num(lg.m.sa) + ' - ' + num(lg.m.sb) + '</b></div>';
      h += '<div class="fr-s">決勝 ' + (F.played ? F.played + '/3 試合終了' : lg ? '対戦中' : '試合前') + '　先に2勝で優勝</div>';
    } else {
      h += '<div class="fr-n">未定</div><div class="fr-s">' + (seeds() ? '準決勝の結果を待っています' : STAGE_LABEL.P + ' ' + pg.done + '/' + pg.total + ' 試合終了') + '</div>';
    }
    h += '</section>';
  }
  h += '<section class="fr-tb n' + rows.length + '"><h2>最終順位' + (done ? '' : ' <span class="sub">（途中経過）</span>') + '</h2><table class="frt"><colgroup><col style="width:10%"><col style="width:36%"><col style="width:22%"><col style="width:10%"><col style="width:9%"><col style="width:13%"></colgroup><thead><tr><th>順位</th><th class="l">チーム</th><th class="l">' + (noKO(f) ? '成績' : '決勝トーナメント') + '</th><th>' + (noKO(f) ? '試合' : '予選') + '</th><th>勝点</th><th>得点率差</th></tr></thead><tbody>';
  rows.forEach(function(r){
    var p = r.pre || {};
    var rng = typeof r.rank === 'string';
    h += '<tr class="' + (done ? 'r' + r.rank : rng ? 'rr' : '') + '"><td class="rk' + (rng ? ' rng' : '') + '">' + r.rank + (rng ? '' : '<small>位</small>') + '</td><td class="l"><span class="tl">' + r.t + '</span>' + esc(teamName(r.t)) + '</td><td class="l ko">' + esc(r.ko) + '</td><td>' + (noKO(f) ? p.pl : (p.rank || '') + '位') + '</td><td>' + (p.pts != null ? p.pts : '') + '</td><td>' + (p.diff != null ? (p.diff >= 0 ? '+' : '') + p.diff.toFixed(2) : '') + '</td></tr>';
  });
  return h + '</tbody></table>' + (done ? '' : unsetNote(f)) + '</section></main>';
}
// 予選の対戦結果表（行のチームから見た得点）
function crossTable(f){
  var L = SCHED[f].teams.split(''), idx = {};
  SCHED[f].P.forEach(function(rd, ri){ rd.forEach(function(pr, i){ (idx[pr] = idx[pr] || []).push({r:ri+1, i:i, rev:false}); var rv = pr[1] + pr[0]; (idx[rv] = idx[rv] || []).push({r:ri+1, i:i, rev:true}); }); });
  var h = '<table class="xt"><thead><tr><th></th>' + L.map(function(y){ return '<th><span class="tl">' + y + '</span></th>'; }).join('') + '</tr></thead><tbody>';
  L.forEach(function(x){
    h += '<tr><th class="l"><span class="tl">' + x + '</span>' + esc(teamName(x)) + '</th>';
    L.forEach(function(y){
      if (x === y) { h += '<td class="self"></td>'; return; }
      var gs = idx[x + y]; if (!gs) { h += '<td class="none">—</td>'; return; }
      var cs = gs.map(function(g){
        var m = getM(mkey(f,'P',g.r,g.i)) || {}, st = m.status, sp = SPORTS[g.i].k;
        var my = g.rev ? num(m.sb) : num(m.sa), op = g.rev ? num(m.sa) : num(m.sb);
        if (st === 'final') { var rc = my > op ? 'w' : my < op ? 'l' : 'd'; return {c:rc, h:'<div class="cl"><b class="mk">' + (rc === 'w' ? '◯' : rc === 'l' ? '×' : '△') + '</b><span class="mt"><small class="sp-' + sp + '">' + sp + '</small><span class="sc">' + my + '-' + op + '</span></span></div>'}; }
        if (st === 'live') return {c:'lv', h:'<div class="cl"><b class="mk lvm">途中</b><span class="mt"><small class="sp-' + sp + '">' + sp + '</small><span class="sc">' + my + '-' + op + '</span></span></div>'};
        return {c:'pd', h:'<small class="sp-' + sp + '">' + sp + '</small>R' + g.r};
      });
      // 同じ相手と2試合あるとき（4チーム）は、1つのマスに2試合を並べる
      if (cs.length === 1) h += '<td class="' + cs[0].c + '">' + cs[0].h + '</td>';
      else h += '<td class="two">' + cs.map(function(c){ return '<div class="tw ' + c.c + '">' + c.h + '</div>'; }).join('') + '</td>';
    });
    h += '</tr>';
  });
  return h + '</tbody></table>';
}
function standingsMain(f){
  var pg = prelimProgress(f);
  return '<main class="d-main stp n' + SCHED[f].teams.length + '"><section class="d-side big"><h2>' + PAGES.standings + ' <span class="sub">（' + pg.done + '/' + pg.total + ' 試合終了）</span></h2>' + standingsTable(f) + unsetNote(f) + '<p class="note">勝ち点（勝3・分1・負0）→ 得点率差 → 直接対決　' + (noKO(f) ? '1位が優勝' : (f === 4 ? '1位・2位が決勝、3位・4位が3位決定戦' : '上位4チームが' + (direct(f) ? '決勝・3位決定戦' : '決勝トーナメント')) + 'へ') + '</p></section>' +
    '<section class="d-side"><h2>対戦結果表 <span class="sub">（行のチームから見た得点）</span></h2>' + crossTable(f) + '<p class="note"><b class="lgm w">◯</b>勝ち　<b class="lgm l">×</b>負け　<b class="lgm d">△</b>引き分け　R＝予定のラウンド</p></section></main>';
}
function tieGames(f, st, tie){
  var g = [];
  for (var r = 1; r <= 3; r++) koOf(f)[st][r-1].forEach(function(tc, i){ if (tc === tie) g.push({r:r, i:i, m:getM(mkey(f, st, r, i))}); });
  return g;
}
function seriesBox(f, st, s, extra){
  var ready = s.teams[0] && s.teams[1];
  function nm(j){ return s.teams[j] ? esc(teamName(s.teams[j])) : '<span class="ph">' + esc(s.labels[j]) + '</span>'; }
  var games = tieGames(f, st, s.tie);
  var h = '<div class="bx' + (s.done ? ' done' : '') + '"><div class="bx-h">' + esc(s.label) + (extra ? '<b>' + extra + '</b>' : '') + '</div>';
  [0,1].forEach(function(j){
    var w = s.winner && s.winner === s.teams[j], l = s.done && s.winner && !w;
    h += '<div class="bx-t' + (w ? ' w' : '') + (l ? ' l' : '') + '"><div class="nm">' + (s.teams[j] ? '<span class="tl">' + s.teams[j] + '</span>' : '') + nm(j) + '</div><div class="wn">' + (ready && s.played ? s.wins[j] : '') + '</div></div>';
  });
  h += '<div class="bx-g">' + games.map(function(g){
    var m = g.m || {}, sp = SPORTS[g.i];
    var sc = (ready && m.status) ? num(m.sa) + '-' + num(m.sb) + (m.status === 'live' ? '<em>途中</em>' : '') : 'R' + g.r;
    return '<span class="sp-' + sp.k + '"><i>' + sp.k + '</i>' + sc + '</span>';
  }).join('') + '</div></div>';
  return h;
}
// 決勝トーナメントの1対戦を、スコアボード（行＝チーム、列＝3試合）で表示
function seriesBoard(f, st, s, fo, winTag, past){
  var ready = !!(s.teams[0] && s.teams[1]);
  var games = tieGames(f, st, s.tie);
  var curR = (fo && fo.st === st && !s.done) ? fo.r : null;
  var curMode = fo ? fo.mode : '';
  var anyLive = games.some(function(g){ return g.m && g.m.status === 'live'; });
  var playingNow = ready && !s.done && (anyLive || (curR && (curMode === 'live' || curMode === 'timeup') && games.some(function(g){ return g.r === curR; })));
  var tag, tcls;
  if (s.done && s.winner) { tag = st === 'S' ? '終了' : winTag + '　' + esc(teamName(s.winner)); tcls = 'win'; }
  else if (playingNow) { tag = '対戦中'; tcls = 'live'; }
  else if (s.played) { tag = s.played + '/3 試合終了'; tcls = ''; }
  else { tag = ready ? '試合前' : '未定'; tcls = 'pre'; }
  var h = '<div class="sbd' + (playingNow ? ' now' : '') + (s.done ? ' done' : '') + (past ? ' past' : '') + '">';
  h += '<table class="sbt"><thead><tr><th class="tm"><div class="sbd-h"><b>' + esc(s.label) + '</b><span class="tg ' + tcls + '">' + tag + '</span></div></th>';
  games.forEach(function(g){
    var m = g.m || {}, sp = SPORTS[g.i], isCur = ready && ((g.r === curR) || m.status === 'live') && m.status !== 'final';
    var lab = isCur ? (curMode === 'next' && m.status !== 'live' ? '<em class="nx">次の試合</em>' : '<em>対戦中</em>') : (s.done && !m.status ? '<span>試合なし</span>' : '<span>第' + g.r + 'R</span>');
    h += '<th class="g' + (isCur ? ' cur' : '') + ' sp-' + sp.k + '"><i>' + sp.k + '</i>' + lab + '</th>';
  });
  h += '<th class="wn">勝数</th></tr></thead><tbody>';
  [0, 1].forEach(function(j){
    var L = s.teams[j], w = s.winner && s.winner === L, l = s.done && s.winner && !w;
    h += '<tr class="' + (w ? 'w' : '') + (l ? ' l' : '') + '"><td class="tm">' + (L ? '<span class="tl">' + L + '</span>' + esc(teamName(L)) : '<span class="ph">' + esc(s.labels[j]) + '</span>') + (w && st === 'S' ? '<small class="up">勝ち上がり</small>' : '') + '</td>';
    games.forEach(function(g){
      var m = g.m || {}, st2 = m.status, isCur = ready && ((g.r === curR) || st2 === 'live') && st2 !== 'final';
      var v = j ? num(m.sb) : num(m.sa), o = j ? num(m.sa) : num(m.sb), c, txt;
      if (!ready) { c = 'pend'; txt = ''; }
      else if (st2 === 'final') { c = v > o ? 'gw' : v < o ? 'gl' : 'gd'; txt = v; }
      else if (st2 === 'live') { c = 'live'; txt = v; }
      else if (s.done) { c = 'pend skip'; txt = ''; }
      else if (isCur) { c = 'live zero'; txt = 0; }
      else { c = 'pend'; txt = '—'; }
      h += '<td class="g ' + c + (isCur ? ' cur' : '') + '">' + txt + '</td>';
    });
    h += '<td class="wn">' + (ready ? s.wins[j] : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function bracketMain(f){
  var ts = tstate(), fo = displayFocus(ts), h = '<main class="d-main brm">';
  var F = series(f,'F','F'), T = series(f,'F','T');
  if (direct(f)) {
    h += '<div class="br6">' + seriesBoard(f,'F',F,fo,'優勝') + seriesBoard(f,'F',T,fo,'3位') + '</div>';
  } else {
    var S1 = series(f,'S','S1'), S2 = series(f,'S','S2'), semisPast = S1.done && S2.done;
    h += '<div class="br8"><div class="col"><div class="colh">準決勝</div>' + seriesBoard(f,'S',S1,fo,'勝ち上がり',semisPast) + seriesBoard(f,'S',S2,fo,'勝ち上がり',semisPast) + '</div>' +
      '<div class="col"><div class="colh">決勝・3位決定戦</div>' + seriesBoard(f,'F',F,fo,'優勝') + seriesBoard(f,'F',T,fo,'3位') + '</div></div>';
  }
  h += '<p class="note brn">各対戦は' + (f === 4 ? 'SB・CHで' : ' SB・CH・ML の') + '3試合（左から試合の順）。先に2勝したチームの勝ちで、決着したら3試合目は行いません。<span class="lgk"><i class="k1"></i>勝った試合　<i class="k2"></i>対戦中</span></p>';
  return h + '</main>';
}
function mediaTag(x, big){
  if (x.kind === 'video') return big ? '<video src="' + esc(x.src) + '" autoplay muted loop playsinline></video>' : '<video src="' + esc(x.src) + '#t=0.5" muted playsinline preload="metadata"></video>';
  return '<img src="' + x.src + '" alt="' + (big ? '会場の様子' : '') + '">';
}
function photosMain(){
  var ph = S.photos;
  if (!ph.length) return '<main class="d-main"><div class="d-msg">会場の写真・動画はまだありません</div></main>';
  var h = '<main class="d-main php"><figure class="ph-big">' + mediaTag(ph[0], true) + '<figcaption>会場の様子　' + hhmm(ph[0].at) + '</figcaption></figure>';
  if (ph.length > 1) h += '<div class="ph-side">' + ph.slice(1, 4).map(function(x){ return '<figure>' + mediaTag(x, false) + '<figcaption>' + (x.kind === 'video' ? '動画 ' : '') + hhmm(x.at) + '</figcaption></figure>'; }).join('') + '</div>';
  return h + '</main>';
}
function roster(L){ var r = S.config && S.config.roster && S.config.roster[L]; return Array.isArray(r) ? r.filter(function(x){ return x && (x.n || x.a || x.t); }) : []; }
function teamsMain(f){
  var L = SCHED[f].teams.split(''), cols = L.length <= 4 ? 2 : L.length <= 6 ? 3 : 4;
  return '<main class="d-main tmp"><div class="tg-grid c' + cols + '">' + L.map(function(x){
    var mem = roster(x);
    return '<div class="tc"><div class="tc-h"><span class="tl">' + x + '</span><b>' + esc(teamName(x)) + '</b></div>' +
      (mem.length ? '<ul>' + mem.map(function(m){ return '<li><span class="n">' + esc(m.n || '') + '</span><span class="a">' + esc(m.a || '') + '</span><span class="t">' + esc(m.t || '') + '</span></li>'; }).join('') + '</ul>' : '<p class="tc-e">メンバー未登録</p>') + '</div>';
  }).join('') + '</div></main>';
}
// 当日スケジュール：左に予選の対戦表（時刻つき）、右に当日の流れ
function scheduleMain(f, ts){
  if (fmtUndecided()) return '<main class="d-main scg"><section class="d-side"><h2>当日スケジュール（目安） <span class="sub">参加チーム数によって終わりの時刻が変わります</span></h2>' + guideTable([6,7,8], 'gdd') + '<p class="note">対戦の組み合わせは、チーム数が決まりしだいお知らせします</p></section></main>';
  var ds = daySchedule(f), c = ds.cfg, P = ds.stages.P, rest = SCHED[f].teams.length % 2 === 1;
  var running = !ts.idle && !ts.done, curSt = running ? ts.stage : null, curR = null;
  if (running && ts.phase) curR = ts.phase.kind === 'practice' ? 0 : ts.phase.round;  // インターバル中は次のラウンド
  var order = SCHED[f].stages, curIdx = curSt ? order.indexOf(curSt) : (ts.done ? order.indexOf(ts.stage) + 0.5 : -1);
  var day = isEventDay(), d0 = new Date(), nowMin = d0.getHours() * 60 + d0.getMinutes();
  function stCls(st, r){
    var i = order.indexOf(st);
    if (curIdx > i) return ' is-past';
    if (curSt === st) { if (r == null) return ' is-now'; return r === curR ? ' is-now' : (r < curR ? ' is-past' : ''); }
    return '';
  }
  function clockCls(it){
    if (curSt || !day || it.e == null) return '';
    return (nowMin >= it.s && nowMin < it.e) ? ' is-now' : (nowMin >= it.e ? ' is-past' : '');
  }
  var h = '<main class="d-main scp' + (P.rounds.length > 6 ? ' many' : '') + '"><section class="d-side sc-l"><h2>' + STAGE_LABEL.P + 'の対戦スケジュール <span class="sub">各ラウンドの前にインターバル' + c.iv + '分（移動・練習）</span></h2>';
  h += '<table class="sct' + (rest ? ' rest' : '') + ' n' + P.rounds.length + '"><thead><tr><th class="tm">時間</th>' + sportsOf(f).map(function(sp){ return '<th class="sp-' + sp.k + '"><span><b class="fl">' + sp.name + '</b><b class="sh">' + {SB:'シャッフル', CH:'コーンホール', ML:'モルック'}[sp.k] + '</b></span></th>'; }).join('') + (rest ? '<th class="rs">休み</th>' : '') + '</tr></thead><tbody>';
  if (P.practice) h += '<tr class="pr' + stCls('P', 0) + '"><td class="tm">' + minStr(P.practice.s) + '–' + minStr(P.practice.e) + '</td><td class="lb" colspan="' + (sportsOf(f).length + (rest ? 1 : 0)) + '">練習（' + c.pr + '分）　自分たちの最初の競技の場所で</td></tr>';
  P.rounds.forEach(function(rd){
    h += '<tr class="rd' + stCls('P', rd.r) + '"><td class="tm"><b>第' + rd.r + 'ラウンド</b>' + minStr(rd.s) + '–' + minStr(rd.e) + '</td>';
    slots(f, 'P', rd.r).forEach(function(sl){ h += '<td class="mu sp-' + sl.sp.k + '"><div><i>' + sl.a + '</i>' + esc(teamName(sl.a)) + '</div><div><i>' + sl.b + '</i>' + esc(teamName(sl.b)) + '</div></td>'; });
    if (rest) h += '<td class="rs">' + restTeams(f, rd.r).map(function(L){ return '<div><i>' + L + '</i>' + esc(teamName(L)) + '</div>'; }).join('') + '</td>';
    h += '</tr>';
  });
  h += '</tbody></table></section>';
  h += '<section class="d-side sc-r"><h2>当日の流れ</h2><ul class="flw">';
  ds.items.forEach(function(it){
    if (it.k === 'end') return;
    if (it.k === 'award') { h += '<li class="award' + clockCls(it) + '"><span class="t">' + minStr(it.s) + '<small>–' + minStr(it.e) + '</small></span><span class="l">' + it.label + '<small>' + minStr(it.e) + ' 解散</small></span></li>'; return; }
    if (it.k !== 'stage') { h += '<li class="' + it.k + clockCls(it) + '"><span class="t">' + minStr(it.s) + '<small>–' + minStr(it.e) + '</small></span><span class="l">' + it.label + '</span></li>'; return; }
    if (it.st === 'P') { h += '<li class="stg' + stCls('P') + '"><span class="t">' + minStr(it.s) + '<small>–' + minStr(it.e) + '</small></span><span class="l">' + STAGE_LABEL.P + '（全' + it.rounds.length + 'ラウンド）<small>' + (it.practice ? '練習' + c.pr + '分のあと ' : '') + '第1ラウンド ' + minStr(it.rounds[0].s) + '</small></span></li>'; return; }
    h += '<li class="stg' + stCls(it.st) + '"><span class="t">' + minStr(it.s) + '<small>–' + minStr(it.e) + '</small></span><span class="l">' + it.label + '</span></li>';
    it.rounds.forEach(function(rd){
      h += '<li class="kr' + stCls(it.st, rd.r) + '"><span class="t">' + minStr(rd.s) + '</span><span class="l"><b>第' + rd.r + 'ラウンド</b>' + koOf(f)[it.st][rd.r - 1].map(function(tc, i){ return '<em class="sp-' + SPORTS[i].k + '">' + (tc === 'X' ? '体験' : TIE_LABEL[tc]) + '</em>'; }).join('') + '</span></li>';
    });
  });
  h += '</ul><p class="note">' + (noKO(f) ? '決勝戦は行わず、' + STAGE_LABEL.P + 'の1位が優勝' : '決勝トーナメントの各対戦は、3試合のうち先に2勝したチームの勝ち') + '</p></section></main>';
  return h;
}
function renderDisplay(force){
  var f = fmt(), now = Date.now(), ts = tstate(now), pt = phaseText(ts), fo = displayFocus(ts);
  var page = currentPage(ts, now, f), pd = podium(f);
  if (page === 'bracket' && noKO(f)) page = 'standings';
  if ((ts.idle || (ts.done && noKO(f))) && pd.done) pt = {stage:'全試合終了', phase:'大会終了', cls:'done'};
  var sig = [ts.stage, ts.idx, ts.done, ts.paused, lastCall(ts), fo.mode, f, S.soundOn, page, page === 'schedule' ? Math.floor(now / 60000) : '', isMobileView(), S.canWrite, (page === 'standings' || page === 'final') ? unsetSig(f, ts) : ''].join('|');
  if (!force && sig === S.dispSig) return;
  S.dispSig = sig;
  // スケジュールのページは、スマホでは上下に並べて縦にスクロールできるようにする
  $app.classList.toggle('d-scroll', page === 'schedule');
  var fabMode = isMobileView() && S.canWrite !== true;
  var h = '<div class="d-wrap pg-' + page + (fabMode ? ' has-fab' : '') + '">';
  h += '<header class="d-top"><div><div class="d-league">豊浦マイナースポーツリーグ</div><div class="d-title">' + esc(title()) + '</div></div>';
  h += '<div class="d-status"><div class="d-stage">' + esc(pt.stage || 'まもなく開始') + '</div><span class="d-phase ' + pt.cls + '">' + pt.phase + '</span></div>';
  h += '<div class="d-timer ' + pt.cls + '" data-tick="dtimer">--:--</div></header>';
  h += '<div class="d-prog ' + pt.cls + '" data-tick="dprogw"><i data-tick="dprog"></i></div>';
  if (page === 'final' || (page === 'live' && pd.done && (ts.idle || ts.done))) h += finalMain(f) || liveMain(ts, f);
  else if (page === 'live') h += liveMain(ts, f);
  else if (page === 'standings') h += standingsMain(f);
  else if (page === 'bracket') h += bracketMain(f);
  else if (page === 'photos') h += photosMain();
  else if (page === 'schedule') h += scheduleMain(f, ts);
  else h += teamsMain(f);
  var rl = rotList(ts, f);
  h += '<footer class="d-foot"><div class="pgs">' + rl.map(function(p){ return '<span class="' + (p === page ? 'on' : '') + '">' + PAGES[p] + '</span>'; }).join('') + '</div><div class="nx" data-tick="dnext">' + footNext(ts, now) + '</div><div class="clk" data-tick="clock"></div></footer>';
  h += '</div>';
  // スマホで管理者でない人が見ているときは、音・全画面のボタンは出さず、動かせる丸い「メニュー」ボタンだけにする
  if (fabMode) h += '<a href="#" class="d-fab" id="dfab" aria-label="メニュー" style="' + fabStyle() + '"><span>☰</span>メニュー</a>';
  else h += '<div class="d-tools' + (S.soundOn ? '' : ' need') + '" id="dtools">' + (S.soundOn ? '' : '<button class="hl" data-act="sound">音を有効にする</button>') + '<button data-act="fs">全画面</button><a href="#">メニュー</a></div>';
  if (S.noDb || (S.offline && !S.confirmed)) h += '<div class="d-note">' + (S.noDb ? 'データに接続できません' : '通信を確認しています…') + '</div>';
  $app.innerHTML = h;
  tick();
}
function footNext(ts, now){
  var f = fmt(), nm = nextMatch(ts, now);
  if (!nm) {
    if (ts.idle) return podium(f).done ? 'すべての試合が終了しました' : 'まもなく開始します';
    if (ts.done && noKO(f)) return podium(f).done ? 'すべての試合が終了しました' : '対抗戦終了　結果発表をお待ちください';
    if (ts.done && ts.stage === 'P') return '予選終了　集計・決勝進出チームの発表をお待ちください';
    if (ts.done && ts.stage === 'S') return '準決勝終了　まもなく決勝・3位決定戦';
    if (ts.done) return 'すべての試合が終了しました';
    return '';
  }
  var parts = slots(f, ts.stage, nm.round).map(function(s){ return s.sp.k + ' ' + (s.ex ? '体験' : esc(sideName(s,'a')) + ' 対 ' + esc(sideName(s,'b'))); });
  return '次 第' + nm.round + 'ラウンド（' + hhmm(nm.at) + '）　<b>' + parts.join('　／　') + '</b>';
}

/* ---------- score input ---------- */
// そのラウンドの入力できる試合（対戦チームが決まっている試合）が、すべて確定しているか
function roundState(f, st, r){
  var playable = 0, fin = 0;
  slots(f, st, r).forEach(function(s){ if (s.ex || !(s.a && s.b)) return; playable++; if (s.m && s.m.status === 'final') fin++; });
  return {playable:playable, done: playable > 0 && fin === playable};
}
function stageOpen(f, st){
  for (var r = 1; r <= roundsOf(st, f); r++) { var rs = roundState(f, st, r); if (rs.playable && !rs.done) return true; }
  return false;
}
// 試合の時間が終わったのに、結果が確定していない試合（確定漏れ）
//  タイマーが動いているとき：もう終わったラウンド。止まっているとき：途中経過のままの試合と、あとのラウンドに得点がある試合
function unsettled(f, ts){
  var stages = SCHED[f].stages, out = [], all = [];
  stages.forEach(function(st, si){
    for (var r = 1; r <= roundsOf(st, f); r++) slots(f, st, r).forEach(function(s){
      if (!s.ex && s.a && s.b) all.push({si:si, st:st, r:r, s:s, status:(s.m && s.m.status) || ''});
    });
  });
  var cs = ts.idle ? -1 : stages.indexOf(ts.stage), cr = ts.done ? 99 : ts.phase ? ts.phase.round : 0;
  function later(g){ return all.some(function(x){ return x.status && (x.si > g.si || (x.si === g.si && x.r > g.r)); }); }
  all.forEach(function(g){
    if (g.status === 'final') return;
    var past = ts.idle ? (g.status === 'live' || later(g)) : (g.si < cs || (g.si === cs && g.r < cr));
    if (past) out.push(g);
  });
  return out;
}
function unsetName(g){ return STAGE_SHORT[g.st] + ' 第' + g.r + 'ラウンド ' + g.s.sp.name; }
function unsetSig(f, ts){ return unsettled(f, ts).map(function(g){ var c = curVal(g.s.k); return g.s.k + g.status + c.sa + '-' + c.sb + (S.draft[g.s.k] ? 'd' : ''); }).join(','); }
// 本部・得点入力の画面の上に出す警告。入力中の欄を消さないよう、中身だけを tick() で書き換える
function unsetInner(f, ts){
  var l = unsettled(f, ts); if (!l.length) return '';
  return '<div class="unset" role="alert"><b class="ut">結果が未確定の試合：' + l.length + '試合</b><span class="un">確定するまで順位に入りません。</span>' + l.map(function(g){
    var k = g.s.k, c = curVal(k), has = g.status || S.draft[k];
    return '<div class="ug"><div class="ui"><small>' + unsetName(g) + '</small><strong>' + esc(teamName(g.s.a)) + ' ' + (has ? c.sa + ' - ' + c.sb : '（得点なし）') + ' ' + esc(teamName(g.s.b)) + '</strong></div><div class="ub">' +
      (has ? '<button class="btn sm pri" data-act="ufix" data-k="' + k + '" data-sc="' + c.sa + '-' + c.sb + '">この得点で確定</button>' : '') + '<button class="btn sm" data-act="ugo" data-v="' + g.st + g.r + '">' + (has ? '得点を直す' : '得点を入れる') + '</button></div></div>';
  }).join('') + '</div>';
}
function unsetBox(){ return '<div class="unset-w" data-tick="unset"></div>'; }
// 順位・最終順位の画面に出す注意書き
function unsetNote(f, ts){
  var l = unsettled(f, ts || tstate()); if (!l.length) return '';
  return '<p class="unote"><b>結果の確定待ち ' + l.length + '試合</b>' + l.slice(0, 2).map(function(g){ var m = g.s.m || {}; return '<span>第' + g.r + 'ラウンド ' + g.s.sp.k + '　' + esc(teamName(g.s.a)) + ' ' + (g.status ? num(m.sa) + '-' + num(m.sb) : '対') + ' ' + esc(teamName(g.s.b)) + '</span>'; }).join('') + (l.length > 2 ? '<span>ほか ' + (l.length - 2) + '試合</span>' : '') + '<span>確定すると順位に入ります</span></p>';
}
async function settle(k){
  if (await writeMatch(k, 'final')) toast('結果を確定しました');
  render();
}
function autoRound(){
  var ts = tstate(), f = fmt(), stages = SCHED[f].stages, st, r, n;
  if (!ts.idle && !ts.done) {
    st = ts.stage; var p = ts.phase;
    r = (p.kind === 'interval' && ts.el < TIMEUP_SHOW) ? p.prev : p.round;
  } else {
    // タイマーが動いていないときは、まだ確定していない試合がある段階を選ぶ
    st = null;
    for (var j = 0; j < stages.length; j++) { if (stageOpen(f, stages[j])) { st = stages[j]; break; } }
    if (!st) st = ts.done ? ts.stage : stages[0];
    r = 1;
  }
  n = roundsOf(st, f);
  // 確定済みのラウンドは飛ばして、次のラウンドの対戦を出す
  while (r < n && roundState(f, st, r).done) r++;
  return {st:st, r:r};
}
function scoreSel(){
  var f = fmt();
  if (S.scoreSel !== 'auto') { var mm = /^([PSF])(\d+)$/.exec(S.scoreSel); if (mm && SCHED[f].stages.indexOf(mm[1]) >= 0 && +mm[2] <= roundsOf(mm[1], f)) return {st:mm[1], r:+mm[2]}; }
  return autoRound();
}
function scoreSig(){ var f = fmt(), sel = scoreSel(); return f + sel.st + sel.r + '|' + slots(f, sel.st, sel.r).map(function(x){ return (x.ex ? 'x' : '') + (x.a || '') + (x.b || ''); }).join(','); }
function scorePanel(){
  var f = fmt(), sel = scoreSel(), h = '';
  S.scoreSig = scoreSig();
  h += '<label class="f" for="rsel">入力するラウンド</label><select id="rsel"><option value="auto"' + (S.scoreSel === 'auto' ? ' selected' : '') + '>自動（いまのラウンド）：' + STAGE_SHORT[sel.st] + ' 第' + sel.r + 'ラウンド</option>';
  SCHED[f].stages.forEach(function(st){ for (var r = 1; r <= roundsOf(st, f); r++) { var v = st + r; h += '<option value="' + v + '"' + (S.scoreSel === v ? ' selected' : '') + '>' + STAGE_SHORT[st] + ' 第' + r + 'ラウンド</option>'; } });
  h += '</select>';
  slots(f, sel.st, sel.r).forEach(function(s){
    var m = s.m || {}, st = m.status || 'none', d = !!S.draft[s.k];
    h += '<div class="sc-card sp-' + s.sp.k + (st === 'final' ? ' final' : '') + (d ? ' dirty' : '') + '" data-key="' + s.k + '" data-i="' + s.i + '">';
    h += '<div class="sc-head"><span class="chip">' + s.sp.name + '</span>' + (s.tie ? '<span class="tie">' + esc(s.tie) + '</span>' : '') + '<span class="note" style="margin:0">' + s.sp.target + '点先取</span>';
    if (s.ex) { h += '</div><div class="sc-ex">' + (s.skip ? esc(s.tie) + '：2勝で決着したため、この試合は行いません' : '体験・エキシビション（入力はありません）') + '</div></div>'; return; }
    h += '<span class="stt ' + (d ? 'dirty' : st) + '">' + (d ? '未反映' : st === 'final' ? '確定済み' : st === 'live' ? '試合中' : '未入力') + '</span></div>';
    if (!(s.a && s.b)) { h += '<div class="sc-ex">' + esc(s.la) + ' 対 ' + esc(s.lb) + '（対戦チームが決まると入力できます）</div></div>'; return; }
    var c = curVal(s.k);
    ['a','b'].forEach(function(side){
      h += '<div class="sc-row"><div class="nm"><span class="tl">' + s[side] + '</span>' + esc(teamName(s[side])) + '</div>' +
        '<button data-act="dec" data-side="' + side + '" aria-label="1点減らす">−</button>' +
        '<input type="number" inputmode="numeric" min="0" data-side="' + side + '" value="' + c['s' + side] + '"' + (st === 'final' ? ' readonly' : '') + ' aria-label="' + esc(teamName(s[side])) + 'の得点">' +
        '<button data-act="inc" data-side="' + side + '" aria-label="1点増やす">＋</button></div>';
    });
    h += '<div class="sc-foot"><span class="tg">' + (m.at ? hhmm(m.at) + ' に反映済み' : 'まだ画面に出ていません') + '</span><span class="row"><button class="btn sm" data-act="discard"' + (d ? '' : ' hidden') + '>入力を取り消す</button>' + (st === 'final'
      ? '<button class="btn sm" data-act="reopen">修正する</button>'
      : '<button class="btn sm" data-act="final">結果を確定</button>') + '</span></div></div>';
  });
  if (sel.st === 'P') { var rt = restTeams(f, sel.r); if (rt.length) h += '<p class="note">休み：' + rt.map(function(x){ return esc(teamName(x)); }).join('・') + '</p>'; }
  var n = draftKeys().length;
  h += '<div class="pushbar' + (n ? ' on' : '') + '"><button class="btn big' + (n ? ' pri' : '') + '" data-act="push">' + (n ? '更新して画面に反映（' + n + '試合）' : '更新して画面に反映') + '</button></div>';
  h += '<p class="note">途中経過は数字を直してから「更新」を押すと、プロジェクタにまとめて出ます。試合が終わったら「結果を確定」で順位表に反映されます。' + (lcMs() ? '終了' + schedCfg().lc + '分前のアラートのとき進行中だったエンド' : '時間切れのときは、進行中のエンド') + (f === 4 ? '' : '（モルックは1巡）') + 'を最後までやった時点の得点で確定してください。</p>';
  return h;
}
function renderScore(){
  var ts = tstate(), pt = phaseText(ts);
  var h = '<div class="pg"><header class="pg-h"><a class="back" href="#">← メニュー</a><div class="lg">得点入力</div><h1>' + esc(title()) + '</h1>';
  h += '<div class="now"><span class="badge ' + pt.cls + '">' + pt.phase + '</span><span>' + esc(pt.stage) + '</span><b data-tick="remain"></b></div></header>';
  h += notices() + unsetBox() + '<div class="card" style="padding:12px 14px">' + scorePanel() + '</div><section class="card"><h2>会場の様子（写真）</h2>' + photoPanel(false) + '</section></div>';
  $app.innerHTML = h; tick();
}

/* ---------- admin ---------- */
// 本部：当日スケジュールの設定（「保存」でチーム名などと一緒に保存）
function schedForm(f){
  var c = schedCfg(), ds = daySchedule(f), h = '<h3 class="sch-h">当日スケジュール</h3><div class="sch">';
  function tm(k){ var v = toMin(fd('sc-' + k, minStr(c[k]))); return '<input type="time" step="300" data-fd="sc-' + k + '" value="' + timeVal(v != null ? v : c[k]) + '">'; }
  function mn(k){ return '<span class="mn"><input type="number" inputmode="numeric" min="' + SCHED_LIM[k][0] + '" max="' + SCHED_LIM[k][1] + '" data-fd="sc-' + k + '" value="' + esc(fd('sc-' + k, String(c[k]))) + '">分</span>'; }
  h += '<label>受付</label><div class="rg">' + tm('rs') + '<span>〜</span>' + tm('re') + '</div>';
  h += '<label>大会開始あいさつ・ルール説明</label><div class="rg">' + tm('os') + '<span>〜</span>' + tm('oe') + '</div>';
  h += '<label>' + (noKO(f) ? '練習（第1ラウンドの前）' : '練習（予選・準決勝・決勝の最初）') + '</label>' + mn('pr');
  h += '<label>試合</label>' + mn('mt');
  h += '<label>ラストエンドの合図（終了の何分前・0分でなし）</label>' + mn('lc');
  h += '<label>インターバル（移動・練習）</label>' + mn('iv');
  h += '<label>' + STAGE_LABEL.P + '後の集計・結果発表</label>' + mn('an');
  h += '<label>昼食休憩（0分でなし）</label>' + mn('lu');
  h += '<label>' + (noKO(f) ? '表彰式までの準備' : '次の段階までの準備') + '</label>' + mn('pp');
  h += '<label>表彰式・閉会</label>' + mn('aw');
  h += '</div>';
  var parts = ds.items.filter(function(it){ return it.k === 'stage' || it.k === 'lunch' || it.k === 'award' || it.k === 'end'; }).map(function(it){
    if (it.k === 'end') return '解散 ' + minStr(it.s);
    return (it.k === 'stage' ? STAGE_SHORT[it.st] : it.k === 'lunch' ? '昼食' : '表彰') + ' ' + minStr(it.s) + '–' + minStr(it.e);
  });
  if (fmtUndecided()) h += '<p class="note">保存している設定での時刻（目安）：</p><div class="gd-wrap">' + guideTable([6,7,8], 'gd') + '</div>';
  else h += '<p class="note">保存している設定での時刻：' + parts.join(' → ') + '</p>';
  h += '<p class="note">' + STAGE_LABEL.P + 'は「大会開始あいさつ・ルール説明」が終わる時刻から始まります。「保存」を押すと、プロジェクタの「スケジュール」ページの時刻と組み合わせが作り直されます。練習・試合・インターバルの分数は本部のタイマーにも使います（大会中に変えると、動いているタイマーの残り時間も変わります）。</p>';
  return h;
}
/* ---------- 試合報告用紙（A4に4試合分） ---------- */
// 1試合分。s が null なら、何も入っていない予備の用紙
function slipHtml(f, st, r, s, time){
  var ko = st && st !== 'P';
  function rawName(L){ var n = S.config && S.config.teams && S.config.teams[L]; return (n && String(n).trim()) || ''; }
  function team(side){
    var L = s && s[side], n = L ? rawName(L) : '', mem = L ? roster(L).map(function(m){ return m.n; }).filter(Boolean) : [];
    var len = n.length, fs = len <= 6 ? '' : len <= 10 ? ' m' : ' s';
    return '<div class="sl-t"><div class="sl-n">' + (L ? '<span class="sl-l">' + L + '</span>' : '') + '<div class="sl-nm">' + (n ? '<b class="' + fs + '">' + esc(n) + '</b>' : '<i>' + (s && !L ? esc(s['l' + side]) : 'チーム名') + '</i>') +
      (mem.length ? '<small>' + mem.map(esc).join('・') + '</small>' : '') + '</div></div><div class="sl-s"><small>得点</small></div></div>';
  }
  function short(side){ var L = s && s[side], n = L ? rawName(L) || 'チーム' + L : ''; return n ? '<span class="nm' + (n.length > 6 ? ' s' : '') + '">' + esc(n) + '</span>' : '<span class="e"></span>'; }
  var h = '<section class="slip' + (s ? ' sp-' + s.sp.k : '') + '"><div class="sl-h"><span>' + esc(title()) + '</span><b>試合報告用紙</b></div>';
  h += '<div class="sl-r"><strong>' + (s ? (ko ? esc(s.tie) + ' ' : '') + '第' + r + (ko ? '試合' : 'ラウンド') : '第<u></u>ラウンド') + '</strong><span>' + (time || '') + '</span></div>';
  h += '<div class="sl-g">' + (s ? '<b>' + s.sp.name + '</b><span>' + s.sp.target + '点先取</span>' : '<span class="pick">シャッフルボード ・ コーンホール' + (f === 4 ? '' : ' ・ モルック') + '</span>') + '</div>';
  h += team('a') + team('b');
  h += '<div class="sl-w"><small>勝ったチームを○で囲む</small><div>' + short('a') + short('b') + (ko ? '' : '<span class="dr">引き分け</span>') + '</div></div>';
  h += '<div class="sl-c"><div><small>確認サイン' + (s && s.a ? '<br>' + short('a') : '') + '</small></div><div><small>確認サイン' + (s && s.b ? '<br>' + short('b') : '') + '</small></div></div>';
  h += '<div class="sl-f"><span>両チームで確認して、本部へ渡してください</span><span class="ck">本部 入力済<i></i></span></div></section>';
  return h;
}
function renderPrint(){
  var f = fmt(), stages = SCHED[f].stages, ds = daySchedule(f), sel = S.prSel || 'P', mm = /^([PSF])(\d*)$/.exec(sel), slips = [];
  if (sel !== 'blank' && (!mm || stages.indexOf(mm[1]) < 0 || +mm[2] > roundsOf(mm[1], f))) { sel = 'P'; mm = ['P', 'P', '']; }
  if (sel === 'blank') for (var b = 0; b < 4; b++) slips.push(slipHtml(f, null, 0, null, ''));
  else for (var r = 1; r <= roundsOf(mm[1], f); r++) {
    if (mm[2] && +mm[2] !== r) continue;
    var rd = ds.stages[mm[1]].rounds[r - 1];
    slots(f, mm[1], r).forEach(function(s){ if (!s.ex) slips.push(slipHtml(f, mm[1], r, s, minStr(rd.s) + '〜' + minStr(rd.e))); });
  }
  function opt(v, l){ return '<option value="' + v + '"' + (sel === v ? ' selected' : '') + '>' + l + '</option>'; }
  var noName = SCHED[f].teams.split('').filter(function(L){ var n = S.config && S.config.teams && S.config.teams[L]; return !(n && String(n).trim()); });
  var pages = Math.ceil(slips.length / 4);
  // 余白なしの指定は、この画面を開いている間だけ効かせる
  var h = '<style>@page{size:A4 portrait;margin:0}</style><div class="pg pr-c"><header class="pg-h"><a class="back" href="' + (S.canWrite === true ? '#admin' : '#') + '">← ' + (S.canWrite === true ? '本部' : 'メニュー') + '</a><div class="lg">印刷</div><h1>試合報告用紙</h1></header>' + notices();
  if (fmtUndecided()) h += '<div class="banner">チーム数がまだ決まっていません。本部でチーム数を選んでから印刷してください（いまは' + f + 'チームの組み合わせです）。</div>';
  else if (sel !== 'blank' && noName.length) h += '<div class="banner">チーム名が入っていないチームがあります（' + noName.join('・') + '）。このまま印刷すると、手書きの欄になります。</div>';
  h += '<section class="card"><label class="f" for="psel">印刷する試合</label><select id="psel">';
  stages.forEach(function(st){
    h += opt(st, STAGE_LABEL[st] + '：全ラウンド');
    for (var r2 = 1; r2 <= roundsOf(st, f); r2++) h += opt(st + r2, STAGE_LABEL[st] + '：第' + r2 + 'ラウンドだけ');
  });
  h += opt('blank', '予備（何も入っていない用紙 4枚）') + '</select>';
  h += '<div class="row" style="margin-top:12px"><button class="btn pri" data-act="print"' + (slips.length ? '' : ' disabled') + '>印刷する（A4 ' + pages + '枚・' + slips.length + '試合分）</button></div>';
  h += '<p class="note">A4・縦・倍率100%で印刷し、点線で4つに切り分けてください。1枚がハガキより少し大きいA6サイズになります。</p></section></div>';
  h += '<div class="pps">';
  for (var p = 0; p < slips.length; p += 4) h += '<div class="pp">' + slips.slice(p, p + 4).join('') + '</div>';
  $app.innerHTML = h + '</div>';
}
function renderAdmin(){
  var f = fmt(), ts = tstate(), pt = phaseText(ts), cfg = S.config || {}, h = '';
  h += '<div class="pg"><header class="pg-h"><a class="back" href="#">← メニュー</a><div class="lg">本部</div><h1>' + esc(title()) + '</h1></header>';
  h += notices();
  // timer
  h += unsetBox();
  h += '<section class="card"><h2>タイマー</h2><div class="tp"><div class="big" data-tick="atimer">--:--</div><div class="inf"><span class="badge ' + pt.cls + '">' + pt.phase + '</span> ' + esc(pt.stage) + '<div class="note" data-tick="anext"></div></div></div>';
  h += '<div class="ctl">';
  SCHED[f].stages.forEach(function(st){ h += '<button class="btn' + (ts.stage === st ? '' : ' pri') + '" data-act="tstart" data-st="' + st + '">' + STAGE_SHORT[st] + 'をスタート</button>'; });
  var running = !ts.idle && !ts.done;
  if (running) {
    h += '<button class="btn" data-act="tpause">' + (ts.paused ? '再開' : '一時停止') + '</button>';
    h += '<button class="btn" data-act="tadd" data-ms="60000">＋1分</button><button class="btn" data-act="tadd" data-ms="-60000">−1分</button>';
    h += '<button class="btn" data-act="tnext">次へ進む</button>';
  }
  if (!ts.idle) h += '<button class="btn danger" data-act="tstop">タイマーを止める（最初に戻る）</button>';
  h += '</div>';
  // 好きな区切り（どの段階の、どの練習・試合・インターバルか）からやり直せる
  var dm = schedCfg(), selSt = ts.idle ? null : ts.stage, selI = ts.idx != null ? ts.idx : 0;
  h += '<label class="f" for="jsel" style="margin-top:14px">区切りを選んでやり直す</label><div class="jrow"><select id="jsel">';
  SCHED[f].stages.forEach(function(st){
    h += '<optgroup label="' + STAGE_LABEL[st] + '">';
    phases(st, f).forEach(function(p, i){
      var lb = p.kind === 'practice' ? '練習（' + dm.pr + '分）' : p.kind === 'match' ? '第' + p.round + 'ラウンド 試合開始（' + dm.mt + '分）' : '第' + p.round + 'ラウンド前 インターバル（' + dm.iv + '分）';
      var on = selSt ? (st === selSt && i === selI) : (st === SCHED[f].stages[0] && i === 0);
      h += '<option value="' + st + ':' + i + '"' + (on ? ' selected' : '') + '>' + STAGE_SHORT[st] + '　' + lb + '</option>';
    });
    h += '</optgroup>';
  });
  h += '</select><button class="btn pri" data-act="tjump">ここから始める</button><button class="btn" data-act="tjump" data-wait="1">ここで待つ（一時停止）</button></div>';
  var dn = schedCfg();
  h += '<p class="note">スタートを押すと「練習' + dn.pr + '分 → 試合' + dn.mt + '分 → インターバル' + dn.iv + '分 …」を自動で進めます（分数は下の「大会の設定」の当日スケジュールで変えられます）。「スタート」を押し直すと、その段階の最初からやり直しになります。途中からやり直すときは「区切りを選んでやり直す」で、' + (noKO(f) ? '第3ラウンドの試合開始など' : '予選の練習・決勝の第1ラウンド試合開始など') + '好きな区切りを選んでください。「ここで待つ」はその区切りの残り時間を満タンにして一時停止し、「再開」で動き出します。</p></section>';
  h += '<section class="card" id="score-sec"><h2>得点の入力（途中経過・結果）</h2>' + scorePanel() + '</section>';
  var dc = dispCfg();
  h += '<section class="card"><h2>プロジェクタの表示</h2><label class="f">表示のしかた</label><div class="seg wrap"><button data-act="dmode" data-m="auto" class="' + (dc.mode === 'auto' ? 'on' : '') + '">自動で切り替え</button>' + pageOrder().map(function(p){ return '<button data-act="dmode" data-m="' + p + '" class="' + (dc.mode === p ? 'on' : '') + '">' + PAGES[p] + 'に固定</button>'; }).join('') + '</div>';
  h += '<label class="f" style="margin-top:12px">自動切り替えで映すページ（この順番で回ります）</label><div class="row">' + pageOrder().map(function(p){ var on = dc.pages.indexOf(p) >= 0; return '<button class="btn sm chk' + (on ? ' on' : '') + '" data-act="dpage" data-p="' + p + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + PAGES[p] + '</button>'; }).join('') + '</div>';
  h += '<label class="f" style="margin-top:12px">1ページの表示時間（スコアはこの2倍）</label><div class="seg">' + [8,10,15,20,30].map(function(n){ return '<button data-act="dsec" data-n="' + n + '" class="' + (dc.sec === n ? 'on' : '') + '">' + n + '秒</button>'; }).join('') + '</div>';
  h += '<p class="note">自動切り替えに「スコア」を入れているときは、試合開始直後・' + (lcMs() ? 'ラストエンド' : '残り1分') + '・タイムアップ・得点を更新した直後に、自動でスコアのページに戻ります。決勝トーナメントは進出チームを確定してから、会場の様子は写真があるときだけ映ります。</p></section>';
  h += '<section class="card"><h2>会場の様子（写真）</h2>' + photoPanel(true) + '</section>';
  // knockout seeds
  var pg = prelimProgress(f), st = standings(f), sd = seeds();
  if (!noKO(f)) {
  h += '<section class="card"><h2>決勝進出チームの確定</h2>';
  h += '<p class="note" style="margin-top:0">予選の結果：' + pg.done + '/' + pg.total + ' 試合が確定</p>';
  h += '<div class="row" style="margin:8px 0">' + st.slice(0,4).map(function(r, i){ return '<span class="badge">' + (i+1) + '位 ' + esc(teamName(r.t)) + '</span>'; }).join('') + '</div>';
  if (sd) h += '<p class="note">確定済み：' + sd.map(function(x, i){ return (i+1) + '位 ' + esc(teamName(x)); }).join('　') + '</p>';
  h += '<div class="row"><button class="btn pri" data-act="seed">この順位で確定</button>' + (sd ? '<button class="btn" data-act="unseed">確定を取り消す</button>' : '') + '</div>';
  h += '<p class="note">確定すると、' + (direct(f) ? '決勝・3位決定戦' : '準決勝') + 'の対戦カードに名前が入ります。同点で順位がつかないときは、話し合いやじゃんけんで決めてから、ここで確定してください。</p></section>';
  }
  // settings + team intro
  h += '<section class="card"><h2>大会の設定・チーム紹介</h2><label class="f" for="ttl">大会名</label><input type="text" id="ttl" data-fd="title" value="' + esc(fd('title', cfg.title || DEFAULT_TITLE)) + '">';
  var und = fmtUndecided();
  h += '<label class="f" style="margin-top:12px">チーム数</label><div class="seg"><button data-act="fmt" data-n="0" class="' + (und ? 'on' : '') + '">未定</button>' + [4,6,7,8].map(function(n){ return '<button data-act="fmt" data-n="' + n + '" class="' + (!und && f === n ? 'on' : '') + '">' + n + 'チーム' + (n === 4 ? '（2種競技）' : '') + '</button>'; }).join('') + '</div>';
  if (!und && f === 4) h += '<label class="f" style="margin-top:12px">決勝戦</label><div class="seg wrap"><button data-act="ko" data-n="0" class="' + (noKO(f) ? 'on' : '') + '">なし（対抗戦の1位が優勝）</button><button data-act="ko" data-n="1" class="' + (noKO(f) ? '' : 'on') + '">あり（決勝・3位決定戦）</button></div><label class="f" style="margin-top:12px">' + STAGE_LABEL.P + 'のラウンド数</label><div class="seg wrap">' + [[4,'4ラウンド（各競技2試合ずつ）'],[6,'6ラウンド（総当たり・各競技3試合ずつ）']].map(function(x){ return '<button data-act="p4" data-n="' + x[0] + '" class="' + (p4Rounds() === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div><p class="note">4ラウンドは、2チームと両方の競技で1試合ずつ対戦します（1チームとは当たりません）。6ラウンドは、3チームすべてと両方の競技で対戦します。1〜4ラウンドの組み合わせは同じなので、4ラウンド終わってから6に増やすこともできます' + (noKO(f) ? '' : '（決勝進出チームの確定は取り消されます）') + '。</p>';
  if (und) h += '<p class="note">チーム数が未定の間は、大会ページとプロジェクタのスケジュールに 6・7・8チームの目安を並べて出します。決まったらチーム数を選んでください（チーム名の入力欄はそのチーム数になります）。</p>';
  h += schedForm(f);
  h += '<p class="note">チーム名とメンバー（' + (f === 4 ? '2〜3人' : '4人まで') + '）を入れて「保存」を押すと、チーム紹介ページに出ます。年代と市町は空欄でもかまいません。</p><div class="te-grid">';
  SCHED[f].teams.split('').forEach(function(L){
    var r = (cfg.roster && cfg.roster[L]) || [];
    h += '<div class="te"><div class="te-h"><span class="tl">' + L + '</span><input type="text" data-fd="tn-' + L + '" value="' + esc(fd('tn-' + L, (cfg.teams && cfg.teams[L]) || '')) + '" placeholder="チーム' + L + ' のチーム名" aria-label="チーム' + L + 'のチーム名"></div>';
    for (var j = 0; j < 4; j++) {
      var m = r[j] || {};
      h += '<div class="te-m"><input type="text" data-fd="mn-' + L + j + '" value="' + esc(fd('mn-' + L + j, m.n || '')) + '" placeholder="メンバー' + (j+1) + ' 名前" aria-label="メンバー' + (j+1) + 'の名前">' +
        '<select data-fd="ma-' + L + j + '" aria-label="年代">' + AGES.map(function(a){ var v = fd('ma-' + L + j, m.a || ''); return '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + (a || '年代') + '</option>'; }).join('') + '</select>' +
        '<input type="text" data-fd="mt-' + L + j + '" value="' + esc(fd('mt-' + L + j, m.t || '')) + '" placeholder="市町" aria-label="市町"></div>';
    }
    h += '</div>';
  });
  h += '</div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="savecfg">保存</button>' + (Object.keys(S.fd).length ? '<span class="note" style="margin:0">保存していない変更があります</span>' : '') + '<a class="btn" href="#print">試合報告用紙を印刷</a></div><p class="note">試合報告用紙には、保存したチーム名とメンバーが入ります。A4用紙1枚に4試合分です。</p></section>';
  // test / reset
  h += '<section class="card"><h2>テスト・リセット</h2><p class="note" style="margin-top:0">「' + STAGE_LABEL.P + 'に仮の結果を入れる」は本番前の動作確認用です。空欄のチーム名・メンバー（名前・年代・市町）にも仮の内容を入れます（入力済みのところはそのまま）。「結果だけ消す」は得点と決勝進出チームの確定だけを消し、チーム名・メンバー・写真などは残します。「すべてのデータを消す」を押すと、得点・決勝進出チームの確定・タイマー・会場の様子（写真と動画）・大会の設定とチーム紹介・プロジェクタの表示設定をすべて消して、最初の状態に戻します。</p><div class="row" style="margin-top:8px"><button class="btn" data-act="demo">' + STAGE_LABEL.P + 'に仮の結果を入れる</button>';
  if (S.clearArm) h += '<button class="btn danger on" data-act="clear">本当にすべて消す（元に戻せません）</button><button class="btn" data-act="clearno">やめる</button>';
  else if (S.clearResArm) h += '<button class="btn danger on" data-act="clearres">本当に結果を消す（元に戻せません）</button><button class="btn" data-act="clearno">やめる</button>';
  else h += '<button class="btn danger" data-act="clearres">結果だけ消す</button><button class="btn danger" data-act="clear">すべてのデータを消す</button>';
  h += '</div></section></div>';
  $app.innerHTML = h; tick();
}
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
// 動作確認用の仮のチーム名・メンバー（空欄のところだけ埋める。入力済みのチーム名やメンバーは消さない）
var DEMO_TEAMS = ['ホタテ団（仮）', 'いちご組（仮）', '噴火湾ブルー（仮）', '礼文華ファイターズ（仮）', '大岸わんぱく団（仮）', '有珠山クラブ（仮）', '洞爺湖スマイル（仮）', '虻田ドルフィンズ（仮）'];
var DEMO_FAM = ['佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '佐々木', '山口', '松本', '井上'];
var DEMO_GIV = ['健', '花子', '翔太', '美咲', '大輔', '陽子', '拓也', '真由美', '誠', '由美', '浩二', '恵', '直樹', '和子', '亮', '明美'];
var DEMO_TOWN = ['豊浦町', '洞爺湖町', '伊達市', '室蘭市', '登別市', '壮瞥町', '苫小牧市', '札幌市'];
var DEMO_SIZE = [4, 3, 4, 2, 4, 3, 4, 4];
function demoConfig(f){
  var cfg = S.config || {}, teams = {}, roster = {}, L0;
  for (L0 in (cfg.teams || {})) teams[L0] = cfg.teams[L0];
  for (L0 in (cfg.roster || {})) roster[L0] = cfg.roster[L0];
  SCHED[f].teams.split('').forEach(function(L, ti){
    if (!String(teams[L] || '').trim()) teams[L] = DEMO_TEAMS[ti % DEMO_TEAMS.length];
    var old = Array.isArray(roster[L]) ? roster[L] : [], arr = [];
    for (var j = 0; j < 4; j++) {
      var o = old[j] || {}, k = ti * 4 + j, fill = j < (f === 4 ? [3, 2, 3, 2][ti] : DEMO_SIZE[ti % DEMO_SIZE.length]);
      arr.push({
        n: o.n || (fill ? DEMO_FAM[(k * 5) % DEMO_FAM.length] + ' ' + DEMO_GIV[(k * 3 + ti) % DEMO_GIV.length] : ''),
        a: o.a || (fill ? AGES[2 + (k * 7) % 6] : ''),
        t: o.t || (fill ? DEMO_TOWN[(k + ti) % DEMO_TOWN.length] : '')
      });
    }
    roster[L] = arr;
  });
  return {teams:teams, roster:roster};
}
async function fillDemo(){
  if (!canWrite()) return;
  var f = fmt(), n = 0;
  toast('仮のチームと結果を書き込んでいます…');
  // チーム数が未定なら、いまのチーム数に決める（予選の結果を出すため）
  var patch = demoConfig(f); if (fmtUndecided()) patch.fmtFixed = true;
  try { await saveConfig(patch); } catch(e){ writeErr(e); return; }
  for (var ri = 0; ri < SCHED[f].P.length; ri++) {
    for (var i = 0; i < sportsOf(f).length; i++) {
      var k = mkey(f,'P',ri+1,i), tg = SPORTS[i].target, win = Math.random() < 0.5;
      var lose = Math.floor(Math.random() * (tg - 2));
      var d = {sa: win ? tg : lose, sb: win ? lose : tg, status:'final', at:Date.now()};
      try { await S.db.doc('matches/' + k).set(d); n++; } catch(e){ writeErr(e); return; }
      await sleep(120);
    }
  }
  toast(SCHED[f].teams.length + 'チームの仮のチーム名・メンバーと、' + n + ' 試合ぶんの仮の結果を入れました');
}
// すべてのデータを消して最初の状態に戻す（得点・決勝進出の確定・タイマー・写真と動画・大会の設定とチーム紹介・表示設定）
async function delWithRetry(path){
  for (var t = 0; t < 4; t++) {
    try { await S.db.doc(path).delete(); return true; }
    catch(e){ if (e && (e.code === 'resource_exhausted' || e.code === 'unavailable')) await sleep(1200 * (t + 1)); else { writeErr(e); return null; } }
  }
  return false;
}
async function collectionIds(c, fallback){
  try { var qs = await S.db.collection(c).get(); return qs.docs.map(function(d){ return d.id; }); } catch(e){ return fallback; }
}
// 得点と決勝進出チームの確定だけを消す（チーム名・メンバー・写真・表示設定・タイマーは残す）
async function clearResults(){
  if (!canWrite()) return;
  S.draft = {};
  toast('結果を消しています…');
  var failed = 0, ids = await collectionIds('matches', Object.keys(S.matches));
  for (var j = 0; j < ids.length; j++) {
    var r = await delWithRetry('matches/' + ids[j]);
    if (r === null) return;
    if (!r) failed++;
    await sleep(150);
  }
  if (seeds()) await saveConfig({seeds:null});
  var left = 0;
  try { left = (await S.db.collection('matches').get()).size; } catch(e){}
  S.matches = {}; S.scoreSel = 'auto'; S.dispSig = null;
  toast(left || failed ? '消しきれなかった結果が ' + (left || failed) + ' 件あります。もう一度「結果だけ消す」を押してください' : ids.length + ' 件の結果を消しました（決勝進出チームの確定も取り消しました）');
  render();
}
async function clearAll(){
  if (!canWrite()) return;
  // 画面に残っている「未反映」の入力も捨てる（あとで「更新」を押して記録が戻らないように）
  S.draft = {}; S.fd = {};
  toast('すべてのデータを消しています…');
  var failed = 0, cols = [['matches', Object.keys(S.matches)], ['photos', S.photos.map(function(x){ return x.id; })]];
  for (var c = 0; c < cols.length; c++) {
    var ids = await collectionIds(cols[c][0], cols[c][1]);
    for (var j = 0; j < ids.length; j++) {
      var r = await delWithRetry(cols[c][0] + '/' + ids[j]);
      if (r === null) return;
      if (!r) failed++;
      await sleep(150);
    }
  }
  // 動画のファイル本体も消す
  if (S.assets) {
    try {
      var al = await S.assets.list(), list = (al && al.assets) || [];
      for (var a = 0; a < list.length; a++) { try { await S.assets.delete(list[a].id); } catch(e){ failed++; } await sleep(150); }
    } catch(e){}
  }
  var paths = ['event/timer', 'event/config'];
  for (var p = 0; p < paths.length; p++) { var r2 = await delWithRetry(paths[p]); if (r2 === null) return; if (!r2) failed++; }
  var left = 0;
  try {
    left += (await S.db.collection('matches').get()).size;
    left += (await S.db.collection('photos').get()).size;
    if ((await S.db.doc('event/config').get()).exists) left++;
    if ((await S.db.doc('event/timer').get()).exists) left++;
  } catch(e){}
  S.matches = {}; S.photos = []; S.config = null; S.timer = null; S.scoreSel = 'auto'; S.dispSig = null;
  toast(left || failed ? '消しきれなかったデータが ' + (left || failed) + ' 件あります。もう一度「すべてのデータを消す」を押してください' : 'すべてのデータを消して、最初の状態に戻しました');
  render();
}

/* ---------- photos ---------- */
function photoPanel(admin){
  var busy = S.upBusy;
  var h = '<div class="row"><label class="btn pri up' + (busy ? ' busy' : '') + '">' + (busy ? esc(S.upMsg || '送信中…') : '写真を撮って送る') + '<input type="file" accept="image/*" capture="environment" data-act-file="photo" hidden></label>';
  if (S.assets) h += '<label class="btn up' + (busy ? ' busy' : '') + '">動画を送る（50MBまで）<input type="file" accept="video/*" data-act-file="video" hidden></label>';
  h += '</div>';
  h += '<p class="note">送った写真・動画は、プロジェクタの「会場の様子」に新しい順で出ます。動画は音なしでくり返し再生します。20MBを超える動画や、パソコンで再生できない形式の動画は、このスマホの中で軽くしてから送ります（動画の長さと同じくらい時間がかかります。終わるまでこの画面を開いたままにしてください）。長い動画は最初の60秒だけ使います。写真は最新' + MAX_PHOTOS + '枚まで保存し、古いものから自動で消えます。現在 <span data-photocount>' + S.photos.length + '</span> 件。</p>';
  if (!S.assets && S.db) h += '<p class="note">動画を送るには、管理者としてログインしてください。</p>';
  if (admin && S.photos.length) h += '<div class="ph-list">' + S.photos.map(function(x){ return '<figure>' + mediaTag(x, false) + '<figcaption>' + (x.kind === 'video' ? '動画 ' : '') + hhmm(x.at) + '<button class="btn sm" data-act="delphoto" data-id="' + esc(x.id) + '">消す</button></figcaption></figure>'; }).join('') + '</div>';
  return h;
}
function loadImage(file){ return new Promise(function(res, rej){ var u = URL.createObjectURL(file), img = new Image(); img.onload = function(){ URL.revokeObjectURL(u); res(img); }; img.onerror = function(){ URL.revokeObjectURL(u); rej(new Error('img')); }; img.src = u; }); }
async function compressImage(file){
  var img = await loadImage(file), max = 1600, q = 0.78, data = '';
  for (var k = 0; k < 7; k++) {
    var sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    data = c.toDataURL('image/jpeg', q);
    if (data.length < 220000) return data;
    max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.06);
  }
  return data.length < 250000 ? data : null;
}
async function uploadPhoto(file){
  if (!canWrite() || S.upBusy) return;
  S.upBusy = true; render();
  try {
    var data = await compressImage(file);
    if (!data) throw new Error('size');
    if (!S.assets) throw new Error('noassets');
    var blob = await (await fetch(data)).blob();
    var a = await S.assets.upload(blob);
    await S.db.doc('photos/p' + Date.now()).set({kind:'image', asset:a.id, url:a.url, at:Date.now()});
    toast('写真を送りました');
    var old = S.photos.filter(function(x){ return x.kind === 'image'; }).slice(MAX_PHOTOS - 1);
    for (var j = 0; j < old.length; j++) {
      try { await S.db.doc('photos/' + old[j].id).delete(); if (old[j].asset) await S.assets.delete(old[j].asset); } catch(e){}
    }
  } catch(e){ if (e && e.code) writeErr(e); else toast('写真を読み込めませんでした'); }
  S.upBusy = false; render();
}
// 動画を軽くする：スマホの中で再生しながら、小さい画面サイズで録画し直す（音は使わない）
var VIDEO_MAX_IN = 50 * 1024 * 1024, VIDEO_MAX_UP = 45 * 1024 * 1024, VIDEO_MAX_SEC = 60;
function recMime(){
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return null;
  var c = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported(c[i])) return c[i];
  return null;
}
async function shrinkVideo(file, onProg){
  var mime = recMime(); if (!mime) throw new Error('norec');
  var url = URL.createObjectURL(file), v = document.createElement('video');
  v.src = url; v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    await new Promise(function(res, rej){ v.onloadedmetadata = res; v.onerror = function(){ rej(new Error('meta')); }; });
    var dur = Math.min(isFinite(v.duration) && v.duration > 0 ? v.duration : VIDEO_MAX_SEC, VIDEO_MAX_SEC);
    var sc = Math.min(1, 1280 / Math.max(v.videoWidth || 1280, v.videoHeight || 720));
    var w = Math.max(2, Math.round((v.videoWidth || 1280) * sc / 2) * 2), hgt = Math.max(2, Math.round((v.videoHeight || 720) * sc / 2) * 2);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = hgt;
    var ctx = cv.getContext('2d');
    if (!cv.captureStream) throw new Error('norec');
    var bps = Math.max(700000, Math.min(4000000, Math.floor(VIDEO_MAX_UP * 8 * 0.85 / dur)));
    var rec = new MediaRecorder(cv.captureStream(30), {mimeType:mime, videoBitsPerSecond:bps}), chunks = [];
    rec.ondataavailable = function(e){ if (e.data && e.data.size) chunks.push(e.data); };
    var stopped = new Promise(function(res){ rec.onstop = res; });
    ctx.drawImage(v, 0, 0, w, hgt);
    rec.start(1000);
    await v.play();
    await new Promise(function(res){
      var last = -1, idle = 0;
      (function draw(){
        ctx.drawImage(v, 0, 0, w, hgt);
        onProg(Math.min(1, v.currentTime / dur));
        if (v.currentTime === last) idle++; else { idle = 0; last = v.currentTime; }
        if (v.ended || v.currentTime >= dur || idle > 600) return res();
        requestAnimationFrame(draw);
      })();
    });
    v.pause(); rec.stop(); await stopped;
    return new Blob(chunks, {type: mime.split(';')[0]});
  } finally { URL.revokeObjectURL(url); }
}
async function uploadVideo(file){
  if (!canWrite() || S.upBusy) return;
  if (!S.assets) { toast('動画を送るには、管理者としてログインしてください'); return; }
  if (file.size > VIDEO_MAX_IN) { toast('50MBまでの動画を選んでください（いまは ' + Math.round(file.size / 1048576) + 'MB）'); return; }
  S.upBusy = true; S.upMsg = '動画を準備中…'; render();
  var blob = null;
  try {
    blob = await shrinkVideo(file, function(p){
      var m = '動画を軽くしています ' + Math.round(p * 100) + '%';
      if (m !== S.upMsg) { S.upMsg = m; $app.querySelectorAll('label.up.busy').forEach(function(l){ if (l.firstChild && l.firstChild.nodeType === 3) l.firstChild.nodeValue = m; }); }
    });
    if (!blob || blob.size < 1000 || blob.size > VIDEO_MAX_UP + 1048576) blob = null;
  } catch(e){ blob = null; }
  if (!blob) {
    if (file.size <= VIDEO_MAX_UP) blob = file;
    else { S.upBusy = false; S.upMsg = ''; toast('このスマホでは動画を軽くできませんでした。もう少し短い動画を選んでください'); render(); return; }
  }
  S.upMsg = '動画を送信中…'; render();
  try {
    var a = await S.assets.upload(blob);
    await S.db.doc('photos/v' + Date.now()).set({kind:'video', asset:a.id, url:a.url, at:Date.now()});
    toast('動画を送りました（' + (Math.round(a.sizeBytes / 104857.6) / 10) + 'MB）');
  } catch(e){ if (e && e.code) writeErr(e); else toast('動画を送れませんでした。通信を確認してください'); }
  S.upBusy = false; S.upMsg = ''; render();
}
function saveDisplay(patch){
  var d = {}, cur = (S.config && S.config.display) || {}, p;
  for (p in cur) d[p] = cur[p];
  for (p in patch) d[p] = patch[p];
  return saveConfig({display:d});
}

/* ---------- timer actions ---------- */
function tStart(st){ setTimer({stage:st, startedAt:Date.now(), pausedAt:null, pausedTotal:0, startPhase:0, adj:{}}); }
function tPause(){
  var t = S.timer; if (!t || !t.stage) return;
  var now = Date.now(), o = {stage:t.stage, startedAt:t.startedAt, pausedTotal:num(t.pausedTotal), startPhase:t.startPhase||0, adj:t.adj||{}};
  if (t.pausedAt) { o.pausedTotal += now - t.pausedAt; o.pausedAt = null; } else o.pausedAt = now;
  setTimer(o);
}
function tAdd(ms){
  var ts = tstate(); if (ts.idx == null) return;
  var t = S.timer, adj = {}; for (var p in (t.adj||{})) adj[p] = t.adj[p];
  var nr = Math.max(0, ts.remaining + ms);
  adj[ts.idx] = num(adj[ts.idx]) + (nr - ts.remaining);
  setTimer({stage:t.stage, startedAt:t.startedAt, pausedAt:t.pausedAt||null, pausedTotal:num(t.pausedTotal), startPhase:t.startPhase||0, adj:adj});
}
// 選んだ段階・区切りの最初から始める（wait なら一時停止した状態で待つ）
function tJump(st, i, wait){
  if (!st || SCHED[fmt()].stages.indexOf(st) < 0) return;
  var n = phases(st, fmt()).length; i = Math.max(0, Math.min(n - 1, i | 0));
  var now = Date.now();
  setTimer({stage:st, startedAt:now, pausedAt: wait ? now : null, pausedTotal:0, startPhase:i, adj:{}});
}

/* ---------- ticking ---------- */
function tick(){
  var now = Date.now(), ts = tstate(now);
  var rem = ts.idx != null ? mmss(ts.remaining) : '00:00';
  var els = $app.querySelectorAll('[data-tick]');
  for (var j = 0; j < els.length; j++) {
    var e = els[j], k = e.getAttribute('data-tick');
    if (k === 'remain') e.textContent = ts.idx != null ? '残り ' + rem : '';
    else if (k === 'dtimer' || k === 'atimer') {
      e.textContent = rem;
      if (k === 'dtimer' || k === 'atimer') e.classList.toggle('last', !!(ts.phase && ts.phase.kind === 'match' && !ts.paused && ts.remaining <= warnMs()));
    }
    else if (k === 'dprogw') e.classList.toggle('last', !!(ts.phase && ts.phase.kind === 'match' && !ts.paused && ts.remaining <= warnMs()));
    else if (k === 'dprog') e.style.width = ts.idx != null ? Math.min(100, ts.el / ts.dur * 100).toFixed(2) + '%' : (ts.done ? '100%' : '0%');
    else if (k === 'unset') { var uf = fmt(), us = uf + '|' + unsetSig(uf, ts); if (e.getAttribute('data-v') !== us) { e.setAttribute('data-v', us); e.innerHTML = unsetInner(uf, ts); } }
    else if (k === 'clock') e.textContent = hhmm(now);
    else if (k === 'dnext') { var nx = footNext(ts, now); if (e.getAttribute('data-v') !== nx) { e.setAttribute('data-v', nx); e.innerHTML = nx; } }
    else if (k === 'anext') { var nm = nextMatch(ts, now); e.textContent = nm ? '次の試合開始：第' + nm.round + 'ラウンド ' + hhmm(nm.at) + ' 予定' : ''; }
  }
  if (S.view === 'display') {
    renderDisplay(false);
    var sig = ts.idx != null ? ts.stage + ':' + ts.idx : (ts.done ? 'done' : 'idle');
    var kind = ts.phase ? ts.phase.kind : (ts.done ? 'done' : 'idle');
    if (S.lastSig != null && sig !== S.lastSig && !ts.paused) {
      if (kind === 'match') beep('start');
      else if (S.lastKind === 'match' && (kind === 'interval' || kind === 'done')) beep('end');
    }
    if (kind === 'match' && !ts.paused && S.lastRemain != null && S.lastSig === sig && S.lastRemain > warnMs() && ts.remaining <= warnMs()) beep(lcMs() ? 'last' : 'warn');
    S.lastSig = sig; S.lastKind = kind; S.lastRemain = ts.remaining;
  }
}

/* ---------- events ---------- */
$app.addEventListener('click', function(ev){
  var b = ev.target.closest('[data-act]'); if (!b) return;
  var act = b.getAttribute('data-act'), card = b.closest('.sc-card');
  if (act === 'sound') return enableSound();
  if (act === 'fs') { try { var p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(function(){ toast('全画面にできませんでした。ブラウザの全画面（F11など）をお使いください'); }); } catch(e){ toast('全画面にできませんでした'); } return; }
  if (act === 'ufix') { if (!canWrite()) { toast('閲覧のみのため操作できません'); return; } var uk = b.getAttribute('data-k'), uc = curVal(uk); if (b.getAttribute('data-sc') !== uc.sa + '-' + uc.sb) { tick(); toast('得点が変わりました。確かめてからもう一度押してください'); return; } b.disabled = true; settle(uk); return; }
  if (act === 'ugo') { S.scoreSel = b.getAttribute('data-v'); render(); var sr = document.getElementById('rsel'); if (sr && sr.scrollIntoView) sr.scrollIntoView({block:'center'}); return; }
  if (act === 'print') { window.print(); return; }
  if (act === 'push') { if (!canWrite()) { toast('閲覧のみのため操作できません'); return; } pushDrafts(); return; }
  if (card) {
    var k = card.getAttribute('data-key'), i = +card.getAttribute('data-i'), side = b.getAttribute('data-side');
    if (!canWrite()) { toast('閲覧のみのため入力できません'); return; }
    if (act === 'inc' || act === 'dec') {
      var v = editDraft(k, side, curVal(k)['s' + side] + (act === 'inc' ? 1 : -1), i);
      var inp = card.querySelector('input[data-side="' + side + '"]'); if (inp) inp.value = v;
      updateDirtyUI();
    }
    else if (act === 'final') setStatus(k, 'final');
    else if (act === 'reopen') setStatus(k, 'live');
    else if (act === 'discard') { delete S.draft[k]; render(); }
    return;
  }
  if (!canWrite() && ['tstart','tpause','tadd','tnext','tstop','tjump','seed','unseed','savecfg','fmt','p4','ko','demo','clear','clearres','dmode','dsec','dpage','delphoto'].indexOf(act) >= 0) { toast('閲覧のみのため操作できません'); return; }
  if (act === 'tstart') tStart(b.getAttribute('data-st'));
  else if (act === 'tpause') tPause();
  else if (act === 'tadd') tAdd(+b.getAttribute('data-ms'));
  else if (act === 'tnext') { var ts = tstate(); if (ts.idx != null) tAdd(-ts.remaining); }
  else if (act === 'tstop') setTimer({stage:null});
  else if (act === 'tjump') { var js = document.getElementById('jsel'); if (js) { var pv = String(js.value).split(':'); tJump(pv[0], +pv[1], b.getAttribute('data-wait') === '1'); } }
  else if (act === 'seed') saveConfig({seeds: standings(fmt()).slice(0,4).map(function(r){ return r.t; })}).then(function(){ toast('決勝進出チームを確定しました'); });
  else if (act === 'unseed') saveConfig({seeds:null});
  else if (act === 'fmt') {
    var n = +b.getAttribute('data-n');
    if (!n) { if (!fmtUndecided()) saveConfig({fmtFixed:false}); }
    else if (n !== fmt()) saveConfig({format:n, fmtFixed:true, seeds:null});
    else if (fmtUndecided()) saveConfig({fmtFixed:true});
  }
  else if (act === 'p4') { var pn = +b.getAttribute('data-n'); if (pn !== p4Rounds()) saveConfig({p4:pn, seeds:null}); }
  else if (act === 'ko') { var kv = b.getAttribute('data-n') === '1'; if (kv === noKO(fmt())) saveConfig({ko:kv, seeds:null}); }
  else if (act === 'savecfg') {
    var cfg0 = S.config || {}, teams = {}, roster = {}, L0, cur = cfg0.teams || {};
    for (L0 in cur) teams[L0] = cur[L0];
    for (L0 in (cfg0.roster || {})) roster[L0] = cfg0.roster[L0];
    SCHED[fmt()].teams.split('').forEach(function(L){
      teams[L] = String(fd('tn-' + L, cur[L] || '')).trim().slice(0, 30);
      var old = (cfg0.roster && cfg0.roster[L]) || [], arr = [];
      for (var j = 0; j < 4; j++) { var o = old[j] || {}; arr.push({n:String(fd('mn-' + L + j, o.n || '')).trim().slice(0, 20), a:String(fd('ma-' + L + j, o.a || '')), t:String(fd('mt-' + L + j, o.t || '')).trim().slice(0, 20)}); }
      roster[L] = arr;
    });
    var tt = String(fd('title', cfg0.title || DEFAULT_TITLE)).trim().slice(0, 60) || DEFAULT_TITLE;
    // 当日スケジュール。昼食休憩は触っていなければ未設定のまま（チーム数で 0分／40分 が変わる）
    var sc0 = schedCfg(), old0 = cfg0.sched || {}, sched = {};
    SCHED_TIMES.forEach(function(k){ var v = toMin(fd('sc-' + k, minStr(sc0[k]))); sched[k] = minStr(v != null ? v : sc0[k]); });
    Object.keys(SCHED_LIM).forEach(function(k){
      if (k === 'lu' && !Object.prototype.hasOwnProperty.call(S.fd, 'sc-lu') && blank(old0.lu)) { sched.lu = null; return; }
      var v = Number(fd('sc-' + k, sc0[k]));
      sched[k] = (blank(fd('sc-' + k, sc0[k])) || !isFinite(v)) ? sc0[k] : Math.min(SCHED_LIM[k][1], Math.max(SCHED_LIM[k][0], Math.round(v)));
    });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    S.fd = {};
    saveConfig({title:tt, teams:teams, roster:roster, sched:sched}).then(function(){ toast('保存しました'); });
  }
  else if (act === 'dmode') saveDisplay({mode:b.getAttribute('data-m')});
  else if (act === 'dsec') saveDisplay({sec:+b.getAttribute('data-n')});
  else if (act === 'dpage') {
    var pg0 = b.getAttribute('data-p'), cur0 = dispCfg().pages, nx = PAGE_ORDER.filter(function(x){ return x === pg0 ? cur0.indexOf(x) < 0 : cur0.indexOf(x) >= 0; });
    if (!nx.length) { toast('1ページ以上選んでください'); return; }
    saveDisplay({pages:nx});
  }
  else if (act === 'delphoto') {
    var id = b.getAttribute('data-id'), it = S.photos.filter(function(x){ return x.id === id; })[0];
    S.db.doc('photos/' + id).delete().then(function(){
      if (it && it.asset && S.assets) { try { S.assets.delete(it.asset).catch(function(){}); } catch(e){} }
      toast(it && it.kind === 'video' ? '動画を消しました' : '写真を消しました');
    }).catch(writeErr);
  }
  else if (act === 'demo') fillDemo();
  else if (act === 'clear') { if (!S.clearArm) { S.clearArm = true; S.clearResArm = false; render(); } else { S.clearArm = false; render(); clearAll(); } }
  else if (act === 'clearres') { if (!S.clearResArm) { S.clearResArm = true; S.clearArm = false; render(); } else { S.clearResArm = false; render(); clearResults(); } }
  else if (act === 'clearno') { S.clearArm = false; S.clearResArm = false; render(); }
});
$app.addEventListener('input', function(ev){
  var t = ev.target, k = t.getAttribute && t.getAttribute('data-fd');
  if (k) S.fd[k] = t.value;
});
$app.addEventListener('change', function(ev){
  var t = ev.target;
  if (t.getAttribute('data-fd')) { S.fd[t.getAttribute('data-fd')] = t.value; return; }
  if (t.getAttribute('data-act-file') === 'video') { if (!canWrite()) { toast('閲覧のみのため送れません'); return; } if (t.files && t.files[0]) uploadVideo(t.files[0]); t.value = ''; return; }
  if (t.getAttribute('data-act-file') === 'photo') { if (!canWrite()) { toast('閲覧のみのため送れません'); return; } if (t.files && t.files[0]) uploadPhoto(t.files[0]); t.value = ''; return; }
  if (t.id === 'psel') { S.prSel = t.value; t.blur(); render(); return; }
  if (t.id === 'rsel') { S.scoreSel = t.value; t.blur(); render(); return; }
  if (t.matches('.sc-card input[data-side]')) {
    var card = t.closest('.sc-card');
    if (!canWrite()) { toast('閲覧のみのため入力できません'); return; }
    t.value = editDraft(card.getAttribute('data-key'), t.getAttribute('data-side'), t.value, +card.getAttribute('data-i'));
    updateDirtyUI();
  }
});
$app.addEventListener('focusout', function(){ setTimeout(function(){ if (S.pendingRender) render(); }, 50); });
on(document, 'keydown', function(ev){
  if (S.view !== 'display' || !canWrite()) return;
  if (ev.target && ev.target.tagName === 'INPUT') return;
  if (ev.code === 'Space') { ev.preventDefault(); tPause(); }
  else if (ev.key === 'n' || ev.key === 'N') { var ts = tstate(); if (ts.idx != null) tAdd(-ts.remaining); }
  else if (ev.key === 'ArrowUp') tAdd(60000);
  else if (ev.key === 'ArrowDown') tAdd(-60000);
});
/* ---------- スマホ用の動かせるメニューボタン ---------- */
function isMobileView(){ try { return window.matchMedia('(max-width:760px)').matches; } catch(e){ return false; } }
var FAB_KEY = 'lg-fab-pos', FAB = 56;
function fabClamp(p){ var w = window.innerWidth, hh = window.innerHeight; return {x:Math.min(Math.max(6, p.x), w - FAB - 6), y:Math.min(Math.max(6, p.y), hh - FAB - 6)}; }
function fabPos(){
  if (!S.fabPos) { try { var v = JSON.parse(localStorage.getItem(FAB_KEY) || 'null'); if (v && isFinite(v.x) && isFinite(v.y)) S.fabPos = v; } catch(e){} }
  return S.fabPos ? fabClamp(S.fabPos) : null;
}
function fabStyle(){ var p = fabPos(); return p ? 'left:' + p.x + 'px;top:' + p.y + 'px' : 'right:14px;bottom:76px'; }
var fabDrag = null;
on(document, 'pointerdown', function(ev){
  var el = ev.target && ev.target.closest ? ev.target.closest('#dfab') : null; if (!el) return;
  var r = el.getBoundingClientRect();
  fabDrag = {el:el, id:ev.pointerId, sx:ev.clientX, sy:ev.clientY, x0:r.left, y0:r.top, moved:false};
  try { el.setPointerCapture(ev.pointerId); } catch(e){}
});
on(document, 'pointermove', function(ev){
  if (!fabDrag || ev.pointerId !== fabDrag.id) return;
  var dx = ev.clientX - fabDrag.sx, dy = ev.clientY - fabDrag.sy;
  if (!fabDrag.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
  fabDrag.moved = true; ev.preventDefault();
  S.fabPos = fabClamp({x:fabDrag.x0 + dx, y:fabDrag.y0 + dy});
  var el = document.getElementById('dfab') || fabDrag.el;
  el.style.left = S.fabPos.x + 'px'; el.style.top = S.fabPos.y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto';
});
function fabEnd(ev){
  if (!fabDrag || ev.pointerId !== fabDrag.id) return;
  if (fabDrag.moved) { S.fabJustDragged = Date.now(); try { localStorage.setItem(FAB_KEY, JSON.stringify(S.fabPos)); } catch(e){} }
  fabDrag = null;
}
on(document, 'pointerup', fabEnd);
on(document, 'pointercancel', fabEnd);
// 動かした直後の指を離した動きでは、メニューに移らない
on(document, 'click', function(ev){
  var el = ev.target && ev.target.closest ? ev.target.closest('#dfab') : null;
  if (el && S.fabJustDragged && Date.now() - S.fabJustDragged < 400) { ev.preventDefault(); ev.stopPropagation(); }
}, true);
on(window, 'resize', function(){ var el = document.getElementById('dfab'); var p = fabPos(); if (el && p) { el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; } });

var hideT = null;
on(document, 'mousemove', function(){
  var t = document.getElementById('dtools'); if (!t) return;
  t.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(function(){ var x = document.getElementById('dtools'); if (x) x.classList.remove('show'); }, 2500);
});

function route(){
  var h = (location.hash || '').replace('#', '');
  S.fixedPage = null; S.autoAll = false;
  if (h === 'display-auto') { S.autoAll = true; h = 'display'; }
  else if (h.indexOf('display-') === 0 && PAGES[h.slice(8)]) { S.fixedPage = h.slice(8); h = 'display'; }
  S.view = ['display','score','admin','print'].indexOf(h) >= 0 ? h : 'top';
  S.rot = {page:null, since:0};
  S.dispSig = null; S.lastSig = null; S.clearArm = false; S.clearResArm = false;
  window.scrollTo(0, 0);
  render();
}

/* ---------- data ---------- */
function confirmed(meta){ if (meta && !meta.fromCache && !S.confirmed) { S.confirmed = true; S.offline = false; render(); } }
function subErr(e){ if (e && e.code === 'revoked') { S.noDb = true; } render(); }
async function init(){
  route();
  on(window, 'hashchange', route);
  var iv = setInterval(tick, 250); DISPOSERS.push(function(){ clearInterval(iv); });
  var db = null;
  try { db = (CLAUDE && CLAUDE.use) ? await CLAUDE.use('db') : null; } catch(e){ db = null; }
  if (!db) { S.noDb = true; render(); return; }
  S.db = db;
  try { S.assets = await CLAUDE.use('assets'); } catch(e){ S.assets = null; }
  try {
    var u = await CLAUDE.use('user');
    if (u && u.can) { var c = await u.can('data.write'); S.canWrite = (c === true || c === false) ? c : null; }
  } catch(e){}
  try { if (opts.roleReady) S.role = await opts.roleReady; } catch(e){}
  setTimeout(function(){ if (!S.confirmed) { S.offline = true; render(); } }, 10000);
  db.doc('event/config').onSnapshot(function(s){ S.config = s.exists ? s.data() : null; confirmed(s.metadata); S.dispSig = null; render(); }, subErr);
  db.doc('event/timer').onSnapshot(function(s){ S.timer = s.exists ? s.data() : null; confirmed(s.metadata); S.dispSig = null; render(); }, subErr);
  db.collection('matches').onSnapshot(function(qs){
    var m = {}, mx = 0; qs.docs.forEach(function(d){ var x = d.data(); m[d.id] = x; if (num(x.at) > mx) mx = num(x.at); });
    if (S.maxAt != null && mx > S.maxAt) S.lastPushAt = Date.now();
    S.maxAt = mx;
    S.matches = m; confirmed(qs.metadata); S.dispSig = null;
    if (S.view === 'score' && $app.querySelector('.sc-card')) patchScore(); else render();
  }, subErr);
  db.collection('photos').onSnapshot(function(qs){
    S.photos = qs.docs.map(function(d){
      var x = d.data();
      var okUrl = typeof x.url === 'string' && x.url.indexOf(opts.mediaBase) === 0;
      if (x.kind === 'video' && okUrl) return {id:d.id, kind:'video', asset:x.asset, src:x.url, at:num(x.at)};
      if (x.kind === 'image' && okUrl) return {id:d.id, kind:'image', asset:x.asset, src:x.url, at:num(x.at)};
      return null;
    }).filter(Boolean).sort(function(a, b){ return b.at - a.at; }).slice(0, 30);
    S.dispSig = null;
    if (S.view === 'display' || S.view === 'admin') render(); else { var pc = $app.querySelector('[data-photocount]'); if (pc) pc.textContent = S.photos.length; }
  }, function(){});
  render();
}
// 入力中のカードを書き換えずに、他の人の更新だけ反映する
function patchScore(){
  var needFull = scoreSig() !== S.scoreSig;
  $app.querySelectorAll('.sc-card[data-key]').forEach(function(card){
    var k = card.getAttribute('data-key'), m = S.matches[k] || {};
    if (card.classList.contains('final') !== (m.status === 'final')) needFull = true;
    var c = curVal(k);
    card.querySelectorAll('input[data-side]').forEach(function(inp){
      if (document.activeElement === inp) return;
      var v = String(c['s' + inp.getAttribute('data-side')]); if (inp.value !== v) inp.value = v;
    });
    var tg = card.querySelector('.sc-foot .tg'); if (tg) tg.textContent = m.at ? hhmm(m.at) + ' に反映済み' : 'まだ画面に出ていません';
  });
  if (needFull) render(); else updateDirtyUI();
}
init();
return function dispose(){ DISPOSERS.forEach(function(f){ try { f(); } catch(e){} }); DISPOSERS = []; };
}
