/**
 * Picking the right network address.
 *
 * A laptop usually has more than one network adapter: Wi-Fi, but also adapters made by
 * WSL / Hyper-V, VirtualBox, VMware, Docker, VPNs and so on. mDNS announces every one of
 * them, and the operating system lists them in no useful order. If we pick a virtual
 * adapter's address, the other laptop on the same Wi-Fi can never reach it. So we put the
 * real adapters first and prefer addresses on the same subnet as one of our own adapters.
 */
import os from 'node:os';

export interface LocalInterface {
  name: string;
  address: string;
  netmask: string;
  virtual: boolean;
}

const VIRTUAL =
  /(vethernet|hyper-?v|wsl|virtualbox|vbox|vmware|vmnet|docker|br-|veth|virbr|lxc|lxd|podman|tailscale|zerotier|hamachi|radmin|wireguard|wg\d|tun|tap|utun|ppp|vpn|nordlynx|openvpn|fortinet|cisco|anyconnect|bluetooth|loopback|npcap|awdl|llw|bridge|ham\d|local area connection\*)/i;

/** True for adapters that are not a real Wi-Fi or Ethernet card. */
export function isVirtualAdapter(name: string): boolean {
  return VIRTUAL.test(name);
}

const isIPv4 = (a: string) => /^\d+\.\d+\.\d+\.\d+$/.test(a);
const toInt = (a: string) => a.split('.').reduce((n, p) => ((n << 8) | (Number(p) & 255)) >>> 0, 0);
const linkLocal = (a: string) => a.startsWith('169.254.');
const loopback = (a: string) => a.startsWith('127.');
const privateRange = (a: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);

export function sameSubnet(a: string, b: string, netmask: string): boolean {
  if (!isIPv4(a) || !isIPv4(b) || !isIPv4(netmask)) return false;
  const m = toInt(netmask);
  return (toInt(a) & m) === (toInt(b) & m);
}

/** This computer's IPv4 adapters that others could reach, real ones first. */
export function localInterfaces(ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): LocalInterface[] {
  const out: LocalInterface[] = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || linkLocal(a.address)) continue;
      out.push({ name, address: a.address, netmask: a.netmask, virtual: isVirtualAdapter(name) });
    }
  }
  const score = (i: LocalInterface) => (i.virtual ? 2 : 0) + (privateRange(i.address) ? 0 : 1);
  return out.map((i, n) => ({ i, n })).sort((x, y) => score(x.i) - score(y.i) || x.n - y.n).map((x) => x.i);
}

/**
 * The adapter mDNS should send on, or undefined to let the system choose.
 * Only pinned when exactly one real adapter is up next to virtual ones, which is the
 * case where the system's choice is most often wrong.
 */
export function multicastInterface(locals: LocalInterface[] = localInterfaces()): string | undefined {
  const real = locals.filter((i) => !i.virtual);
  if (real.length === 1 && locals.length > 1) return real[0].address;
  return undefined;
}

/**
 * Order another computer's addresses from most to least likely to work from here:
 * the same subnet as one of our real adapters first, then other private addresses,
 * then addresses that only match one of our virtual adapters (two laptops can both have
 * a VirtualBox 192.168.56.x network that does not connect them), then the rest.
 */
export function rankAddresses(remote: string[], locals: LocalInterface[] = localInterfaces()): string[] {
  const seen = new Set<string>();
  const list = remote.filter((a) => isIPv4(a) && !seen.has(a) && seen.add(a));
  const score = (a: string) => {
    if (linkLocal(a)) return 5;
    if (loopback(a)) return 6;
    const match = locals.find((l) => sameSubnet(a, l.address, l.netmask));
    if (match && !match.virtual) return 0;
    if (match) return 3;
    return privateRange(a) ? 1 : 4;
  };
  return list.map((a, n) => ({ a, n, s: score(a) })).sort((x, y) => x.s - y.s || x.n - y.n).map((x) => x.a);
}
