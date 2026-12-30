// The file another Windows computer downloads to open its screens without the browser's bars, each in its own place.
// It installs nothing and does not stay running. A browser does not remember where such windows were, and a page may not
// move itself to another monitor, so the file does both: run it again while the screens are open and it saves their places.
import { Download } from './api.js';
import { SCREENS } from '../public/situations.js';

const BROWSERS = { edge: 'msedge', chrome: 'chrome' };

/** The numbers in "1,3,4", each once. Throws when there are none or one is not a screen. */
export function screensIn(text) {
  const all = [...new Set(String(text ?? '').split(',').filter(Boolean).map(Number))].sort();
  if (!all.length || !all.every((n) => SCREENS.includes(n))) throw new Error('Pick at least one screen from the list.');
  return all;
}
/** The browser that asked, as only that one knows this device's key. Null for one that cannot open a window without bars. */
export const browserOf = (agent = '') => (!/Windows/.test(agent) || /Firefox|OPR\//.test(agent) ? null : /Edg\//.test(agent) ? 'edge' : /Chrome\//.test(agent) ? 'chrome' : null);

export function shortcut({ host, screens, browser }) {
  if (!/^[a-z0-9.-]+:\d+$/i.test(host ?? '')) throw new Error('This address cannot be used.');
  if (!Object.hasOwn(BROWSERS, browser ?? '')) throw new Error('Open this page in Edge or Chrome on a Windows computer.');
  const text = SCRIPT.replace('@HOST@', host).replace('@SCREENS@', screens.join(',')).replace('@BROWSER@', BROWSERS[browser]);
  return new Download('star-glass-screens.cmd', 'application/octet-stream', text.replace(/\r?\n/g, '\r\n')); // cmd needs Windows line ends
}
export const shortcutApi = { 'GET /api/shortcut': (body, url, device, req) => shortcut({ host: req.headers.host, screens: screensIn(url.searchParams.get('screens')), browser: browserOf(req.headers['user-agent']) }) };

// Plain characters only: Windows PowerShell reads a file without a mark as an old code page.
const SCRIPT = String.raw`<# :
@echo off
rem Star Glass: opens your screens without the browser's bars.
rem Run it again while they are open to save where they are. To remove it, delete this file
rem and the folder %LOCALAPPDATA%\Star Glass screens
title Star Glass
set "SG_FILE=%~f0"
powershell -NoProfile -Command "& ([scriptblock]::Create((Get-Content -LiteralPath $env:SG_FILE -Raw)))"
if errorlevel 1 pause
exit /b
#>
$ErrorActionPreference = 'Stop'
$site = 'http://@HOST@'
$screens = @(@SCREENS@)
$browser = '@BROWSER@'
$folder = Join-Path $env:LOCALAPPDATA 'Star Glass screens'
$file = Join-Path $folder 'places.json'
Clear-Host
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class SgWindows {
  public delegate bool Each(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct Box { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Monitor { public int Size; public Box All, Work; public int Flags; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Box b);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref Box b, uint flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref Monitor i);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  public static List<KeyValuePair<string, IntPtr>> All() {
    var found = new List<KeyValuePair<string, IntPtr>>();
    EnumWindows((h, l) => { if (IsWindowVisible(h)) { var s = new StringBuilder(300); GetWindowText(h, s, 300); if (s.ToString().StartsWith("Star Glass ")) found.Add(new KeyValuePair<string, IntPtr>(s.ToString(), h)); } return true; }, IntPtr.Zero);
    return found;
  }
  public static Box Place(IntPtr h) { Box b; GetWindowRect(h, out b); return b; }
  static Box MonitorAt(Box b, uint how) { var i = new Monitor(); i.Size = Marshal.SizeOf(typeof(Monitor)); var m = MonitorFromRect(ref b, how); if (m != IntPtr.Zero) GetMonitorInfo(m, ref i); return i.All; }
  public static bool IsFull(IntPtr h) { var b = Place(h); var m = MonitorAt(b, 2); return !IsZoomed(h) && b.Left == m.Left && b.Top == m.Top && b.Right == m.Right && b.Bottom == m.Bottom; }
  public static bool OnMonitor(int x, int y, int w, int t) { var b = new Box { Left = x, Top = y, Right = x + w, Bottom = y + t }; var m = MonitorAt(b, 0); return m.Right > m.Left; }
  public static void Move(IntPtr h, int x, int y, int w, int t) { for (int i = 0; i < 2; i++) SetWindowPos(h, IntPtr.Zero, x, y, w, t, 0x14); } // twice: the first can change the scale
  static bool Wait(IntPtr h) { for (int i = 0; i < 15; i++) { if (IsFull(h)) return true; System.Threading.Thread.Sleep(100); } return false; }
  public static bool Fill(IntPtr h) {
    for (int i = 0; i < 3; i++) {
      SetForegroundWindow(h); System.Threading.Thread.Sleep(250);
      if (GetForegroundWindow() == h) { keybd_event(0x7A, 0x57, 0, UIntPtr.Zero); keybd_event(0x7A, 0x57, 2, UIntPtr.Zero); } // F11, only to this window
      else PostMessage(h, 0x100, (IntPtr)0x7A, (IntPtr)0x00570001);
      if (Wait(h)) return true;
    }
    return false;
  }
}
"@
try { [void][SgWindows]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch { }

# The windows without bars, by screen. An ordinary browser window has the browser's name in its title.
function Get-Open {
  $found = @{}
  foreach ($w in [SgWindows]::All()) {
    if ($w.Key -match '^Star Glass ([1-9]): ' -and $w.Key -notmatch ' - (Google Chrome|.*Microsoft.*Edge)$') { $n = $w.Key.Substring(11, 1); if (-not $found.ContainsKey($n)) { $found[$n] = $w.Value } }
  }
  $found
}
$places = @{}
try { (Get-Content -LiteralPath $file -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $places[$_.Name] = $_.Value } } catch { }

$open = Get-Open
$saved = 0
foreach ($n in $screens) {
  $h = $open["$n"]
  if (-not $h -or [SgWindows]::IsIconic($h)) { continue }
  $b = [SgWindows]::Place($h)
  $places["$n"] = @{ x = $b.Left; y = $b.Top; w = $b.Right - $b.Left; h = $b.Bottom - $b.Top; full = [SgWindows]::IsFull($h); max = [SgWindows]::IsZoomed($h) }
  $saved++
}
if ($saved) {
  [void](New-Item -ItemType Directory -Force -Path $folder)
  ConvertTo-Json $places | Set-Content -LiteralPath $file -Encoding ASCII
}

$missing = @($screens | Where-Object { -not $open["$_"] })
foreach ($n in $missing) {
  try { Start-Process $browser -ArgumentList "--app=$site/screen/flight?screen=$n" }
  catch { Write-Host "The browser ($browser) was not found on this computer."; exit 1 }
  Start-Sleep -Milliseconds 300
}
$waiting = @($missing)
$until = (Get-Date).AddSeconds(25)
$step = 0
$first = $false
while ($waiting.Count -and (Get-Date) -lt $until) {
  Start-Sleep -Milliseconds 400
  $open = Get-Open
  foreach ($n in @($waiting)) {
    $h = $open["$n"]
    if (-not $h) { continue }
    $waiting = @($waiting | Where-Object { $_ -ne $n })
    $p = $places["$n"]
    if ($p -and [SgWindows]::OnMonitor($p.x, $p.y, $p.w, $p.h)) {
      if ($p.full) { [SgWindows]::Move($h, $p.x + 40, $p.y + 40, [Math]::Min(1024, $p.w - 80), [Math]::Min(600, $p.h - 80)); if (-not [SgWindows]::Fill($h)) { Write-Host "Screen $n is not full screen. Click it and press F11." } }
      elseif ($p.max) { [SgWindows]::Move($h, $p.x + 40, $p.y + 40, [Math]::Min(1024, $p.w - 80), [Math]::Min(600, $p.h - 80)); [void][SgWindows]::ShowWindow($h, 3) }
      else { [SgWindows]::Move($h, $p.x, $p.y, $p.w, $p.h) }
    } else {
      $first = $true
      [SgWindows]::Move($h, 40 + 50 * $step, 40 + 50 * $step, 1024, 640)
      $step++
    }
  }
}
if ($waiting.Count) {
  Write-Host "These screens did not open: $($waiting -join ', ')."
  Write-Host "Check that Star Glass is running on the gaming PC, at $site"
  Write-Host 'If a window asks for a code, press Add a device on the gaming PC and type it once.'
  exit 1
}
if ($saved) { Write-Host 'Saved where your screens are. They open there next time.' }
if ($first) {
  Write-Host 'Drag each screen to its place. Press F11 in one to fill its monitor.'
  Write-Host 'Then run this file again, with the screens open, to save their places.'
}
Start-Sleep -Seconds $(if ($first) { 8 } elseif ($saved) { 3 } else { 1 })
exit 0
`;
