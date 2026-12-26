// 패킷 캡처: Next.js 서버와 API 사이(구간 2), API와 DB 사이(구간 3)의 패킷에 비밀번호, access token, refresh token이 평문으로 포함되는지 센다.
//
// 사용법: node .github/scripts/packet-capture.mjs
//   실행 전: apps/api에서 npm ci --ignore-scripts, npm run db:generate, npm run build
//            apps/web에서 npm ci, npm run build
//   필요한 도구: docker, node, npm
//
// 스크립트는 다음 순서로 실행한다.
//   1. 도커 네트워크 하나에 DB, API, Next.js 서버 컨테이너를 띄운다. API와 Next.js 서버의 컨테이너는 호스트에서 빌드한 결과물을 읽는다.
//   2. 마이그레이션과 시드가 끝난 뒤에, nicolaka/netshoot 컨테이너를 DB와 API 컨테이너의 네트워크 네임스페이스에 붙여 tcpdump로 패킷을 캡처한다.
//      구간 2는 API 컨테이너의 tcp port 4000, 구간 3은 DB 컨테이너의 tcp port 5432다.
//   3. 브라우저의 역할로 로그인하고, session 쿠키를 지운 뒤 refresh 쿠키만으로 /enrollments를 요청한다. 미들웨어가 refresh token을 교체한다.
//   4. pcap 파일에서 값이 포함된 횟수를 세어 출력한다. 값은 출력하지 않는다.
//   5. 기대한 결과와 다르면 종료 코드 1로 끝난다.
//      구간 2: 로그인에 쓴 비밀번호, access token, refresh token이 각각 1회 이상.
//      구간 3: refresh token 0회, refresh token의 SHA-256 해시(hex) 1회 이상, 로그인에 쓴 비밀번호 0회, access token 0회.
//      전화번호는 두 구간 모두 횟수만 출력하고 결과를 판정하는 조건에 넣지 않는다.
//
// pcap 파일에는 access token, refresh token, 비밀번호, 전화번호 값이 포함된다.
// 그래서 pcap 파일은 임시 폴더에만 저장하고, 실패한 경우에도 끝나기 전에 삭제한다. 커밋하거나 CI에서 artifact로 올리지 않는다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const HOST = '127.0.0.1';

// 태그는 사람이 읽기 위한 표기이고, 실제로 받는 이미지는 다이제스트가 정한다(amd64·arm64 공통 인덱스).
const PG_IMAGE = 'postgres:18.7-alpine3.24@sha256:0115267ab5a509022df9319c77be365cef335adb71556c75f60f5360ee247e71';
const NODE_IMAGE = 'node:24.11.1-alpine3.22@sha256:2867d550cf9d8bb50059a0fff528741f11a84d985c732e60e19e8e75c7239c43';
const NETSHOOT_IMAGE = 'nicolaka/netshoot:v0.14@sha256:7f08c4aff13ff61a35d30e30c5c1ea8396eac6ab4ce19fd02d5a4b3b5d0d09a2';

// 컨테이너와 네트워크의 이름. 실행할 때마다 같은 이름을 쓰고, 시작하기 전과 끝난 뒤에 지운다.
const NET = 'packet-capture-net';
const C = { db: 'packet-capture-db', api: 'packet-capture-api', web: 'packet-capture-web', seg2: 'packet-capture-seg2', seg3: 'packet-capture-seg3' };
// DB, API, Next.js 서버의 포트는 127.0.0.1에만 연다.
const PORT = { db: 55950, api: 4950, web: 3950 };
// 러너나 로컬과 함께 사라지는 DB의 더미 값이다.
const DB = { user: 'enroll', password: 'dummy-capture-only', name: 'enroll' };
const TOKEN_SECRET = 'dummy-capture-only-token-secret-0000';
const USERNAME = 'student1';
const PASSWORD = `${USERNAME}-pass`;
// 시드에서 student1의 신청(e1)에 넣은 전화번호다.
const PHONE = '010-0000-0001';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function docker(args, { allowFail = false } = {}) {
  const r = spawnSync('docker', args, { encoding: 'utf8' });
  if (r.status !== 0 && !allowFail) throw new Error(`docker ${args.slice(0, 2).join(' ')} 실패: ${(r.stderr ?? '').trim().split('\n')[0]}`);
  return (r.stdout ?? '').trim();
}

function removeContainers() {
  for (const name of Object.values(C)) docker(['rm', '-f', name], { allowFail: true });
  docker(['network', 'rm', NET], { allowFail: true });
}

async function waitHttp(url) {
  for (let i = 0; i < 300; i++) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {
      // 서버가 아직 연결을 받지 않는다.
    }
    await sleep(200);
  }
  throw new Error(`${url}이 응답하지 않습니다.`);
}

