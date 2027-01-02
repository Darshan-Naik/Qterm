# Installs the latest Qterm on Windows (x64 or ARM64), or replaces the
# installed copy with it, and opens it:
#
#   irm https://qterm.in/install.ps1 | iex
#
# The release workflow attaches this file to every release.

$ErrorActionPreference = "Stop"

function Install-Qterm {
  $Site = if ($env:QTERM_RELEASE_SITE) { $env:QTERM_RELEASE_SITE.TrimEnd("/") } else { "https://github.com/Darshan-Naik/Qterm/releases" }
  $Executable = "q-term.exe"

  # Ensure TLS 1.2+ on Windows PowerShell 5.1.
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  } catch {}

  function Show-Banner {
    $art = @(
      " ██████╗ ████████╗███████╗██████╗ ███╗   ███╗",
      "██╔═══██╗╚══██╔══╝██╔════╝██╔══██╗████╗ ████║",
      "██║   ██║   ██║   █████╗  ██████╔╝██╔████╔██║",
      "██║▄▄ ██║   ██║   ██╔══╝  ██╔══██╗██║╚██╔╝██║",
      "╚██████╔╝   ██║   ███████╗██║  ██║██║ ╚═╝ ██║",
      " ╚══▀▀═╝    ╚═╝   ╚══════╝╚═╝  ╚═╝╚═╝     ╚═╝"
    )
    Write-Host ""
    foreach ($row in $art) { Write-Host $row }
    Write-Host "One calm workspace for every coding agent."
    Write-Host ""
  }

  function Get-Arch {
    $arch = $null
    try {
      $arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
    } catch {}
    if (-not $arch) {
      $arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    }
    switch -Regex ($arch) {
      "^(X64|AMD64)$" { return "amd64" }
      "^ARM64$"       { return "arm64" }
      default         { throw "Qterm on Windows supports x64 and ARM64 (detected: $arch)." }
    }
  }

  function Resolve-LatestTag([string]$ReleaseSite) {
    if ($env:QTERM_VERSION) {
      $v = $env:QTERM_VERSION.TrimStart("v")
      return "v$v"
    }
    $latestUrl = "$ReleaseSite/latest"
    $req = [System.Net.HttpWebRequest]::Create($latestUrl)
    $req.Method = "GET"
    $req.AllowAutoRedirect = $true
    $req.UserAgent = "Qterm-Installer"
    $resp = $req.GetResponse()
    try {
      $finalUri = $resp.ResponseUri.AbsoluteUri
    } finally {
      $resp.Close()
    }
    $tag = $finalUri.TrimEnd("/").Split("/")[-1]
    if (-not $tag.StartsWith("v")) {
      throw "Could not resolve the latest Qterm release tag."
    }
    return $tag
  }

  function Download-File([string]$Url, [string]$OutFile) {
    $prev = $ProgressPreference
    $ProgressPreference = "SilentlyContinue"
    try {
      Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing -Headers @{ "User-Agent" = "Qterm-Installer" }
    } finally {
      $ProgressPreference = $prev
    }
  }

  function Test-QtermRunning([string]$ExePath) {
    $target = [System.IO.Path]::GetFullPath($ExePath)
    $procs = Get-CimInstance Win32_Process -Filter "Name = '$Executable'" -ErrorAction SilentlyContinue
    if (-not $procs) {
      $simple = Get-Process -Name "q-term" -ErrorAction SilentlyContinue
      foreach ($p in $simple) {
        try {
          if ($p.Path -and ([System.IO.Path]::GetFullPath($p.Path) -ieq $target)) { return $true }
        } catch {}
      }
      return $false
    }
    foreach ($p in $procs) {
      if (-not $p.ExecutablePath) { continue }
      if ([System.IO.Path]::GetFullPath($p.ExecutablePath) -ine $target) { continue }
      $cmd = if ($p.CommandLine) { $p.CommandLine } else { "" }
      if ($cmd -match '(^|\s)(mcp|mcp-run|attach)(\s|$)') { continue }
      return $true
    }
    return $false
  }

  function Test-WebView2Installed {
    $keys = @(
      "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
      "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
      "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    )
    foreach ($k in $keys) {
      try {
        $pv = (Get-ItemProperty -Path $k -Name "pv" -ErrorAction Stop).pv
        if ($pv -and $pv -ne "0.0.0.0") { return $true }
      } catch {}
    }
    return $false
  }

  function Add-ToUserPath([string]$Dir) {
    $current = [Environment]::GetEnvironmentVariable("Path", "User")
    $entries = if ($current) { $current.Split(";") | Where-Object { $_ } } else { @() }
    $normalized = $Dir.TrimEnd("\")
    foreach ($e in $entries) {
      if ($e.TrimEnd("\") -ieq $normalized) { return }
    }
    $next = if ($current) { "$current;$normalized" } else { $normalized }
    [Environment]::SetEnvironmentVariable("Path", $next, "User")
    if (($env:Path.Split(";") | Where-Object { $_.TrimEnd("\") -ieq $normalized }).Count -eq 0) {
      $env:Path = "$env:Path;$normalized"
    }
  }

  function Install-Shortcuts([string]$InstallDir) {
    $exePath = Join-Path $InstallDir $Executable
    $iconPath = Join-Path $InstallDir "icon.ico"
    $startMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "Qterm.lnk"
    try {
      $shell = New-Object -ComObject WScript.Shell
      $shortcut = $shell.CreateShortcut($startMenu)
      $shortcut.TargetPath = $exePath
      $shortcut.WorkingDirectory = $InstallDir
      $shortcut.Description = "Qterm: One workspace for all your coding agents"
      if (Test-Path $iconPath) { $shortcut.IconLocation = $iconPath }
      $shortcut.Save()
    } catch {}

    # Register qterm:// protocol handler for the current user.
    try {
      $proto = "HKCU:\Software\Classes\qterm"
      New-Item -Path $proto -Force | Out-Null
      Set-ItemProperty -Path $proto -Name "(Default)" -Value "URL:Qterm Protocol"
      Set-ItemProperty -Path $proto -Name "URL Protocol" -Value ""
      $cmdKey = "$proto\shell\open\command"
      New-Item -Path $cmdKey -Force | Out-Null
      Set-ItemProperty -Path $cmdKey -Name "(Default)" -Value "`"$exePath`" `"%1`""
    } catch {}
  }

  function Place-Files([string]$SrcDir, [string]$DstDir) {
    New-Item -ItemType Directory -Path $DstDir -Force | Out-Null
    $oldDir = Join-Path $DstDir ".qterm-previous"
    if (Test-Path $oldDir) { Remove-Item -LiteralPath $oldDir -Recurse -Force }
    New-Item -ItemType Directory -Path $oldDir -Force | Out-Null

    try {
      Get-ChildItem -LiteralPath $DstDir -Force | Where-Object { $_.Name -ne ".qterm-previous" } | ForEach-Object {
        Move-Item -LiteralPath $_.FullName -Destination $oldDir -Force
      }
      Get-ChildItem -LiteralPath $SrcDir -Force | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $DstDir -Recurse -Force
      }
      Remove-Item -LiteralPath $oldDir -Recurse -Force -ErrorAction SilentlyContinue
    } catch {
      Get-ChildItem -LiteralPath $DstDir -Force | Where-Object { $_.Name -ne ".qterm-previous" } | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
      }
      if (Test-Path $oldDir) {
        Get-ChildItem -LiteralPath $oldDir -Force | ForEach-Object {
          Move-Item -LiteralPath $_.FullName -Destination $DstDir -Force -ErrorAction SilentlyContinue
        }
        Remove-Item -LiteralPath $oldDir -Recurse -Force -ErrorAction SilentlyContinue
      }
      throw
    }
  }

  $arch = Get-Arch
  $asset = "Qterm-windows-$arch.zip"
  $installDir = if ($env:QTERM_INSTALL_DIR) { $env:QTERM_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA "Programs\Qterm" }
  $exePath = Join-Path $installDir $Executable

  if (Test-QtermRunning $exePath) {
    throw "Qterm is open. Quit it, then run this again."
  }

  Show-Banner

  $work = Join-Path ([System.IO.Path]::GetTempPath()) ("qterm-install-" + [System.Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $work -Force | Out-Null

  try {
    $tag = Resolve-LatestTag $Site
    $version = $tag.TrimStart("v")
    $sumsFile = Join-Path $work "SHA256SUMS"
    $zipFile = Join-Path $work $asset

    Download-File "$Site/download/$tag/SHA256SUMS" $sumsFile
    Write-Host "Downloading Qterm $version ($asset)"
    Download-File "$Site/download/$tag/$asset" $zipFile

    $expectedLine = Get-Content -LiteralPath $sumsFile | Where-Object { $_ -match ("\s\*?" + [Regex]::Escape($asset) + "$") } | Select-Object -First 1
    if (-not $expectedLine) {
      throw "Checksum entry for $asset not found in SHA256SUMS."
    }
    $expectedHash = ($expectedLine.Trim() -split "\s+")[0].ToLowerInvariant()
    $actualHash = (Get-FileHash -LiteralPath $zipFile -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
      throw "The download is damaged. Run this again."
    }

    $extractDir = Join-Path $work "extract"
    Expand-Archive -LiteralPath $zipFile -DestinationPath $extractDir -Force
    $srcDir = Join-Path $extractDir "qterm"
    if (-not (Test-Path (Join-Path $srcDir $Executable))) {
      throw "The download does not contain Qterm."
    }

    Write-Host "Installing in $installDir"
    Place-Files $srcDir $installDir

    if (-not $env:QTERM_INSTALL_DIR) {
      Add-ToUserPath $installDir
      Install-Shortcuts $installDir
    }
  } finally {
    if (Test-Path $work) {
      Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  $installedVersion = ""
  $versionFile = Join-Path $installDir "VERSION"
  if (Test-Path $versionFile) {
    $installedVersion = (Get-Content -LiteralPath $versionFile -Raw).Trim()
  }

  $missingWebView2 = -not (Test-WebView2Installed)
  if ($missingWebView2) {
    Write-Host ""
    Write-Host "Qterm needs the Microsoft Edge WebView2 Runtime to open its window. Install it with:"
    Write-Host "  winget install Microsoft.EdgeWebView2Runtime"
  }

  Write-Host ""
  if ($installedVersion) {
    Write-Host "Qterm $installedVersion is ready."
  } else {
    Write-Host "Qterm is ready."
  }

  if (-not $env:QTERM_INSTALL_DIR -and -not $env:QTERM_NO_OPEN -and -not $missingWebView2) {
    Start-Process -FilePath $exePath -WorkingDirectory $installDir | Out-Null
  } elseif (-not $env:QTERM_INSTALL_DIR) {
    Write-Host "Launch it from the Start Menu or run: $Executable"
  }
}

Install-Qterm
