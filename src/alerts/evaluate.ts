import { and, eq, gte, isNull, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { alertEvents, alertRules, goals } from '@/db/schema';
import { env } from '@/lib/env';
import { describeMetric } from '@/metrics/catalog';
import { addDays, aggregateOver, dailySeries, today, type Aggregate } from '@/metrics/query';
import { sendEmail, emailConfigured } from './channels/email';
import { sendPush, pushConfigured } from './channels/push';
import type { SeriesLoader } from './rules';
import {
  evaluateMissing,
  evaluateStreak,
  evaluateThreshold,
  evaluateTrend,
  type Finding,
  type MissingConfig,
  type Severity,
  type StreakConfig,
  type ThresholdConfig,
  type TrendConfig,
} from './rules';

/**
 * Alert pipeline: evaluate active rules for a day, respect cooldowns, record
 * what fired, and deliver to the channels each rule asks for.
 *
 * 'digest' is not delivered immediately - those findings are held for the daily
 * summary. 'email' and 'push' go out as they fire.
 */

export interface FiredAlert extends Finding {
  ruleId: string;
  ruleName: string;
  channels: string[];
}

/** Turn a goal row into the threshold rule it implies. */
export function goalToThreshold(goal: typeof goals.$inferSelect): ThresholdConfig | null {
  const window =
    goal.window === 'rolling_7' ? 'rolling_7' : goal.window === 'rolling_28' ? 'rolling_28' : 'day';
  const aggregate = goal.aggregate as Aggregate;

  if (goal.comparator === 'at_least' && goal.target != null) {
    return { comparator: 'at_least', value: Number(goal.target), window, aggregate };
  }
  if (goal.comparator === 'at_most' && goal.target != null) {
    return { comparator: 'at_most', value: Number(goal.target), window, aggregate };
  }
  if (goal.comparator === 'range' || goal.comparator === 'hit_target') {
    const low = goal.targetLow != null ? Number(goal.targetLow) : undefined;
    const high = goal.targetHigh != null ? Number(goal.targetHigh) : undefined;
    if (low === undefined && high === undefined) return null;
    return { comparator: 'range', low, high, window, aggregate };
  }
  return null;
}

/**
 * The database-backed series loader.
 *
 * `rules.ts` is deliberately free of any data access so the rule maths can be
 * tested directly; this is where the two are joined.
 */
const dbLoader: SeriesLoader = {
  daily: (key, from, to) => dailySeries(key, from, to),
  aggregate: (key, from, to, agg) => aggregateOver(key, from, to, agg),
};

async function evaluateRule(
  rule: typeof alertRules.$inferSelect,
  day: string,
): Promise<Finding | null> {
  const severity = rule.severity as Severity;

  if (rule.kind === 'goal') {
    if (!rule.goalId) return null;
    const [goal] = await db.select().from(goals).where(eq(goals.id, rule.goalId)).limit(1);
    if (!goal || !goal.isActive) return null;
    const cfg = goalToThreshold(goal);
    if (!cfg) return null;
    const finding = await evaluateThreshold(goal.metricKey, cfg, day, severity, dbLoader);
    if (!finding) return null;
    return { ...finding, title: goal.label ? `${goal.label}` : finding.title };
  }

  if (!rule.metricKey) return null;

  switch (rule.kind) {
    case 'threshold':
      return evaluateThreshold(rule.metricKey, rule.config as unknown as ThresholdConfig, day, severity, dbLoader);
    case 'trend':
      return evaluateTrend(rule.metricKey, rule.config as unknown as TrendConfig, day, severity, dbLoader);
    case 'streak':
      return evaluateStreak(rule.metricKey, rule.config as unknown as StreakConfig, day, severity, dbLoader);
    case 'missing':
      return evaluateMissing(rule.metricKey, rule.config as unknown as MissingConfig, day, severity, dbLoader);
    default:
      return null;
  }
}

/**
 * Evaluate every active rule. Returns what fired.
 *
 * Cooldown is enforced in SQL so a rule that fired an hour ago is not even
 * evaluated - cheaper, and it keeps "did this already fire" in one place.
 */
export async function evaluateAll(day = today(env.timezone)): Promise<FiredAlert[]> {
  const now = new Date();
  const rules = await db
    .select()
    .from(alertRules)
    .where(
      and(
        eq(alertRules.isActive, true),
        or(
          isNull(alertRules.lastFiredAt),
          sql`${alertRules.lastFiredAt} < now() - make_interval(hours => ${alertRules.cooldownHours})`,
        ),
      ),
    );

  const fired: FiredAlert[] = [];

  for (const rule of rules) {
    let finding: Finding | null = null;
    try {
      finding = await evaluateRule(rule, day);
    } catch (err) {
      // A broken rule must not take down the whole run.
      console.error(`[alerts] rule "${rule.name}" failed:`, err);
      continue;
    }
    if (!finding) continue;

    const [event] = await db
      .insert(alertEvents)
      .values({
        ruleId: rule.id,
        day,
        severity: finding.severity,
        title: finding.title,
        body: finding.body,
        metricKey: finding.metricKey ?? null,
        observed: finding.observed != null ? String(finding.observed) : null,
      })
      .returning({ id: alertEvents.id });

    await db.update(alertRules).set({ lastFiredAt: now }).where(eq(alertRules.id, rule.id));

    const channels = rule.channels ?? ['digest'];
    const delivered: string[] = [];
    let deliveryError: string | null = null;

    // 'digest' findings wait for the daily summary; anything else goes now.
    for (const channel of channels) {
      try {
        if (channel === 'email' && emailConfigured()) {
          await sendEmail(`[${finding.severity}] ${finding.title}`, finding.body);
          delivered.push('email');
        } else if (channel === 'push' && pushConfigured()) {
          await sendPush(finding.title, finding.body, finding.severity === 'urgent' ? 'high' : 'default');
          delivered.push('push');
        }
      } catch (err) {
        deliveryError = err instanceof Error ? err.message : String(err);
      }
    }

    if (event && (delivered.length > 0 || deliveryError)) {
      await db
        .update(alertEvents)
        .set({ delivered, deliveryError })
        .where(eq(alertEvents.id, event.id));
    }

    fired.push({ ...finding, ruleId: rule.id, ruleName: rule.name, channels });
  }

  return fired;
}

/* ---------------------------------------------------------------------------
 * Daily digest
 * ------------------------------------------------------------------------- */

export interface DigestSection {
  heading: string;
  lines: string[];
}

/** Build the digest body from yesterday's numbers and today's open findings. */
export async function buildDigest(day = today(env.timezone)): Promise<{ subject: string; text: string; html: string }> {
  const { activeMetricKeys } = await import('@/metrics/query');

  const keys = await activeMetricKeys(addDays(day, -14));
  const sections: DigestSection[] = [];

  const groups: Record<string, string[]> = {};
  for (const key of keys) {
    const m = describeMetric(key);
    // Labs are handled separately: bloodwork is drawn every few months, so a
    // recent-activity window would hide it permanently.
    if (m.group === 'labs') continue;
    (groups[m.group] ??= []).push(key);
  }

  const GROUP_ORDER = ['body', 'sleep', 'recovery', 'activity', 'nutrition', 'practice'];
  const GROUP_LABEL: Record<string, string> = {
    body: 'Body', sleep: 'Sleep', recovery: 'Recovery', activity: 'Activity',
    nutrition: 'Nutrition', practice: 'Practice', labs: 'Labs',
  };

  for (const group of GROUP_ORDER) {
    const groupKeys = groups[group];
    if (!groupKeys || groupKeys.length === 0) continue;

    const lines: string[] = [];
    for (const key of groupKeys.sort()) {
      const m = describeMetric(key);
      const series = await dailySeries(key, day, day);
      const todayValue = series[0]?.value;
      const avg7 = await aggregateOver(key, addDays(day, -6), day, 'avg');

      if (todayValue === undefined && avg7 === null) continue;

      const shown = todayValue !== undefined ? todayValue.toFixed(m.precision) : '--';
      const avgShown = avg7 !== null ? avg7.toFixed(m.precision) : '--';
      lines.push(`${m.label}: ${shown}${m.unit ? ' ' + m.unit : ''}  (7d avg ${avgShown})`);
    }
    if (lines.length > 0) sections.push({ heading: GROUP_LABEL[group] ?? group, lines });
  }

  const labsSection = await buildLabsSection();
  if (labsSection) sections.push(labsSection);

  const openFindings = await db
    .select()
    .from(alertEvents)
    .where(and(gte(alertEvents.day, day), isNull(alertEvents.acknowledgedAt)));

  const subject = `Daily health summary - ${day}`;

  const textParts: string[] = [`Daily health summary for ${day}`, ''];
  if (openFindings.length > 0) {
    textParts.push('NEEDS ATTENTION');
    for (const f of openFindings) textParts.push(`  - [${f.severity}] ${f.title}: ${f.body}`);
    textParts.push('');
  }
  for (const s of sections) {
    textParts.push(s.heading.toUpperCase());
    for (const l of s.lines) textParts.push(`  ${l}`);
    textParts.push('');
  }
  if (sections.length === 0 && openFindings.length === 0) {
    textParts.push('No data recorded in the last 14 days. Check your connections.');
  }

  const html = renderDigestHtml(day, openFindings, sections);
  return { subject, text: textParts.join('\n'), html };
}

/**
 * Most recent bloodwork panel, flagged results first.
 *
 * Shown regardless of age - a panel from four months ago is still the current
 * picture, and out-of-range markers are worth keeping in view.
 */
async function buildLabsSection(): Promise<DigestSection | null> {
  const { labPanels, labResults } = await import('@/db/schema');
  const { desc: descOrder } = await import('drizzle-orm');

  const [panel] = await db.select().from(labPanels).orderBy(descOrder(labPanels.drawnOn)).limit(1);
  if (!panel) return null;

  const results = await db.select().from(labResults).where(eq(labResults.panelId, panel.id));
  if (results.length === 0) return null;

  const abnormal = results.filter((r) => r.flag === 'low' || r.flag === 'high');
  const shown = abnormal.length > 0 ? abnormal : results.slice(0, 6);

  const lines = shown.map((r) => {
    const value = r.value != null ? Number(r.value).toString() : (r.valueText ?? '--');
    const range =
      r.refLow != null && r.refHigh != null
        ? ` [ref ${Number(r.refLow)}-${Number(r.refHigh)}]`
        : r.refHigh != null
          ? ` [ref <${Number(r.refHigh)}]`
          : r.refLow != null
            ? ` [ref >${Number(r.refLow)}]`
            : '';
    const flag = r.flag === 'low' ? ' LOW' : r.flag === 'high' ? ' HIGH' : '';
    return `${r.analyte}: ${value}${r.unit ? ' ' + r.unit : ''}${range}${flag}`;
  });

  const heading =
    abnormal.length > 0
      ? `Labs - drawn ${panel.drawnOn} (${abnormal.length} outside range)`
      : `Labs - drawn ${panel.drawnOn}`;

  return { heading, lines };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderDigestHtml(
  day: string,
  findings: (typeof alertEvents.$inferSelect)[],
  sections: DigestSection[],
): string {
  const sevColor: Record<string, string> = { info: '#4f9df7', warn: '#f7a34f', urgent: '#f2617a' };

  const findingsHtml =
    findings.length === 0
      ? ''
      : `<h2 style="font:600 13px system-ui;text-transform:uppercase;letter-spacing:.06em;color:#6b7480;margin:24px 0 8px">Needs attention</h2>` +
        findings
          .map(
            (f) =>
              `<div style="border-left:3px solid ${sevColor[f.severity] ?? '#4f9df7'};padding:8px 12px;margin:0 0 8px;background:#f6f8fa">
                 <div style="font:600 14px system-ui;color:#0f1216">${esc(f.title)}</div>
                 <div style="font:400 13px system-ui;color:#42505f;margin-top:2px">${esc(f.body)}</div>
               </div>`,
          )
          .join('');

  const sectionsHtml = sections
    .map(
      (s) =>
        `<h2 style="font:600 13px system-ui;text-transform:uppercase;letter-spacing:.06em;color:#6b7480;margin:24px 0 8px">${esc(s.heading)}</h2>
         <table style="border-collapse:collapse;width:100%">${s.lines
           .map(
             (l) =>
               `<tr><td style="font:400 14px system-ui;color:#0f1216;padding:4px 0;border-bottom:1px solid #eef1f4">${esc(l)}</td></tr>`,
           )
           .join('')}</table>`,
    )
    .join('');

  return `<div style="max-width:560px;margin:0 auto;padding:24px;background:#fff">
    <div style="font:600 18px system-ui;color:#0f1216">Daily health summary</div>
    <div style="font:400 13px system-ui;color:#6b7480;margin-top:2px">${esc(day)}</div>
    ${findingsHtml}
    ${sectionsHtml}
    <div style="font:400 12px system-ui;color:#8b95a1;margin-top:28px;border-top:1px solid #eef1f4;padding-top:12px">
      Sent by your self-hosted health tracker. These are your own logged numbers, not medical advice.
    </div>
  </div>`;
}

/** Evaluate, then send the digest. This is what the scheduler calls each morning. */
export async function runDailyDigest(day = today(env.timezone)): Promise<{ sent: string[]; errors: string[] }> {
  const sent: string[] = [];
  const errors: string[] = [];

  const digest = await buildDigest(day);

  if (emailConfigured()) {
    try {
      await sendEmail(digest.subject, digest.text, digest.html);
      sent.push('email');
    } catch (err) {
      errors.push(`email: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (pushConfigured()) {
    try {
      // Push gets a short form; the full breakdown is in the email and the app.
      const firstLines = digest.text.split('\n').filter(Boolean).slice(1, 6).join('\n');
      await sendPush(digest.subject, firstLines || 'No data recorded.', 'low');
      sent.push('push');
    } catch (err) {
      errors.push(`push: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { sent, errors };
}
