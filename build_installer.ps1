$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$installerRoot = Join-Path $projectRoot 'installer-winforms'
$buildRoot = Join-Path $projectRoot 'build\installer'
$distRoot = Join-Path $projectRoot 'dist-installer'
$payloadRoot = Join-Path $buildRoot 'extension-payload'
$payloadZip = Join-Path $buildRoot 'extension-payload.zip'
$logoPath = Join-Path $projectRoot 'logo.png'
$iconPath = Join-Path $buildRoot 'app.ico'
$outputExe = Join-Path $distRoot 'AI对话迁移助手-安装向导.exe'
$legacyExe = Join-Path $distRoot 'AI对话迁移助手.exe'

$frameworkCsc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $frameworkCsc)) {
    $frameworkCsc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}

if (-not (Test-Path $frameworkCsc)) {
    throw '未找到 csc.exe，无法构建 WinForms 安装器。'
}

function New-PngIcon {
    param(
        [Parameter(Mandatory = $true)][string]$SourcePng,
        [Parameter(Mandatory = $true)][string]$DestinationIco,
        [int]$CanvasSize = 128
    )

    Add-Type -AssemblyName System.Drawing

    $sourceImage = [System.Drawing.Image]::FromFile($SourcePng)
    try {
        $bitmap = New-Object System.Drawing.Bitmap $CanvasSize, $CanvasSize
        try {
            $bitmap.SetResolution(96, 96)
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.Clear([System.Drawing.Color]::Transparent)
                $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
                $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

                $scale = [Math]::Min($CanvasSize / $sourceImage.Width, $CanvasSize / $sourceImage.Height)
                $drawWidth = [int][Math]::Round($sourceImage.Width * $scale)
                $drawHeight = [int][Math]::Round($sourceImage.Height * $scale)
                $offsetX = [int](($CanvasSize - $drawWidth) / 2)
                $offsetY = [int](($CanvasSize - $drawHeight) / 2)
                $graphics.DrawImage($sourceImage, $offsetX, $offsetY, $drawWidth, $drawHeight)
            }
            finally {
                $graphics.Dispose()
            }

            $pngStream = New-Object System.IO.MemoryStream
            try {
                $bitmap.Save($pngStream, [System.Drawing.Imaging.ImageFormat]::Png)
                $pngBytes = $pngStream.ToArray()

                $fileStream = [System.IO.File]::Open($DestinationIco, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
                try {
                    $writer = New-Object System.IO.BinaryWriter $fileStream
                    try {
                        $writer.Write([UInt16]0)
                        $writer.Write([UInt16]1)
                        $writer.Write([UInt16]1)
                        $writer.Write([byte]$CanvasSize)
                        $writer.Write([byte]$CanvasSize)
                        $writer.Write([byte]0)
                        $writer.Write([byte]0)
                        $writer.Write([UInt16]1)
                        $writer.Write([UInt16]32)
                        $writer.Write([UInt32]$pngBytes.Length)
                        $writer.Write([UInt32]22)
                        $writer.Write($pngBytes)
                    }
                    finally {
                        $writer.Dispose()
                    }
                }
                finally {
                    $fileStream.Dispose()
                }
            }
            finally {
                $pngStream.Dispose()
            }
        }
        finally {
            $bitmap.Dispose()
        }
    }
    finally {
        $sourceImage.Dispose()
    }
}

$payloadItems = @(
    'manifest.json',
    'background.js',
    'content.js',
    'popup.html',
    'popup.css',
    'popup.js',
    'sidepanel.html',
    'sidepanel.css',
    'sidepanel.js',
    'logo.png',
    'icons',
    'bridges'
)

Remove-Item $buildRoot -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $buildRoot -Force | Out-Null
New-Item -ItemType Directory -Path $payloadRoot -Force | Out-Null
New-Item -ItemType Directory -Path $distRoot -Force | Out-Null

foreach ($item in $payloadItems) {
    $source = Join-Path $projectRoot $item
    if (-not (Test-Path $source)) {
        throw "缺少扩展文件：$item"
    }

    $target = Join-Path $payloadRoot $item
    if ((Get-Item $source) -is [System.IO.DirectoryInfo]) {
        Copy-Item $source $target -Recurse -Force
    }
    else {
        $targetParent = Split-Path -Parent $target
        if (-not (Test-Path $targetParent)) {
            New-Item -ItemType Directory -Path $targetParent | Out-Null
        }
        Copy-Item $source $target -Force
    }
}

if (Test-Path $payloadZip) {
    Remove-Item $payloadZip -Force
}
Compress-Archive -Path (Join-Path $payloadRoot '*') -DestinationPath $payloadZip -Force
New-PngIcon -SourcePng $logoPath -DestinationIco $iconPath

$sources = @(
    (Join-Path $installerRoot 'Program.cs'),
    (Join-Path $installerRoot 'MainForm.cs')
)

$compilerArgs = @(
    '/nologo',
    '/target:winexe',
    '/optimize+',
    "/out:$outputExe",
    "/win32icon:$iconPath",
    '/r:System.dll',
    '/r:System.Core.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.IO.Compression.dll',
    '/r:System.IO.Compression.FileSystem.dll',
    "/resource:$payloadZip,AIDialogMigrationInstaller.Resources.extension-payload.zip",
    "/resource:$logoPath,AIDialogMigrationInstaller.Resources.logo.png",
    "/resource:$iconPath,AIDialogMigrationInstaller.Resources.app.ico"
) + $sources

& $frameworkCsc $compilerArgs

if ($LASTEXITCODE -ne 0) {
    throw "构建失败，csc 退出码：$LASTEXITCODE"
}

Copy-Item $outputExe $legacyExe -Force

Write-Host "构建完成：$outputExe"
