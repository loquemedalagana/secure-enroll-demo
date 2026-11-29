// 로컬에서 DB, API, Next.js 서버를 한 번에 띄운다. 끝낼 때는 Ctrl+C를 누른다.
//
// 사용법: node .github/scripts/up.mjs [앱이 있는 폴더]
//   폴더를 지정하지 않으면 이 스크립트가 있는 저장소의 루트를 쓴다. 폴더를 지정하면 <폴더>/apps/api와 <폴더>/apps/web의 코드를 띄운다.
//   필요한 도구: docker, node, npm
//
// 스크립트는 다음 순서로 실행한다.
//   1. apps/api와 apps/web에서 설치와 빌드를 실행한다. 설치(npm ci)는 node_modules 폴더가 없을 때만 실행한다.
//   2. compose.yaml의 PostgreSQL을 띄우고 마이그레이션과 시드를 실행한다. 시드는 DB의 데이터를 지우고 다시 넣는다.
//   3. API와 Next.js 서버를 띄운다.
//
// 스크립트는 앱의 환경 변수(DATABASE_URL, TOKEN_SECRET, API_BASE_URL 등)의 값을 각 앱의 .env.example에서 읽는다. 값은 모두 더미다.
// 셸에 같은 이름의 환경 변수가 있어도 .env.example의 값을 쓴다.
// 시드가 DB의 데이터를 지우므로, DATABASE_URL은 compose.yaml의 PostgreSQL만 가리켜야 하기 때문이다.
//
// 스크립트는 API와 Next.js 서버의 출력을 임시 폴더의 파일에만 저장한다.
// 화면에는 API의 요청 로그 줄에서 method, path, status 세 필드만 출력한다.
// 결함이 있는 코드는 토큰과 비밀번호를 서버 로그에 기록할 수 있기 때문이다.
//
// startApi와 startWeb은 다른 스크립트가 import해서 쓸 수 있고, 설치와 빌드를 실행하지 않는다.
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, fstatSync, mkdtempSync, openSync, readFileSync, readSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const HOST = '127.0.0.1';
const WEB_PORT = 3000;
// docker compose는 프로젝트 이름을 지정하지 않으면 compose.yaml이 있는 폴더의 이름을 프로젝트 이름으로 쓴다.
// 폴더의 이름이 달라도 같은 DB 컨테이너를 쓰도록 프로젝트 이름을 고정한다.
const COMPOSE_PROJECT = 'secure-enroll-demo';

// 앱 폴더의 .env.example에 적힌 이름과 값을 객체로 반환한다.
export function exampleEnv(appDir) {
  return parseEnv(readFileSync(join(appDir, '.env.example'), 'utf8'));
}

// <dir>/apps/api의 빌드한 결과물(dist/main.js)을 띄우고, API가 GET /health/live에 200으로 응답할 때까지 기다린다.
// env에는 DATABASE_URL과 TOKEN_SECRET이 있어야 한다. API의 출력은 logPath 파일에만 저장한다.
export function startApi({ dir, port, env, logPath }) {
  return start({
    name: 'API',
    cwd: resolve(dir, 'apps/api'),
    args: ['dist/main.js'],
    env: { ...env, PORT: String(port) },
    port,
    path: '/health/live',
    logPath,
  });
}

// <dir>/apps/web의 빌드한 결과물(.next)을 next start로 띄우고, Next.js 서버가 GET /login에 200으로 응답할 때까지 기다린다.
// Next.js 서버는 127.0.0.1에서만 연결을 받는다. Next.js 서버의 출력은 logPath 파일에만 저장한다.
export function startWeb({ dir, port, env, logPath }) {
  return start({
    name: 'Next.js 서버',
    cwd: resolve(dir, 'apps/web'),
    args: ['node_modules/next/dist/bin/next', 'start', '-H', HOST, '-p', String(port)],
    // Next.js가 외부로 통계를 보내지 않게 한다(k8s/Dockerfile과 같다).
    env: { ...env, NEXT_TELEMETRY_DISABLED: '1' },
    port,
    path: '/login',
    logPath,
  });
}

