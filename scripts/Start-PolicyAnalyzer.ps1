#Requires -Version 7.0
# Serves the app on this computer only. Press Ctrl+C to stop.
param([int]$Port = 8765, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app')) + [IO.Path]::DirectorySeparatorChar
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript'; '.css'='text/css'; '.json'='application/json'
    '.svg'='image/svg+xml'; '.png'='image/png'; '.ico'='image/x-icon'; '.woff2'='font/woff2'; '.txt'='text/plain'; '.ps1'='text/plain' }
$listener = [Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Policy Analyzer: http://localhost:$Port/  (Ctrl+C to stop)"
if (-not $NoBrowser) { Start-Process "http://localhost:$Port/" }
try {
    while ($listener.IsListening) {
        $pending = $listener.GetContextAsync()
        while (-not $pending.Wait(250)) { }
        $context = $pending.Result
        $response = $context.Response
        try {
            $relative = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
            $file = [IO.Path]::GetFullPath((Join-Path $root $relative))
            if ([IO.Directory]::Exists($file)) { $file = Join-Path $file 'index.html' }
            $response.Headers['Content-Security-Policy'] = "connect-src 'self'; frame-ancestors 'none'"
            $response.Headers['X-Content-Type-Options'] = 'nosniff'
            if ($context.Request.HttpMethod -notin 'GET', 'HEAD') { $response.StatusCode = 405 }
            elseif (-not $file.StartsWith($root) -or -not [IO.File]::Exists($file)) { $response.StatusCode = 404 }
            else {
                $type = $types[[IO.Path]::GetExtension($file).ToLowerInvariant()]
                $response.ContentType = $type ? $type : 'application/octet-stream'
                $bytes = [IO.File]::ReadAllBytes($file)
                $response.ContentLength64 = $bytes.Length
                if ($context.Request.HttpMethod -eq 'GET') { $response.OutputStream.Write($bytes, 0, $bytes.Length) }
            }
        } catch { Write-Warning $_.Exception.Message }
        finally { try { $response.Close() } catch { } }
    }
} finally { $listener.Close() }
