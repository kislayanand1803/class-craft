@echo off
start "Timetable Solver (FastAPI)" cmd /k "cd /d %~dp0solver && .\venv\Scripts\activate && uvicorn main:app --reload --port 8000"
start "Timetable Frontend (Vite)" cmd /k "cd /d %~dp0frontend && npm run dev"