@echo off
call "%~dp0tools\label-review\Copy-to-Website.cmd" %*
exit /b %errorlevel%