// pcap 파일(linktype 1, Ethernet)에서 IPv4 TCP 패킷의 포트와 payload를 읽는다.
function readPcap(path) {
  const file = readFileSync(path);
  const linkType = file.readUInt32LE(20);
  const packets = [];
  for (let at = 24; at + 16 <= file.length; ) {
    const length = file.readUInt32LE(at + 8);
    const frame = file.subarray(at + 16, at + 16 + length);
    at += 16 + length;
    if (linkType !== 1 || frame.length < 34 || frame.readUInt16BE(12) !== 0x0800) continue;
    const ip = frame.subarray(14);
    if (ip[9] !== 6) continue;
    const tcp = ip.subarray((ip[0] & 0x0f) * 4, ip.readUInt16BE(2));
    packets.push({ srcPort: tcp.readUInt16BE(0), dstPort: tcp.readUInt16BE(2), payload: tcp.subarray((tcp[12] >> 4) * 4) });
  }
  return packets;
}

function countIn(buffer, value) {
  const needle = Buffer.from(value);
  let total = 0;
  for (let at = buffer.indexOf(needle); at !== -1; at = buffer.indexOf(needle, at + 1)) total++;
  return total;
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// Set-Cookie 헤더를 받아 다음 요청의 Cookie 헤더를 만든다. Max-Age가 0 이하인 쿠키는 지운다.
class CookieJar {
  cookies = new Map();
  absorb(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';').map((part) => part.trim());
      const name = pair.slice(0, pair.indexOf('='));
      const maxAge = attributes.find((a) => a.toLowerCase().startsWith('max-age='));
      if (maxAge && Number(maxAge.split('=')[1]) <= 0) this.cookies.delete(name);
      else this.cookies.set(name, pair.slice(name.length + 1));
    }
  }
  header() {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }
}

