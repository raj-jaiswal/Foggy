# Foggy

## Run Today locally

With dependencies installed, use two Windows PowerShell terminals. The PATH line
uses the checkout-local npm fallback when present.

**Terminal 1 (fixture API)**

```powershell
Set-Location C:\Users\rishi\Foggy-local
$env:Path = "$PWD\.npm-cache;$env:Path"
$env:DATA_MODE = 'fixtures'
npm.cmd run dev:api
```

**Terminal 2 (Next dev server)**

```powershell
Set-Location C:\Users\rishi\Foggy-local
$env:Path = "$PWD\.npm-cache;$env:Path"
$env:NEXT_PUBLIC_API_BASE = 'http://127.0.0.1:3101'
npm.cmd --prefix web run dev -- --hostname 127.0.0.1 --port 3100
```

Open http://127.0.0.1:3100 using that exact origin. The API accepts simple GETs
to `/health` and `/fog/curve?lat=25.5941&lng=85.1376`. Fixtures are the default
and make no provider requests. Stop each process with Ctrl+C.
