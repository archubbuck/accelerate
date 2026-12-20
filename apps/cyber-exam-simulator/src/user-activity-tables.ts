interface Question {
  id: string; domain: string | null; objective: string | null; difficulty: string | null;
  outcome: 'correct' | 'incorrect' | 'unanswered' | 'ungraded'; milliseconds: number | null;
}
interface Attempt {
  id: string; number: number; certification: string; status: string; startedAt: string;
  finishedAt: string | null; seconds: number | null; correct: number | null; questions: Question[];
}
interface Session { startedAt: string; endedAt: string | null }
export interface ActivityReport {
  user: { id: string; name: string | null; email: string | null; status: string; role: string; joinedAt: string | null };
  access: { accessThrough: string | null };
  profile: { name: string; email: string | null; phone: string; militaryStatus: string; city: string;
    state: string; postalCode: string; marketingOptOut: boolean } | null;
  grants: string[];
  certifications: { id: string; name: string; exam: boolean; study: boolean }[];
  paidThrough: string | null;
  tenantPaidThrough: string | null;
  attempts: Attempt[];
  sessions: { rows: Session[] } | null;
  audit: { actor: string; operation: string; createdAt: string; related: string | null; membership: string | null }[];
  truncated: boolean;
}
export interface ActivityFilter {
  from: string; to: string; track: string; membership: string; activity: string; status: string; login: string;
}
export type ActivityTab = 'Summary' | 'Exam Activity' | 'Question Activity' | 'Login & Sessions' | 'Timeline';
export interface ActivityTable { title: string; headings: string[]; rows: string[][]; empty?: string; attemptIds?: string[] }
const missing = 'Not recorded';
const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
const date = (value: string | null) => value ? dates.format(new Date(value)) : missing;
const title = (value: string) => value ? (value[0].toUpperCase() + value.slice(1)).replaceAll('-', ' ') : missing;
const duration = (value: number | null) => value === null ? missing
  : value < 60 ? value + 's' : Math.floor(value / 60) + 'm ' + (value % 60) + 's';
const percent = (part: number, total: number) => total ? Math.round(100 * part / total) + '%' : missing;
const answered = (questions: Question[]) => questions.filter(q => q.outcome !== 'unanswered').length;
const table = (name: string, headings: string[], rows: string[][], empty?: string): ActivityTable =>
  ({ title: name, headings, rows, empty });
const metrics = (name: string, rows: string[][]) => table(name, ['Metric', 'Value'], rows);

function sessionSeconds(sessions: Session[]) {
  const ranges = sessions.flatMap(({ startedAt, endedAt }) => endedAt ? [[Date.parse(startedAt), Date.parse(endedAt)]] : [])
    .sort(([a], [b]) => a - b);
  let end = 0;
  let total = 0;
  for (const [start, nextEnd] of ranges) {
    total += Math.max(0, nextEnd - Math.max(start, end));
    end = Math.max(end, nextEnd);
  }
  return Math.round(total / 1000);
}