// start()는 서버를 띄우지 못하면 Error를 throw한다. Error의 logPath에는 띄우지 못한 서버의 출력을 저장한 파일의 경로가 들어 있다.
async function start({ name, cwd, args, env, port, path, logPath }) {
  // 같은 포트에서 다른 프로세스가 응답하면, start()는 새로 띄운 서버가 응답했다고 오판한다. 그래서 서버를 띄우기 전에 포트를 확인한다.
  if (await isListening(port)) throw new Error(`${name}: 다른 프로세스가 ${port}번 포트를 쓰고 있습니다.`);

  const fd = openSync(logPath, 'a');
  // 서버 프로세스에는 PATH와 env의 환경 변수만 전달한다. 셸의 다른 환경 변수는 전달하지 않는다.
  const child = spawn(process.execPath, args, {
    cwd,
    env: { PATH: process.env.PATH, ...env },
    stdio: ['ignore', fd, fd],
  });
  closeSync(fd);

  const stop = () => stopChild(child);
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null || child.signalCode !== null) break;
    try {
      if ((await fetch(`http://${HOST}:${port}${path}`)).ok) return { child, stop };
    } catch {}
    await sleep(100);
  }
  await stop();
  throw Object.assign(new Error(`${name}: 서버가 시작되지 않았습니다.`), { logPath });
}

function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((done) => {
    child.once('exit', done);
    child.kill('SIGTERM');
  });
}

function isListening(port) {
  return new Promise((done) => {
    const socket = connect({ host: HOST, port });
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });
}

function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

function lastLines(text, count = 20) {
  return text.trimEnd().split('\n').slice(-count).join('\n');
}

// 여기부터는 이 파일을 직접 실행할 때만 쓰는 코드다.

