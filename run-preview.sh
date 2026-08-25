#!/usr/bin/env bash
# Chạy nhanh preview trong sandbox: API (Node) :3000 + Angular dev server :4200
set -e
cd "$(dirname "$0")"

echo "== Cài phụ thuộc preview-api (nếu thiếu) =="
cd preview-api
[ -d node_modules ] || npm install --no-audit --no-fund
node make-sample-docx.mjs sample-giao-ban.docx >/dev/null 2>&1 || true
node server.mjs &
API_PID=$!
cd ..

echo "== Chạy Angular dev server =="
cd src/A25.Problem.Web
[ -d node_modules ] || npm install --no-audit --no-fund
npx ng serve --host 0.0.0.0 --port 4200 &
WEB_PID=$!

trap "kill $API_PID $WEB_PID 2>/dev/null" EXIT
wait
