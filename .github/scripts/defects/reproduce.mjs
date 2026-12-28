// 지정 태그의 앱(API, 필요 시 Next.js 서버)을 띄우고 현재 커밋의 재현 스크립트를 실행한다.
// 사용법: node .github/scripts/defects/reproduce.mjs <결함 번호> <태그 체크아웃 폴더> <vulnerable|blocked>
// 종료 코드: 0 기대 일치 / 1 기대 불일치 / 2 실행 실패
// 결함 3 등에서 서버 로그에 민감 값이 남을 수 있어 로그는 임시 파일에만 저장한다.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startWeb } from '../up.mjs';

const [number, dir, expect] = process.argv.slice(2);
const LABEL = { vulnerable: '취약', blocked: '양호' };
if (!/^\d+$/.test(number ?? '') || !dir || !(expect in LABEL)) {
  console.error('사용법: node .github/scripts/defects/reproduce.mjs <결함 번호> <태그 체크아웃 폴더> <vulnerable|blocked>');
  process.exit(2);
}
const { DATABASE_URL, TOKEN_SECRET } = process.env;
if (!DATABASE_URL || !TOKEN_SECRET) {
  console.error('DATABASE_URL과 TOKEN_SECRET 환경 변수가 필요합니다.');
  process.exit(2);
}

// Next.js 서버도 함께 띄워야 하는 결함 번호 (defects.yml의 WEB_DEFECT와 일치)
const WEB_DEFECTS = ['4', '5', '7'];
const needsWeb = WEB_DEFECTS.includes(number);

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, `defect-${number}.mjs`);
const apiDir = resolve(dir, 'apps/api');
const webDir = resolve(dir, 'apps/web');
if (!existsSync(script)) fail(`재현 스크립트가 없습니다: defect-${number}.mjs`);
if (!existsSync(join(apiDir, 'dist/main.js'))) fail(`${apiDir} 빌드 결과물이 없습니다. 먼저 빌드하세요.`);
if (needsWeb && !existsSync(join(webDir, '.next'))) fail(`${webDir} 빌드 결과물이 없습니다. 먼저 빌드하세요.`);

const tag = `v2-${expect === 'vulnerable' ? 'defect' : 'fix'}-${number}`;
const port = process.env.REPRODUCE_PORT ?? '4000';
const webPort = process.env.REPRODUCE_WEB_PORT ?? '3000';
const base = `http://127.0.0.1:${port}`;
const webBase = `http://127.0.0.1:${webPort}`;
const logDir = mkdtempSync(join(tmpdir(), 'defect-'));
const logPath = join(logDir, 'server.log');
const logFd = openSync(logPath, 'a');

const server = spawn(process.execPath, ['dist/main.js'], {
  cwd: apiDir,
  env: { PATH: process.env.PATH, DATABASE_URL, TOKEN_SECRET, PORT: port },
  stdio: ['ignore', logFd, logFd],
});

function fail(message) {
  console.error(message);
  summarize([`**실행 실패**: ${message}`]);
  process.exit(2);
}

function summarize(lines) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, [...lines, ''].join('\n'));
}

async function waitUntilUp() {
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) return false;
    try {
      if ((await fetch(`${base}/health/live`)).ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

function stop() {
  if (server.exitCode !== null) return Promise.resolve();
  return new Promise((done) => {
    server.once('exit', done);
    server.kill('SIGTERM');
  });
}

if (!(await waitUntilUp())) {
  await stop();
  // 기동 실패 진단용 마지막 20줄 출력 (GET /health/live만 호출한 상태라 민감 값 없음)
  console.error(readFileSync(logPath, 'utf8').split('\n').slice(-20).join('\n'));
  fail(`${tag} API 서버 기동 실패`);
}

let web;
if (needsWeb) {
  try {
    web = await startWeb({ dir, port: webPort, env: { API_BASE_URL: base, COOKIE_SECURE: 'false' }, logPath: join(logDir, 'web.log') });
  } catch (error) {
    await stop();
    if (error.logPath) console.error(readFileSync(error.logPath, 'utf8').split('\n').slice(-20).join('\n'));
    fail(`${tag} Next.js 서버 기동 실패: ${error.message}`);
  }
}

const run = spawnSync(process.execPath, [script, logPath, '--expect', expect], {
  env: { PATH: process.env.PATH, API_BASE: base, WEB_BASE: webBase },
  encoding: 'utf8',
});
await web?.stop();
await stop();

const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
console.log(output);

const lines = (run.stdout ?? '').split('\n');
const title = lines[0] ?? `결함 ${number}`;
const verdict = lines.find((line) => line.startsWith('판정: '))?.slice('판정: '.length) ?? '판정 없음';
const ok = run.status === 0;
const detail = lines.filter((line) => line.startsWith('- ') || line.startsWith('    → '));

summarize([
  ...(expect === 'vulnerable' ? [`### ${title}`, ''] : []),
  `**${expect === 'vulnerable' ? '결함 태그' : '수정 태그'} \`${tag}\` 재현**`,
  '',
  `${verdict.startsWith('양호') ? '✅' : '❌'} 판정: ${verdict} — ${ok ? '기대와 일치' : `⚠️ **기대(${LABEL[expect]})와 불일치**`}`,
  '',
  '```',
  ...detail,
  '```',
  '',
]);

process.exit(ok ? 0 : (run.status ?? 1));
