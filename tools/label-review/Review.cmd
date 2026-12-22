@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
if not exist "Label review\logs" mkdir "Label review\logs"
where node >nul 2>nul || goto :missing
node tools\label-review\run.mjs --local --open %*
if errorlevel 1 goto :failed
popd
exit /b 0
:missing
echo Node.js 22 or later is required. > "Label review\logs\latest.log"
:failed
echo Review failed. See "Label review\logs\latest.log".
popd
pause
exit /b 1
