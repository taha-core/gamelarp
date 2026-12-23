@echo off
rem Starts GameLarp (the database + Spring Boot) and opens it in the browser. Ctrl+C stops the server.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" %*
