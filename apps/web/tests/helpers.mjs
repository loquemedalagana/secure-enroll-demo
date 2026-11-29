// 웹의 테스트가 함께 쓰는 도구다. DB에 연결한 API와 Next.js 서버를 띄운다.
// 실행 전: apps/api에서 npm ci --ignore-scripts, npm run db:generate, npm run build, npm run db:migrate, npm run db:seed
//          apps/web에서 npm ci, npm run build
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exampleEnv, startApi, startWeb } from '../../../.github/scripts/up.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// API와 Next.js 서버를 띄우고, Next.js 서버의 주소(base)와 API와 Next.js 서버를 종료하는 함수(stop)를 반환한다.
// API의 DATABASE_URL과 TOKEN_SECRET은 환경 변수에 있으면 환경 변수의 값을 쓰고, 없으면 apps/api/.env.example의 값을 쓴다.
// API와 Next.js 서버의 출력은 임시 폴더의 파일에만 저장한다.
export async function startServers({ apiPort, webPort }) {
  const example = exampleEnv(join(repo, 'apps/api'));
  const apiEnv = {
    DATABASE_URL: process.env.DATABASE_URL ?? example.DATABASE_URL,
    TOKEN_SECRET: process.env.TOKEN_SECRET ?? example.TOKEN_SECRET,
  };
  const webEnv = { API_BASE_URL: `http://127.0.0.1:${apiPort}`, COOKIE_SECURE: 'false' };
  const logDir = mkdtempSync(join(tmpdir(), 'web-test-'));
  const api = await startApi({ dir: repo, port: apiPort, env: apiEnv, logPath: join(logDir, 'api.log') });
  try {
    const web = await startWeb({ dir: repo, port: webPort, env: webEnv, logPath: join(logDir, 'web.log') });
    return {
      base: `http://127.0.0.1:${webPort}`,
      stop: async () => {
        await web.stop();
        await api.stop();
      },
    };
  } catch (error) {
    await api.stop();
    throw error;
  }
}
