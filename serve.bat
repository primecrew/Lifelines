@echo off
rem Family Lifelines by PrimeCrew Software - serve locally, then open http://localhost:8000
cd /d "%~dp0"
echo Open http://localhost:8000  (Ctrl+C to stop)
py -m http.server 8000 || python -m http.server 8000
