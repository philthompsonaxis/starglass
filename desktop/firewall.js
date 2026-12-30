// Asks Windows Firewall about the Star Glass rule, and changes it with the user's permission. See tools/allow-devices.ps1.
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// PowerShell cannot read files inside the app package, so the script is kept beside it.
export const scriptFile = (here = fileURLToPath(new URL('../tools/allow-devices.ps1', import.meta.url))) => here.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

export function scriptArgs({ mode, port, program, turnOffBlocks = false, script = scriptFile() }) {
  if (!['add', 'remove', 'check'].includes(mode)) throw new Error('Unknown firewall step.');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('The port must be between 1024 and 65535.');
  if ([script, program].some((p) => /["\r\n]/.test(p))) throw new Error('That path cannot be used.');
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Mode', mode, '-Port', String(port), '-Program', program, '-Unattended', ...(turnOffBlocks ? ['-TurnOffBlocks'] : [])];
}
/** One command line, as Start-Process needs it: only the paths can hold spaces. */
export const commandLine = (args) => args.map((a) => (/[^\w.-]/.test(a) ? `"${a}"` : a)).join(' ');

/** Reads what the script's check step prints. Null when it is not usable. */
export function readCheck(out) {
  try {
    const r = JSON.parse(out);
    return { port: Number(r.port) || 0, blocked: (Array.isArray(r.blocked) ? r.blocked : []).map(String) };
  } catch { return null; }
}
export const isAllowed = (found, port) => found.port === port && !found.blocked.length;

function powershell(args, env, timeout) {
  const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  const { PSModulePath, ...clean } = process.env; // one from PowerShell 7 breaks this older version
  return new Promise((done) => execFile(exe, args, { env: { ...clean, ...env }, timeout, windowsHide: true }, (err, out) => done({ ok: !err, out: String(out) })));
}
export const checkFirewall = async (port, program, timeout = 30000) => readCheck((await powershell(scriptArgs({ mode: 'check', port, program }), {}, timeout)).out);

// Windows shows its own permission question. The command line goes in through the environment, so nothing in it is run as code.
const ELEVATE = 'try { $p = Start-Process -FilePath (Join-Path $PSHOME powershell.exe) -ArgumentList $env:SG_ARGS -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode } catch { exit 1 }';
export const elevation = (options) => ({ args: ['-NoProfile', '-NonInteractive', '-Command', ELEVATE], env: { SG_ARGS: commandLine(scriptArgs(options)) } });
export async function allowDevices(port, program, turnOffBlocks) {
  const { args, env } = elevation({ mode: 'add', port, program, turnOffBlocks });
  return (await powershell(args, env, 180000)).ok;
}
