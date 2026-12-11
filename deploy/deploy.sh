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
echo "deployed $(git rev-parse --short HEAD)"
