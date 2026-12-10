import type { jsPDF as JsPDF } from 'jspdf';
import { addDays, isoDay } from '../lib/dates';
import type { Checkin, Person } from '../lib/types';
import { parseGoal } from '../lib/goal';

/**
 * Team weight report (PDF): summary tables for Pitchers and Position Players, then one graph per athlete
 * with the goal window shaded. Built on the coach's device from the app's own check-ins.
 */

/** How fast we expect athletes to move toward goal (lb per week). */
const PACE = 1;
/** A single goal number means a window of goal ± 2 lb. */
const WINDOW = 2;

type Status = 'in' | 'on' | 'slow' | 'away' | 'nogoal' | 'stale';
const STATUS_TEXT: Record<Status, string> = {
  in: 'In window', on: 'On pace', slow: 'Slow', away: 'Moving away', nogoal: 'No goal set', stale: 'No recent weigh-in',
};
const STATUS_RGB: Record<Status, [number, number, number]> = {
  in: [4, 106, 56], on: [46, 139, 87], slow: [196, 140, 20], away: [190, 50, 50], nogoal: [120, 120, 120], stale: [120, 120, 120],
};

export interface AthleteWeight {
  p: Person;
  role: 'Pitcher' | 'Two-way' | 'Position';
  pts: { d: string; w: number }[];
  start: { d: string; w: number };
  now: { d: string; w: number };
  change: number;
  window: [number, number] | null;
  toGoal: number | null;          // + = needs to gain, - = needs to lose, 0 = in window
  rate: number | null;            // lb per week over the last 4 weeks
  status: Status;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const sgn = (n: number) => (n > 0 ? `+${r1(n)}` : `${r1(n)}`);
const md = (d: string) => { const [, m, day] = d.split('-').map(Number); return `${m}/${day}`; };

/** Least-squares slope, lb per week, from the last 28 days (needs 3+ weigh-ins over 7+ days). */
function weeklyRate(pts: { d: string; w: number }[], today: string): number | null {
  const from = addDays(today, -28);
  const recent = pts.filter(p => p.d >= from);
  if (recent.length < 3) return null;
  const xs = recent.map(p => (Date.parse(p.d) - Date.parse(recent[0].d)) / 864e5);
  if (xs[xs.length - 1] < 7) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = recent.reduce((a, p) => a + p.w, 0) / recent.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (recent[i].w - my); den += (x - mx) ** 2; });
  return den ? (num / den) * 7 : null;
}

export function summarize(people: Person[], checkins: Checkin[], today = isoDay()): { rows: AthleteWeight[]; none: Person[] } {
  const by = new Map<string, { d: string; w: number }[]>();
  for (const c of checkins) {
    if (c.bodyweight == null) continue;
    const list = by.get(c.person_id) ?? [];
    list.push({ d: c.checkin_date, w: Number(c.bodyweight) });
    by.set(c.person_id, list);
  }
  const rows: AthleteWeight[] = [];
  const none: Person[] = [];
  for (const p of people) {
    if (!p.active || p.is_coach || p.is_individual_pro) continue;
    const pts = (by.get(p.id) ?? []).sort((a, b) => a.d.localeCompare(b.d));
    if (!pts.length) { none.push(p); continue; }
    const g = parseGoal(p.goal_weight);
    const window: [number, number] | null = g ? (g[0] === g[1] ? [g[0] - WINDOW, g[0] + WINDOW] : g) : null;
    const start = pts[0], now = pts[pts.length - 1];
    const rate = weeklyRate(pts, today);
    let toGoal: number | null = null;
    let status: Status = 'nogoal';
    if (window) {
      toGoal = now.w < window[0] ? window[0] - now.w : now.w > window[1] ? window[1] - now.w : 0;
      if (toGoal === 0) status = 'in';
      else if (rate == null) status = 'stale';
      else {
        const toward = toGoal > 0 ? rate : -rate;      // lb/week in the right direction
        status = toward >= PACE * 0.75 ? 'on' : toward > 0.1 ? 'slow' : 'away';
      }
    }
    if (now.d < addDays(today, -10) && status !== 'nogoal') status = 'stale';
    const role = p.is_pitcher && p.is_position_player ? 'Two-way' : p.is_pitcher ? 'Pitcher' : 'Position';
    rows.push({ p, role, pts, start, now, change: now.w - start.w, window, toGoal, rate, status });
  }
  const order = (a: AthleteWeight, b: AthleteWeight) => a.p.last_name.localeCompare(b.p.last_name);
  return { rows: rows.sort(order), none: none.sort((a, b) => a.last_name.localeCompare(b.last_name)) };
}

