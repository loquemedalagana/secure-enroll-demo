// 수정 태그의 테스트를 결함 태그(실패 기대)와 수정 태그(전체 통과 기대)에 실행한 결과를 판정하고 Summary에 기록한다.
// 사용법: node .github/scripts/defects/regression.mjs <결함 번호> <defect|fix> <테스트 출력 파일>
import { appendFileSync, readFileSync } from 'node:fs';
import { failedTable, parseTestOutput } from '../test-output.mjs';

const [number, state, file] = process.argv.slice(2);
if (!/^\d+$/.test(number ?? '') || !['defect', 'fix'].includes(state) || !file) {
  console.error('사용법: node .github/scripts/defects/regression.mjs <결함 번호> <defect|fix> <테스트 출력 파일>');
  process.exit(2);
}

function finish(lines, code) {
  const text = lines.join('\n');
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`);
  process.exit(code);
}

const tag = state === 'defect' ? `v2-defect-${number}` : `v2-fix-${number}`;
const title = `**${state === 'defect' ? '결함 태그' : '수정 태그'} \`${tag}\` 회귀 테스트**`;
const RENAMED_AFTER_FIX = ['1', '2', '3', '4', '5', '6', '7', '8'];
const note = RENAMED_AFTER_FIX.includes(number)
  ? ['', `참고: 표의 테스트 이름은 \`v2-fix-${number}\` 태그 시점의 이름이며, \`main\`에서는 이후 일부 정리되었습니다.`]
  : [];

const result = parseTestOutput(readFileSync(file, 'utf8'));
if (result === null) finish([title, '', '⚠️ 테스트 결과 건수를 파싱하지 못했습니다.'], 2);

const { tests, pass, fail, failed, reasons } = result;
if (state === 'defect') {
  const ok = fail > 0;
  finish(
    ok
      ? [title, '', `❌ ${tests}건 중 ${fail}건 실패 — 결함 코드이므로 기대와 일치`, '', ...failedTable(failed, reasons), ...note]
      : [title, '', `✅ ${tests}건 전체 통과 — ⚠️ **기대와 불일치** (결함을 잡는 테스트 실패 없음)`],
    ok ? 0 : 1,
  );
}

const ok = fail === 0;
finish(
  ok
    ? [title, '', `✅ ${tests}건 전체 통과 — 기대와 일치`]
    : [title, '', `❌ ${tests}건 중 ${pass}건 통과, ${fail}건 실패 — ⚠️ **기대와 불일치**`, '', ...failedTable(failed, reasons), ...note],
  ok ? 0 : 1,
);
