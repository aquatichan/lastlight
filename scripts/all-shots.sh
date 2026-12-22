#!/bin/bash
# All moments for one screen size, photographed in parallel. Usage: scripts/all-shots.sh <outDir> <size>
for g in "title plate" "ping choice trip" "reel sleeper ship" "sleep wake tired" "gate bridge" "coast dawn" "ending"; do
  timeout 70 node scripts/shots.mjs "$1" "$2" $g &
done
wait