// ---------------------------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------------------------
const GREEN: [number, number, number] = [4, 106, 56];
const INK: [number, number, number] = [25, 28, 24];
const MUTED: [number, number, number] = [110, 112, 104];
const LINE: [number, number, number] = [220, 222, 216];

export async function buildWeightReport(people: Person[], checkins: Checkin[]): Promise<{ blob: Blob; name: string; count: number }> {
  const { jsPDF } = await import('jspdf');
  const today = isoDay();
  const { rows, none } = summarize(people, checkins, today);
  const pitchers = rows.filter(r => r.role !== 'Position');
  const position = rows.filter(r => r.role === 'Position');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), M = 40;
  const prettyToday = new Date(today + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  let page = 1;

  const footer = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`Wright State Baseball · Weight Report · ${prettyToday}`, M, PH - 20);
    doc.text(`Page ${page}`, PW - M, PH - 20, { align: 'right' });
  };
  const newPage = () => { footer(); doc.addPage(); page++; };

  // ---- cover / summary ----
  doc.setFillColor(...GREEN); doc.rect(0, 0, PW, 78, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(22);
  doc.text('WRIGHT STATE BASEBALL', M, 38);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(13);
  doc.text(`Weight Report · ${prettyToday}`, M, 60);

  let y = 104;
  doc.setTextColor(...INK); doc.setFontSize(9.5);
  const intro = [
    `Start = each athlete's first weigh-in; Now = his latest. Goal window = goal +/- ${WINDOW} lb (or the range set on his card).`,
    `To goal = lb to the edge of his window (+ = gain, - = lose). Pace = lb per week over the last 4 weeks; standard is about ${PACE} lb/week toward goal.`,
  ];
  intro.forEach(t => { doc.text(t, M, y); y += 13; });
  y += 4;
  // legend
  let lx = M;
  (['in', 'on', 'slow', 'away', 'stale'] as Status[]).forEach(s => {
    doc.setFillColor(...STATUS_RGB[s]); doc.circle(lx + 4, y - 3, 3.5, 'F');
    doc.setTextColor(...INK); doc.text(STATUS_TEXT[s], lx + 11, y);
    lx += doc.getTextWidth(STATUS_TEXT[s]) + 26;
  });
  y += 20;

  const counts = (list: AthleteWeight[]) => `${list.length} athletes · ${list.filter(r => r.status === 'in').length} in window · ${list.filter(r => r.status === 'on').length} on pace · ${list.filter(r => r.status === 'slow' || r.status === 'away').length} need attention`;

  const cols = [
    { h: 'Athlete', w: 118, a: 'left' as const },
    { h: 'Start', w: 50 }, { h: 'Now', w: 50 }, { h: 'Change', w: 46 }, { h: 'Goal', w: 52 },
    { h: 'To goal', w: 46 }, { h: 'Pace/wk', w: 46 }, { h: 'Status', w: 124, a: 'left' as const },
  ];
  const table = (title: string, list: AthleteWeight[]) => {
    if (y > PH - 120) { newPage(); y = M + 10; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...GREEN);
    doc.text(title, M, y); y += 14;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED);
    doc.text(counts(list), M, y); y += 10;
    const head = () => {
      doc.setFillColor(240, 242, 236); doc.rect(M, y, PW - 2 * M, 18, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...INK);
      let x = M + 6;
      cols.forEach(c => { doc.text(c.h, c.a === 'left' ? x : x + c.w - 8, y + 12, { align: c.a === 'left' ? 'left' : 'right' }); x += c.w; });
      y += 18;
    };
    head();
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    list.forEach((r, i) => {
      if (y > PH - 60) { newPage(); y = M + 10; head(); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); }
      if (i % 2) { doc.setFillColor(250, 250, 247); doc.rect(M, y, PW - 2 * M, 17, 'F'); }
      const goal = r.window ? (parseGoal(r.p.goal_weight)![0] === parseGoal(r.p.goal_weight)![1] ? `${parseGoal(r.p.goal_weight)![0]}` : `${r.window[0]}-${r.window[1]}`) : '-';
      const cells = [
        `${r.p.first_name} ${r.p.last_name}${r.role === 'Two-way' ? ' (2-way)' : ''}`,
        `${r1(r.start.w)}`, `${r1(r.now.w)}`, sgn(r.change), goal,
        r.toGoal == null ? '-' : r.toGoal === 0 ? 'In' : sgn(r.toGoal),
        r.rate == null ? '-' : sgn(r.rate),
        STATUS_TEXT[r.status] + (r.status === 'stale' ? ` (${md(r.now.d)})` : ''),
      ];
      let x = M + 6;
      cols.forEach((c, k) => {
        doc.setTextColor(...INK);
        if (k === 7) { doc.setFillColor(...STATUS_RGB[r.status]); doc.circle(x + 3, y + 8.5, 3, 'F'); doc.text(cells[k], x + 10, y + 12); }
        else doc.text(cells[k], c.a === 'left' ? x : x + c.w - 8, y + 12, { align: c.a === 'left' ? 'left' : 'right' });
        x += c.w;
      });
      // small grey start/now dates under the numbers are noise; dates live on the graphs
      y += 17;
    });
    doc.setDrawColor(...LINE); doc.line(M, y, PW - M, y);
    y += 24;
  };
  table('Pitchers', pitchers);
  table('Position Players', position);
  if (none.length) {
    if (y > PH - 80) { newPage(); y = M + 10; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...INK);
    doc.text('No weigh-ins yet', M, y); y += 13;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED);
    const lines = doc.splitTextToSize(none.map(p => `${p.first_name} ${p.last_name}`).join(', '), PW - 2 * M) as string[];
    lines.forEach(l => { doc.text(l, M, y); y += 12; });
  }

  // ---- graphs: 2 across, 4 down ----
  const CW = (PW - 2 * M - 16) / 2, CH = 158, GAP = 12;
  const graphs = (title: string, list: AthleteWeight[]) => {
    if (!list.length) return;
    newPage(); y = M;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(...GREEN);
    doc.text(`${title} · Weight graphs`, M, y + 6); y += 22;
    list.forEach((r, i) => {
      const col = i % 2;
      if (col === 0 && i > 0) y += CH + GAP;
      if (y + CH > PH - 40) { newPage(); y = M; }
      chart(doc, r, M + col * (CW + 16), y, CW, CH, today);
    });
  };
  graphs('Pitchers', pitchers);
  graphs('Position Players', position);
  footer();

  const name = `WSU Weight Report ${today}.pdf`;
  return { blob: doc.output('blob'), name, count: rows.length };
}

