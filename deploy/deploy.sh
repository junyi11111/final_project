#!/usr/bin/env bash
# JCloud 서버에서 실행: 최신 코드 받기 → 설치 → 빌드 → API 재시작
# 사전 준비(최초 1회): ~/secrets/firebase-key.json, server/.env, client/.env.production.local (README 참고)
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
(cd server && npm ci --omit=dev --silent)
(cd client && npm ci --silent && npm run build)
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save
# 재시작이 끝나 API가 응답할 때까지 기다린 뒤 완료로 판단한다 (배포 직후 502 방지)
for i in $(seq 1 30); do
  if curl -fs http://127.0.0.1:3000/api/health >/dev/null; then
    echo "deployed $(git rev-parse --short HEAD) (healthy after ${i}s)"
    exit 0
  fi
  sleep 1
done
echo "API did not become healthy within 30s" >&2
pm2 logs rental-api --nostream --lines 30 >&2
exit 1
