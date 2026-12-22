@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
node tools\label-review\run.mjs --copy %*
if errorlevel 1 (
  echo Copy failed. See "Label review\logs\latest.log".
  popd
  pause
  exit /b 1
)
if "%~1"=="" start "" "Label review\website\ui-review"
popd
exit /b 0