/** App colors (same as the athlete's Progress graph) */
const APP = {
  card: [26, 29, 24] as [number, number, number], line: [42, 46, 39] as [number, number, number],
  text: [242, 240, 232] as [number, number, number], muted: [168, 166, 153] as [number, number, number],
  gold: [230, 181, 62] as [number, number, number], greenText: [92, 194, 141] as [number, number, number],
  band: [20, 51, 33] as [number, number, number],     // Wright State green at 28% over the card, like the app
};
const mon = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const monY = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** One athlete's card, drawn like the weight graph in the app: dark card, gold line, goal range shaded green. */
function chart(doc: JsPDF, r: AthleteWeight, x: number, y: number, w: number, h: number, _today: string) {
  doc.setFillColor(...APP.card); doc.roundedRect(x, y, w, h, 8, 8, 'F');
  // name + status
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...APP.text);
  doc.text(`${r.p.first_name} ${r.p.last_name}`, x + 10, y + 16);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
  const st = STATUS_TEXT[r.status].toUpperCase();
  const sw = doc.getTextWidth(st) + 10;
  doc.setFillColor(...STATUS_RGB[r.status]); doc.roundedRect(x + w - 10 - sw, y + 7, sw, 12, 6, 6, 'F');
  doc.setTextColor(255, 255, 255); doc.text(st, x + w - 10 - sw / 2, y + 15.4, { align: 'center' });
  // big number like the app: "205.0 lb   +6.2 lb since Aug 24, 2026   Goal 204-207"
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...APP.text);
  const big = `${r1(r.now.w)}`;
  doc.text(big, x + 10, y + 35);
  let cx = x + 10 + doc.getTextWidth(big) + 2;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...APP.muted);
  doc.text('lb', cx, y + 35); cx += doc.getTextWidth('lb') + 8;
  const since = `${sgn(r.change)} lb since ${monY(r.start.d)}`;
  doc.text(since, cx, y + 35); cx += doc.getTextWidth(since) + 8;
  const g = parseGoal(r.p.goal_weight);
  if (g) {
    const inGoal = r.now.w >= g[0] && r.now.w <= g[1];
    const gt = inGoal ? 'In goal range' : `Goal ${g[0]}${g[1] !== g[0] ? `-${g[1]}` : ''}`;
    doc.setFontSize(7.5); const pw = doc.getTextWidth(gt) + 10;
    if (cx + pw < x + w - 8) {
      if (inGoal) { doc.setFillColor(14, 36, 25); doc.roundedRect(cx, y + 27, pw, 11, 5.5, 5.5, 'F'); doc.setTextColor(...APP.greenText); }
      else { doc.setDrawColor(...APP.line); doc.setLineWidth(0.8); doc.roundedRect(cx, y + 27, pw, 11, 5.5, 5.5, 'S'); doc.setTextColor(...APP.muted); }
      doc.text(gt, cx + 5, y + 34.6);
    }
  }

  // plot, same scale rules as the app
  const L = x + 30, R = x + w - 10, T = y + 46, B = y + h - 18;
  const ws = r.pts.map(p => p.w).concat(g ? [g[0], g[1]] : []);
  let lo = Math.floor(Math.min(...ws) - 1), hi = Math.ceil(Math.max(...ws) + 1);
  if (hi - lo < 6) { const mid = (hi + lo) / 2; lo = Math.floor(mid - 3); hi = Math.ceil(mid + 3); }
  const t0 = Date.parse(r.pts[0].d), t1 = Math.max(Date.parse(r.pts[r.pts.length - 1].d), t0 + 864e5);
  const X = (d: string) => L + ((Date.parse(d) - t0) / (t1 - t0)) * (R - L);
  const Y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  if (g) {
    const top = Y(g[1] + (g[0] === g[1] ? 0.5 : 0)), bot = Y(g[0] - (g[0] === g[1] ? 0.5 : 0));
    doc.setFillColor(...APP.band); doc.rect(L, top, R - L, Math.max(2, bot - top), 'F');
  }
  const step = hi - lo <= 8 ? 2 : hi - lo <= 16 ? 4 : hi - lo <= 24 ? 5 : 10;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setLineWidth(0.5); doc.setDrawColor(...APP.line); doc.setTextColor(...APP.muted);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    doc.line(L, Y(v), R, Y(v));
    doc.text(`${v}`, L - 5, Y(v) + 2.5, { align: 'right' });
  }
  doc.text(mon(r.pts[0].d), L, B + 11);
  doc.text(mon(r.pts[r.pts.length - 1].d), R, B + 11, { align: 'right' });
  if (g) { doc.setTextColor(...APP.greenText); doc.text('Goal', R - 3, Y(g[1]) - 3, { align: 'right' }); }
  // gold line + dots, bigger dot on the latest
  doc.setDrawColor(...APP.gold); doc.setLineWidth(1.5); doc.setLineJoin('round'); doc.setLineCap('round');
  for (let i = 1; i < r.pts.length; i++) doc.line(X(r.pts[i - 1].d), Y(r.pts[i - 1].w), X(r.pts[i].d), Y(r.pts[i].w));
  doc.setFillColor(...APP.gold);
  if (r.pts.length <= 150) r.pts.forEach(p => doc.circle(X(p.d), Y(p.w), 1.1, 'F'));
  const last = r.pts[r.pts.length - 1];
  doc.setFillColor(...APP.card); doc.circle(X(last.d), Y(last.w), 3.6, 'F');
  doc.setFillColor(...APP.gold); doc.circle(X(last.d), Y(last.w), 2.6, 'F');
}
