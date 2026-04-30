@echo off
echo ========================================================
echo Starting CONVICTION Application...
echo ========================================================

echo.
echo Starting Backend API...
start "Conviction Backend" cmd /k "cd backend && title Conviction Backend && call .venv\Scripts\activate && python main.py"

echo.
echo Starting Next.js Frontend...
start "Conviction Frontend" cmd /k "cd frontend && title Conviction Frontend && npm run dev"

echo.
echo Both servers are starting up in separate windows.
echo The frontend will be available at http://localhost:3000
echo The backend API will be available at http://localhost:8000
echo.
