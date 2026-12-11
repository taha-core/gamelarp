@echo off
rem Stops the GameLarp server and its MySQL database.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1" %*
