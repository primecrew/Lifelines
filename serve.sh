#!/bin/sh
# Family Lifelines by PrimeCrew Software - serve locally, then open http://localhost:8000
cd "$(dirname "$0")"
echo "Open http://localhost:8000  (Ctrl+C to stop)"
python3 -m http.server 8000 2>/dev/null || python -m http.server 8000
