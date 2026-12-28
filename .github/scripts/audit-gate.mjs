// npm audit 결과를 권고 ID(GHSA) 단위로 예외 목록과 대조하는 CI 게이트
// 실패 조건: (1) 예외에 없는 high 이상 권고 (2) 만료된 예외 (3) audit 실행·파싱 실패(fail-closed)
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

const GATED = new Set(['high', 'critical']);
const exceptionsPath = process.argv[2] ?? '.github/audit-exceptions.json';
const appDir = process.argv[3] ?? '.';
const today = new Date().toISOString().slice(0, 10);

function summarize(lines) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`### 의존성 감사 (${appDir})`, '', ...lines, ''].join('\n'));
}

function runAudit() {
  try {
    return execFileSync('npm', ['audit', '--json'], { cwd: appDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    // 취약점이 있으면 npm audit이 0이 아닌 코드로 종료되므로 stdout의 JSON을 그대로 사용한다.
    if (e.stdout) return e.stdout;
    throw e;
  }
}

const report = JSON.parse(runAudit());
if (report.error || !report.vulnerabilities) {
  console.error('npm audit 결과를 읽지 못했습니다. fail-closed 정책에 따라 실패로 처리합니다.');
  console.error(JSON.stringify(report.error ?? report).slice(0, 500));
  summarize(['**실패**: npm audit 결과를 읽지 못했습니다(fail-closed).']);
  process.exit(1);
}

// 패키지별 via에서 실제 권고만 추출해 ID 기준으로 중복 제거
const advisories = new Map();
for (const vuln of Object.values(report.vulnerabilities)) {
  for (const via of vuln.via) {
    if (typeof via !== 'object') continue;
    const id = via.url.split('/').pop();
    advisories.set(id, { id, package: via.name, severity: via.severity, title: via.title });
  }
}

const { exceptions } = JSON.parse(readFileSync(exceptionsPath, 'utf8'));
const byId = new Map(exceptions.map((e) => [e.id, e]));

const gated = [...advisories.values()].filter((a) => GATED.has(a.severity));
const unexpected = gated.filter((a) => !byId.has(a.id));
const expired = exceptions.filter((e) => advisories.has(e.id) && e.expires < today);
const stale = exceptions.filter((e) => !advisories.has(e.id));

const counts = {};
for (const a of advisories.values()) counts[a.severity] = (counts[a.severity] ?? 0) + 1;
console.log(`권고 ${advisories.size}건 ${JSON.stringify(counts)} · 게이트 대상(high 이상) ${gated.length}건 · 예외 ${exceptions.length}건`);

for (const a of unexpected) console.error(`✖ 미등록 ${a.severity} 권고: ${a.id} (${a.package}) ${a.title}`);
for (const e of expired) console.error(`✖ 만료된 예외: ${e.id} (${e.package}) 만료일 ${e.expires} — 업그레이드 또는 예외 재검토 필요`);
for (const e of stale) console.warn(`△ 해소된 예외: ${e.id} — 목록에서 제거 가능`);

const failed = unexpected.length > 0 || expired.length > 0;
const nextExpiry = exceptions.filter((e) => advisories.has(e.id)).map((e) => e.expires).sort()[0];
const order = ['critical', 'high', 'moderate', 'low', 'info'];
summarize([
  failed ? '**실패**: 미등록 high 이상 권고 또는 만료된 예외가 있습니다.' : '통과: 모든 high 이상 권고가 유효한 예외 목록에 등록되어 있습니다.',
  '',
  '| 항목 | 건수 |',
  '|---|---|',
  `| 전체 권고 | ${advisories.size} (${order.filter((s) => counts[s]).map((s) => `${s} ${counts[s]}`).join(', ') || '없음'}) |`,
  `| 게이트 대상 (high 이상) | ${gated.length} |`,
  `| 등록된 예외 | ${exceptions.length} |`,
  `| 미등록 high 이상 권고 | ${unexpected.length} |`,
  `| 만료된 예외 | ${expired.length} |`,
  `| 해소된 예외 | ${stale.length} |`,
  ...(nextExpiry ? ['', `가장 빠른 예외 만료일: ${nextExpiry}`] : []),
  ...(unexpected.length ? ['', '미등록 권고:', ...unexpected.map((a) => `- ${a.id} (${a.package}, ${a.severity}) ${a.title}`)] : []),
  ...(expired.length ? ['', '만료된 예외:', ...expired.map((e) => `- ${e.id} (${e.package}) 만료일 ${e.expires}`)] : []),
  ...(stale.length ? ['', '해소된 예외 (제거 권장):', ...stale.map((e) => `- ${e.id}`)] : []),
]);

if (failed) process.exit(1);
console.log('✔ 통과: 모든 high 이상 권고가 유효한 예외 목록에 등록되어 있습니다.');
