#!/usr/bin/env bash
# 그림 렌더링 — 승원 맥에서 실행 (mmdc + 맥의 Google Chrome)
#   ./render_figures.sh                 : 03_writing/diagrams/ 의 .mmd 전부
#   ./render_figures.sh 01_scope ...    : 지정한 그림만
# 설정: 03_writing/diagrams/mermaid.json (색·글꼴·htmlLabels=false — 글자 잘림 방지)
set -euo pipefail
cd "$(dirname "$0")/../03_writing/diagrams"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -x "$CHROME" ] || { echo "!! Google Chrome 이 없다: $CHROME"; exit 1; }
command -v mmdc >/dev/null || { echo "!! mmdc 가 없다: brew install mermaid-cli"; exit 1; }
PP=$(mktemp); printf '{"executablePath": "%s"}\n' "$CHROME" > "$PP"
FIGS=("$@")
if [ ${#FIGS[@]} -eq 0 ]; then
  for f in *.mmd; do FIGS+=("${f%.mmd}"); done
fi
for f in "${FIGS[@]}"; do
  echo "== $f"
  mmdc -c mermaid.json -p "$PP" -i "$f.mmd" -o "$f.svg" -b white
done
rm -f "$PP"
ls -la "${FIGS[@]/%/.svg}"
