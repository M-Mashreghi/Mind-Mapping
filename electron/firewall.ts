/**
 * Windows Firewall.
 *
 * The first time the app listens on the network, Windows asks whether to allow it, and by
 * default only on *private* networks. Many Wi-Fi networks are marked *public*, and pressing
 * Cancel on that prompt silently adds a rule that blocks the app. Either way the other
 * laptop on the same Wi-Fi cannot connect, find the shared map or send an invitation.
 *
 * This adds rules that let Argument Mapper in on every network type (after the usual
 * Windows administrator prompt), and removes any rule that blocks it.
 */
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RULE = 'Argument Mapper';
export type FirewallStatus = 'ok' | 'needed' | 'unsupported';

const run = (file: string, args: string[], verbatim = false) =>
  new Promise<number>((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 120_000, windowsVerbatimArguments: verbatim }, (err) => {
      resolve(err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : 1) : 0);
    });
  });

/** The netsh commands that let the app (at `exe`) in on every network. */
export function firewallScript(exe: string, ports = '47821-47831'): string {
  const q = (s: string) => `"${s.replace(/"/g, '')}"`;
  return [
    '@echo off',
    // The path can hold non-English letters (a Persian user name, for example).
    'chcp 65001 >nul',
    // Rules Windows made when someone pressed Cancel block the app even next to an allow rule.
    `netsh advfirewall firewall delete rule name=all program=${q(exe)} >nul 2>&1`,
    `netsh advfirewall firewall delete rule name=${q(RULE)} >nul 2>&1`,
    `netsh advfirewall firewall delete rule name=${q(`${RULE} (sharing)`)} >nul 2>&1`,
    `netsh advfirewall firewall add rule name=${q(RULE)} dir=in action=allow program=${q(exe)} enable=yes profile=any`,
    `netsh advfirewall firewall add rule name=${q(`${RULE} (sharing)`)} dir=in action=allow protocol=TCP localport=${ports} enable=yes profile=any`,
    '',
  ].join('\r\n');
}

/** Whether our allow rule is in place. Uses the exit code only, so it works in any Windows language. */
export async function firewallStatus(): Promise<FirewallStatus> {
  if (process.platform !== 'win32') return 'unsupported';
  const code = await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name="${RULE}"`], true);
  return code === 0 ? 'ok' : 'needed';
}

/** Ask Windows (with its administrator prompt) to let the app through. True when the rule is now there. */
export async function allowThroughFirewall(exe = process.execPath): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const file = path.join(os.tmpdir(), `argmap-firewall-${process.pid}.cmd`);
  await fs.writeFile(file, firewallScript(exe), 'utf8');
  try {
    const ps = `Start-Process -FilePath '${file.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait`;
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps]);
  } finally {
    await fs.unlink(file).catch(() => {});
  }
  return (await firewallStatus()) === 'ok';
}