export function activityTables(report: ActivityReport, filter: ActivityFilter, tab: ActivityTab, attemptId = ''): ActivityTable[] {
  const { user, profile, grants, certifications } = report;
  const include = (...kind: string[]) => !filter.activity || kind.includes(filter.activity);
  const status = (...options: string[]) => !filter.status || options.includes(filter.status);
  const access = !filter.membership || grants.includes(filter.membership);
  const attempts = access && include('exam', 'question')
    ? report.attempts.filter(a => status(a.status) && (!attemptId || a.id === attemptId)) : [];
  const sessions = access && !filter.track && include('session') && filter.login !== 'failure'
    ? (report.sessions?.rows ?? []).filter(s => status(s.endedAt ? 'ended' : 'open', 'success')) : [];
  const audit = access && !filter.track && include('audit') && status('success') ? report.audit : [];
  const responses = attempts.flatMap(attempt => attempt.questions.map(question => ({ attempt, question })));
  const questions = responses.map(row => row.question);
  const correct = questions.filter(q => q.outcome === 'correct').length;
  const incorrect = questions.filter(q => q.outcome === 'incorrect').length;
  const timed = questions.flatMap(q => q.milliseconds === null ? [] : [q.milliseconds]);
  const examSeconds = attempts.flatMap(a => a.seconds === null ? [] : [a.seconds]);
  const latestActivity = [...attempts.map(a => a.finishedAt ?? a.startedAt),
    ...sessions.map(s => s.endedAt ?? s.startedAt), ...audit.map(a => a.createdAt)].sort().at(-1) ?? null;
  const sessionMetrics = metrics('Time in system', [
    ['Recorded session time', sessions.length ? duration(sessionSeconds(sessions)) : missing],
    ['Recorded question time', timed.length ? duration(Math.round(timed.reduce((a, b) => a + b, 0) / 1000)) : missing],
    ['Recorded exam duration', examSeconds.length ? duration(examSeconds.reduce((a, b) => a + b, 0)) : missing],
    ['Sessions without recorded sign-out', String(sessions.filter(s => !s.endedAt).length)]
  ]);

  switch (tab) {
    case 'Summary': return [
      metrics('Account', [
        ['Name', profile?.name || user.name || missing], ['Email', user.email ?? missing],
        ['Email verification', user.email ? (profile?.email ? 'Verified' : 'Not verified or unavailable') : missing],
        ['Status', title(user.status)], ['Role', title(user.role)], ['Created', date(user.joinedAt)],
        ['User ID', user.id], ['Military status', title(profile?.militaryStatus ?? '')],
        ['Contact phone', profile?.phone || missing], ['City', profile?.city || missing],
        ['State or province', profile?.state || missing], ['ZIP or postal code', profile?.postalCode || missing],
        ['Promotional opt-out', profile ? (profile.marketingOptOut ? 'Yes' : 'No') : missing]
      ]),
      metrics('Membership and access', [
        ['Current membership', grants.join(', ') || missing],
        ['Learner access through', report.access.accessThrough ?? 'No date specified'],
        ['Subscription paid through', date(report.paidThrough)], ['Tenant license paid through', date(report.tenantPaidThrough)],
        ['Authorized certifications', certifications.filter(c => c.exam || c.study).map(c => c.name).join(', ') || 'None']
      ]),
      metrics('Activity summary', [
        ['Last recorded tenant entry', date(sessions[0]?.startedAt ?? null)],
        ['Recorded successful tenant entries', String(sessions.length)], ['Failed sign-ins', missing],
        ['Last activity', date(latestActivity)], ['Exams started', String(attempts.length)],
        ['Exams submitted', String(attempts.filter(a => a.status === 'submitted').length)],
        ['Questions answered', String(answered(questions))], ['Accuracy', percent(correct, correct + incorrect)]
      ]), sessionMetrics
    ];
    case 'Exam Activity': return [{ ...table('Exam attempts',
      ['Certification', 'Attempt', 'Started (UTC)', 'Finished (UTC)', 'Status', 'Presented', 'Answered', 'Correct', 'Duration'],
      attempts.map(a => [a.certification, '#' + a.number, date(a.startedAt), date(a.finishedAt), title(a.status),
        String(a.questions.length), String(answered(a.questions)), a.correct === null ? missing : String(a.correct), duration(a.seconds)])),
      attemptIds: attempts.map(a => a.id) }];
    case 'Question Activity': {
      const group = (label: string, key: (row: typeof responses[number]) => string | null) => {
        const totals = new Map<string, { answered: number; correct: number }>();
        for (const row of responses) {
          const name = key(row) ?? missing;
          const count = totals.get(name) ?? { answered: 0, correct: 0 };
          if (row.question.outcome !== 'unanswered') count.answered++;
          if (row.question.outcome === 'correct') count.correct++;
          totals.set(name, count);
        }
        return table('By ' + label, [label, 'Answered', 'Correct'],
          [...totals].map(([name, count]) => [name, String(count.answered), String(count.correct)]));
      };
      return [metrics('Question summary', [
        ['Presented', String(questions.length)], ['Answered', String(answered(questions))], ['Correct', String(correct)],
        ['Incorrect', String(incorrect)], ['Unanswered', String(questions.length - answered(questions))],
        ['Accuracy', percent(correct, correct + incorrect)],
        ['Average recorded question time', timed.length ? duration(Math.round(timed.reduce((a, b) => a + b, 0) / timed.length / 1000)) : missing]
      ]), group('certification', r => r.attempt.certification), group('domain', r => r.question.domain),
      group('objective', r => r.question.objective), group('difficulty', r => r.question.difficulty),
      table('Question responses', ['Attempt date (UTC)', 'Certification', 'Domain', 'Objective', 'Difficulty', 'Question ID', 'Result', 'Time'],
        responses.map(({ attempt: a, question: q }) => [date(a.finishedAt ?? a.startedAt), a.certification, q.domain ?? missing,
          q.objective ?? missing, q.difficulty ?? missing, q.id, title(q.outcome), duration(q.milliseconds === null ? null : Math.round(q.milliseconds / 1000))]))];
    }
    case 'Login & Sessions': return [sessionMetrics, table('Login and session history', ['First seen (UTC)', 'Sign-out (UTC)', 'Result', 'Duration'],
      sessions.map(s => [date(s.startedAt), date(s.endedAt), 'Successful tenant entry',
        duration(s.endedAt ? Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000) : null)]),
      report.sessions === null ? 'Tenant session history is unavailable.' : 'No login records match these filters.')];
    case 'Timeline': {
      const events = [
        ...attempts.map(a => ({ at: a.finishedAt ?? a.startedAt, kind: 'Exam', description: a.certification, actor: user.id, linked: a.id, status: title(a.status) })),
        ...sessions.flatMap(s => [
          ...(status('success', ...(!s.endedAt ? ['open'] : [])) ? [
            { at: s.startedAt, kind: 'Session', description: 'Entered the organization', actor: user.id, linked: missing, status: 'Success' }
          ] : []),
          ...(s.endedAt && status('ended') ? [{ at: s.endedAt, kind: 'Session', description: 'Sign-out recorded', actor: user.id, linked: missing, status: 'Ended' }] : [])
        ]),
        ...audit.map(a => ({ at: a.createdAt, kind: 'Access audit',
          description: [title(a.operation), a.membership && 'Membership ' + title(a.membership)].filter(Boolean).join(' · '),
          actor: a.actor, linked: a.related ?? missing, status: 'Success' }))
      ].filter(event => (!filter.from || event.at.slice(0, 10) >= filter.from)
          && (!filter.to || event.at.slice(0, 10) <= filter.to))
        .sort((a, b) => b.at.localeCompare(a.at));
      return [table('Chronological activity timeline', ['Date (UTC)', 'Activity', 'Description', 'Actor', 'Affected user', 'Related record', 'Status'],
        events.map(e => [date(e.at), e.kind, e.description, e.actor, user.id, e.linked, e.status]))];
    }
  }
}
