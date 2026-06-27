#!/bin/bash
set -e

cd "$(dirname "$0")"

npx expo export --platform web
vercel dist --prod