const pcapDir = mkdtempSync(join(tmpdir(), 'packet-capture-'));
const values = { password: PASSWORD, access: new Set(), refresh: new Set() };
let failed = false;
// GitHub Actions의 Summary에 쓸 표의 행이다. 횟수와 판정만 넣고, 값은 넣지 않는다.
const summaryRows = [];
let errorMessage = '';
// 컨테이너와 pcap 파일을 저장한 임시 폴더를 삭제한다. 스크립트가 끝날 때와 SIGINT, SIGTERM을 받았을 때 호출한다.
function cleanup() {
  removeContainers();
  rmSync(pcapDir, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    cleanup();
    process.exit(1);
  });
}
removeContainers();
try {
  docker(['network', 'create', NET]);
  docker(['run', '-d', '--name', C.db, '--network', NET, '-e', `POSTGRES_USER=${DB.user}`, '-e', `POSTGRES_PASSWORD=${DB.password}`, '-e', `POSTGRES_DB=${DB.name}`, '-p', `${HOST}:${PORT.db}:5432`, PG_IMAGE]);
  for (let i = 0; spawnSync('docker', ['exec', C.db, 'pg_isready', '-U', DB.user, '-d', DB.name, '-h', '127.0.0.1']).status !== 0; i++) {
    if (i > 120) throw new Error('DB 컨테이너가 시작되지 않았습니다.');
    await sleep(500);
  }

  // 마이그레이션과 시드는 패킷을 캡처하기 전에 호스트에서 실행한다. 시드는 전화번호와 비밀번호 해시를 DB에 보낸다.
  const hostDb = `postgresql://${DB.user}:${DB.password}@${HOST}:${PORT.db}/${DB.name}`;
  for (const script of ['db:migrate', 'db:seed']) {
    const r = spawnSync('npm', ['run', script], { cwd: join(repo, 'apps/api'), env: { ...process.env, DATABASE_URL: hostDb }, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`npm run ${script} 실패`);
  }

  // tcpdump는 -Z root로 실행해서, 권한을 낮춘 뒤 pcap 파일을 만들지 못하는 경우를 없앤다.
  const capture = (name, target, file, port) =>
    docker(['run', '-d', '--name', name, '--net', `container:${target}`, '--cap-add', 'NET_ADMIN', '--cap-add', 'NET_RAW', '-v', `${pcapDir}:/out`, NETSHOOT_IMAGE, 'tcpdump', '-Z', 'root', '-nn', '-U', '-i', 'eth0', '-w', `/out/${file}`, 'tcp', 'port', String(port)]);
  capture(C.seg3, C.db, 'seg3.pcap', 5432);

  const containerDb = `postgresql://${DB.user}:${DB.password}@${C.db}:5432/${DB.name}`;
  docker(['run', '-d', '--name', C.api, '--network', NET, '-v', `${join(repo, 'apps/api')}:/app:ro`, '-w', '/app', '-e', `DATABASE_URL=${containerDb}`, '-e', `TOKEN_SECRET=${TOKEN_SECRET}`, '-e', 'PORT=4000', '-p', `${HOST}:${PORT.api}:4000`, NODE_IMAGE, 'node', 'dist/main.js']);
  capture(C.seg2, C.api, 'seg2.pcap', 4000);
  await waitHttp(`http://${HOST}:${PORT.api}/health/live`);
  docker(['run', '-d', '--name', C.web, '--network', NET, '-v', `${join(repo, 'apps/web')}:/app`, '-w', '/app', '-e', `API_BASE_URL=http://${C.api}:4000`, '-e', 'COOKIE_SECURE=false', '-e', 'NEXT_TELEMETRY_DISABLED=1', '-p', `${HOST}:${PORT.web}:3000`, NODE_IMAGE, 'node', 'node_modules/next/dist/bin/next', 'start', '-H', '0.0.0.0', '-p', '3000']);
  const web = `http://${HOST}:${PORT.web}`;
  await waitHttp(`${web}/login`);

  // 브라우저의 역할: 로그인 → session 쿠키와 refresh 쿠키로 /enrollments → session 쿠키 없이 /enrollments(미들웨어가 교체).
  const jar = new CookieJar();
  const login = await fetch(`${web}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: USERNAME, password: PASSWORD }) });
  jar.absorb(login);
  await login.text();
  values.access.add(jar.cookies.get('session'));
  values.refresh.add(jar.cookies.get('refresh'));
  const first = await fetch(`${web}/enrollments`, { headers: { cookie: jar.header() }, redirect: 'manual' });
  await first.text();
  // access token의 페이로드는 sub와 exp(초)다. 로그인과 같은 1초 안에 교체하면 access token이 같은 값이 되므로 1.5초 기다린다.
  await sleep(1500);
  jar.cookies.delete('session');
  const second = await fetch(`${web}/enrollments`, { headers: { cookie: jar.header() }, redirect: 'manual' });
  jar.absorb(second);
  await second.text();
  values.access.add(jar.cookies.get('session'));
  values.refresh.add(jar.cookies.get('refresh'));
  console.log(`POST /api/login 상태 코드 ${login.status}, GET /enrollments 상태 코드 ${first.status}, GET /enrollments(refresh 쿠키만) 상태 코드 ${second.status}`);
  if (login.status !== 200 || first.status !== 200 || second.status !== 200 || values.access.size !== 2 || values.refresh.size !== 2) {
    throw new Error('로그인과 refresh token 교체가 끝나지 않았습니다.');
  }

  // tcpdump가 마지막 패킷을 파일에 쓸 시간을 둔 뒤에 멈춘다.
  await sleep(1000);
  docker(['stop', '-t', '5', C.seg2, C.seg3]);

  const access = [...values.access];
  const refresh = [...values.refresh];
  const targets = {
    '로그인에 쓴 비밀번호': [values.password],
    'access token': access,
    'refresh token': refresh,
    'refresh token의 SHA-256 해시(hex)': refresh.map(sha256),
    '전화번호': [PHONE],
  };
  const segments = [
    { label: '구간 2(Next.js 서버와 API 사이, tcp port 4000)', file: 'seg2.pcap', expect: { '로그인에 쓴 비밀번호': '1회 이상', 'access token': '1회 이상', 'refresh token': '1회 이상' } },
    { label: '구간 3(API와 DB 사이, tcp port 5432)', file: 'seg3.pcap', expect: { 'refresh token': '0회', 'refresh token의 SHA-256 해시(hex)': '1회 이상', '로그인에 쓴 비밀번호': '0회', 'access token': '0회' } },
  ];
  for (const segment of segments) {
    const packets = readPcap(join(pcapDir, segment.file));
    const payload = Buffer.concat(packets.map((p) => p.payload));
    console.log(`\n${segment.label}: 패킷 ${packets.length}개`);
    for (const [name, list] of Object.entries(targets)) {
      const count = list.reduce((total, value) => total + countIn(payload, value), 0);
      const expect = segment.expect[name];
      const ok = expect === undefined || (expect === '0회' ? count === 0 : count >= 1);
      if (!ok) failed = true;
      console.log(`  ${name}: ${count}회${expect ? ` (기대: ${expect}, ${ok ? '통과' : '실패'})` : ' (횟수만 출력)'}`);
      summaryRows.push(`| ${segment.label} | ${name} | ${count}회 | ${expect ?? '횟수만 출력'} | ${expect ? (ok ? '통과' : '실패') : '-'} |`);
    }
  }
} catch (error) {
  failed = true;
  errorMessage = error.message;
  console.error(error.message);
} finally {
  cleanup();
  console.log(`\npcap 파일을 저장한 임시 폴더를 삭제했습니다: ${existsSync(pcapDir) ? '아니요' : '예'}`);
}

// GitHub Actions에서 실행하면 결과 표를 job의 Summary에 쓴다. 로컬에서는 GITHUB_STEP_SUMMARY가 없으므로 쓰지 않는다.
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      '### 패킷 캡처',
      '',
      failed ? `**실패**: ${errorMessage || '기대한 결과와 다른 항목이 있습니다.'}` : '두 구간의 결과가 모두 기대한 결과와 같습니다.',
      '',
      '패킷에 값이 포함된 횟수입니다. 값은 출력하지 않습니다. 구간을 암호화하지 않았으므로 구간 2에서는 비밀번호, access token, refresh token이 평문으로 보입니다.',
      '',
      '| 구간 | 값 | 포함된 횟수 | 기대한 결과 | 판정 |',
      '|---|---|---|---|---|',
      ...summaryRows,
      '',
    ].join('\n'),
  );
}
process.exit(failed ? 1 : 0);