// 명령을 실행하고 끝날 때까지 기다린다. 명령이 실패하면 Error를 throw한다. Error의 output에는 실패한 명령의 출력이 들어 있다.
function run(cwd, command, args, env = {}) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' });
  if (result.status === 0) return;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`;
  throw Object.assign(new Error(`명령이 실패했습니다: ${command} ${args.join(' ')} (${cwd})`), { output });
}

// 설치와 빌드를 실행한다. steps는 설치한 뒤에 실행할 npm 스크립트의 이름이다.
function prepare(appDir, label, installArgs, steps, env) {
  const install = !existsSync(join(appDir, 'node_modules'));
  console.log(`준비: ${label} ${install ? '설치, 빌드' : '빌드'}`);
  if (install) run(appDir, 'npm', installArgs, env);
  for (const step of steps) run(appDir, 'npm', ['run', step], env);
}

// follow는 logPath 파일에 새로 추가된 줄을 0.3초마다 읽고, 줄마다 onLine을 호출한다. follow를 호출하기 전부터 파일에 있던 줄에는 onLine을 호출하지 않는다.
function follow(logPath, onLine) {
  const fd = openSync(logPath, 'r');
  const buffer = Buffer.alloc(64 * 1024);
  let position = fstatSync(fd).size;
  let rest = '';
  return setInterval(() => {
    let length;
    while ((length = readSync(fd, buffer, 0, buffer.length, position)) > 0) {
      position += length;
      const lines = (rest + buffer.toString('utf8', 0, length)).split('\n');
      rest = lines.pop();
      lines.forEach(onLine);
    }
  }, 300);
}

// API의 요청 로그는 요청 하나마다 JSON 한 줄이다(apps/api/src/common/request-log.ts).
// printRequest는 요청 로그의 줄에서 method, path, status만 화면에 출력한다. JSON이 아닌 줄과 다른 필드는 출력하지 않는다.
function printRequest(line) {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return;
  }
  if (typeof entry?.method !== 'string' || typeof entry.path !== 'string' || typeof entry.status !== 'number') return;
  // 터미널은 제어 문자를 명령으로 해석할 수 있다. 그래서 공백과 제어 문자, ASCII가 아닌 문자는 '?'로 바꿔 출력한다.
  const printable = (text) => text.replace(/[^\x21-\x7e]/g, '?');
  console.log(`API  ${printable(entry.method)} ${printable(entry.path)}  ${entry.status}`);
}

async function main() {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const dir = resolve(process.argv[2] ?? repo);
  const apiDir = join(dir, 'apps/api');
  const webDir = join(dir, 'apps/web');
  for (const appDir of [apiDir, webDir]) {
    if (!existsSync(join(appDir, '.env.example'))) {
      console.error(`${appDir}에 .env.example이 없습니다.`);
      process.exit(2);
    }
  }
  const apiEnv = exampleEnv(apiDir);
  const webEnv = exampleEnv(webDir);
  const apiPort = Number(apiEnv.PORT ?? 4000);
  const compose = ['compose', '-p', COMPOSE_PROJECT, '-f', join(repo, 'compose.yaml')];
  // 서버가 떠 있는 동안 빌드와 시드를 실행하면, 떠 있는 서버가 쓰는 빌드 결과물과 DB의 데이터가 바뀐다. 그래서 설치와 빌드를 실행하기 전에 포트를 확인한다.
  for (const port of [apiPort, WEB_PORT]) {
    if (await isListening(port)) {
      console.error(`다른 프로세스가 ${port}번 포트를 쓰고 있습니다. 이 스크립트로 띄운 서버가 있으면 먼저 종료하세요.`);
      process.exit(1);
    }
  }

  let api;
  let web;
  let timer;
  let dbStarted = false;
  let stopping = false;

  async function shutdown(code) {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    if (api || web) {
      await web?.stop();
      await api?.stop();
      console.log('API와 Next.js 서버를 종료했습니다.');
    }
    if (dbStarted) {
      spawnSync('docker', [...compose, 'down', '-v'], { stdio: 'ignore' });
      console.log('DB 컨테이너를 삭제했습니다.');
    }
    process.exit(code);
  }
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  try {
    // 의존성의 설치 스크립트는 실행하지 않는다(ci.yml의 api job과 같다).
    prepare(apiDir, 'apps/api', ['ci', '--ignore-scripts'], ['db:generate', 'build'], apiEnv);
    prepare(webDir, 'apps/web', ['ci'], ['build'], { ...webEnv, NEXT_TELEMETRY_DISABLED: '1' });

    // 스크립트를 실행하기 전부터 떠 있던 DB 컨테이너는 스크립트가 끝날 때 삭제하지 않는다.
    const running = spawnSync('docker', [...compose, 'ps', '-q', '--status', 'running', 'db'], { encoding: 'utf8' });
    const wasRunning = running.status === 0 && running.stdout.trim() !== '';
    run(repo, 'docker', [...compose, 'up', '-d', '--wait']);
    dbStarted = !wasRunning;
    const dbHost = new URL(apiEnv.DATABASE_URL).host;
    console.log(
      wasRunning
        ? `DB 컨테이너는 스크립트를 실행하기 전부터 떠 있었습니다: ${dbHost}. 스크립트가 끝날 때 이 컨테이너를 삭제하지 않습니다.`
        : `DB를 띄웠습니다: ${dbHost}`,
    );

    console.log('준비: 마이그레이션, 시드');
    run(apiDir, 'npm', ['run', 'db:migrate'], apiEnv);
    run(apiDir, 'npm', ['run', 'db:seed'], apiEnv);

    const logDir = mkdtempSync(join(tmpdir(), 'up-'));
    const apiLog = join(logDir, 'api.log');
    const webLog = join(logDir, 'web.log');
    api = await startApi({ dir, port: apiPort, env: apiEnv, logPath: apiLog });
    console.log(`API를 띄웠습니다: http://${HOST}:${apiPort}/health/live`);
    web = await startWeb({ dir, port: WEB_PORT, env: webEnv, logPath: webLog });
    console.log(`Next.js 서버를 띄웠습니다: http://${HOST}:${WEB_PORT}/login`);
    console.log(`서버 로그를 저장하는 파일: ${apiLog}, ${webLog}`);
    console.log('끝내려면 Ctrl+C를 누르세요.');

    timer = follow(apiLog, printRequest);
    for (const [name, server] of [['API', api], ['Next.js 서버', web]]) {
      server.child.once('exit', async () => {
        // Ctrl+C를 누르면 터미널은 up.mjs의 프로세스와 API, Next.js 서버의 프로세스에 SIGINT를 보낸다.
        // API와 Next.js 서버가 SIGINT를 받아 종료한 경우에는 아래의 문장을 출력하지 않는다.
        await sleep(300);
        if (stopping) return;
        console.error(`${name}: 서버가 종료됐습니다.`);
        shutdown(1);
      });
    }
  } catch (error) {
    // Ctrl+C로 명령이 중단된 경우에는 SIGINT 처리가 먼저 실행되도록 잠시 기다린다.
    await sleep(300);
    if (stopping) return;
    console.error(error.message);
    // 실패한 이유를 확인할 수 있게 출력의 마지막 20줄을 화면에 출력한다.
    // 스크립트가 이 시점까지 서버에 보낸 요청은 GET /health/live와 GET /login뿐이어서, 이 20줄에는 토큰과 비밀번호가 없다.
    if (error.output) console.error(lastLines(error.output));
    if (error.logPath) console.error(lastLines(readFileSync(error.logPath, 'utf8')));
    await shutdown(1);
  }
}

if (import.meta.main) await main();
