// node --test 출력에서 건수와 실패 테스트 이름·요약 사유를 추출해 GITHUB_STEP_SUMMARY에 기록한다.
// 사용법: node .github/scripts/test-summary.mjs <제목> <테스트 출력 파일>
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { failedTable, parseTestOutput } from './test-output.mjs';

const [title, file] = process.argv.slice(2);
if (!title || !file) {
  console.error('사용법: node .github/scripts/test-summary.mjs <제목> <테스트 출력 파일>');
  process.exit(2);
}

function build() {
  if (!existsSync(file)) return ['테스트 출력 파일이 없습니다. 테스트 단계가 실행되지 않았습니다.'];
  const result = parseTestOutput(readFileSync(file, 'utf8'));
  if (result === null) return ['테스트 결과 건수를 파싱하지 못했습니다. job 로그를 확인하세요.'];
  const { tests, pass, fail, failed, reasons } = result;
  if (fail === 0) return [`${tests}건 전체 통과`];
  return [
    `${tests}건 중 ${pass}건 통과, **${fail}건 실패**`,
    '',
    ...failedTable(failed, reasons),
    ...(failed.length === fail ? [] : ['', `파싱된 실패 항목은 ${failed.length}건입니다. 나머지는 job 로그를 확인하세요.`]),
  ];
}

const report = [`### ${title}`, '', ...build(), ''].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
else console.log(report);
