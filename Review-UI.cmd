@echo off
call "%~dp0tools\label-review\Review.cmd" %*
exit /b %errorlevel%
