#!/bin/sh
# Builds the browser-only version and publishes it as the gh-pages branch.
set -e
cd "$(dirname "$0")"
npx vite build --mode pages
url=$(git remote get-url origin)
out=$(mktemp -d)
cp -R dist-pages/nightly/. "$out"
touch "$out/.nojekyll"
cd "$out"
git init -q -b gh-pages
git add -A
git commit -q -m "Publish site"
git push -f "$url" gh-pages
