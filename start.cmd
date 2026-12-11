@echo off
rem Starts GameLarp (MySQL + Spring Boot) and opens it in the browser. Ctrl+C stops the server.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" %*
