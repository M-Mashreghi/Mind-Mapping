// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { isVirtualAdapter, localInterfaces, multicastInterface, rankAddresses } from '../electron/net';
import { blocksAllInbound, firewallScript } from '../electron/firewall';
import { LanPresence, Mdns, MdnsService } from '../electron/lan-presence';

const iface = (address: string, netmask = '255.255.255.0') => ({ address, netmask, family: 'IPv4' as const, mac: '11:22:33:44:55:66', internal: false, cidr: null });

// A typical Windows laptop: WSL and VirtualBox adapters listed before the Wi-Fi.
const laptop = {
  'vEthernet (WSL)': [iface('172.20.112.1', '255.255.240.0')],
  'VirtualBox Host-Only Network': [iface('192.168.56.1')],
  'Wi-Fi': [iface('192.168.1.23')],
  'Loopback Pseudo-Interface 1': [{ ...iface('127.0.0.1', '255.0.0.0'), internal: true }],
  'Ethernet 3': [iface('169.254.10.4', '255.255.0.0')],
};

describe('choosing the right network address', () => {
  it('knows virtual adapters from real ones', () => {
    expect(isVirtualAdapter('vEthernet (WSL)')).toBe(true);
    expect(isVirtualAdapter('VirtualBox Host-Only Network')).toBe(true);
    expect(isVirtualAdapter('Local Area Connection* 10')).toBe(true);
    expect(isVirtualAdapter('Wi-Fi')).toBe(false);
    expect(isVirtualAdapter('Ethernet')).toBe(false);
    expect(isVirtualAdapter('wlp2s0')).toBe(false);
    expect(isVirtualAdapter('en0')).toBe(false);
  });

  it('lists the Wi-Fi address first and leaves out loopback and link-local', () => {
    const locals = localInterfaces(laptop);
    expect(locals.map((l) => l.address)).toEqual(['192.168.1.23', '172.20.112.1', '192.168.56.1']);
    expect(multicastInterface(locals)).toBe('192.168.1.23');
  });

  it("prefers the other laptop's address on our own Wi-Fi subnet", () => {
    const locals = localInterfaces(laptop);
    // The other laptop announces its own WSL and VirtualBox addresses before its Wi-Fi one.
    expect(rankAddresses(['172.25.80.1', '192.168.56.1', '169.254.3.3', '192.168.1.40'], locals)).toEqual([
      '192.168.1.40',
      '172.25.80.1',
      '192.168.56.1',
      '169.254.3.3',
    ]);
  });

  it('writes a firewall script that removes blocking rules and allows the app everywhere', () => {
    const s = firewallScript('C:\\Users\\Ali\\AppData\\Local\\Programs\\Argument Mapper\\Argument Mapper.exe');
    expect(s).toContain('delete rule name=all program="C:\\Users\\Ali\\AppData\\Local\\Programs\\Argument Mapper\\Argument Mapper.exe"');
    expect(s).toContain('add rule name="Argument Mapper" dir=in action=allow program="C:\\Users\\Ali\\AppData\\Local\\Programs\\Argument Mapper\\Argument Mapper.exe" enable=yes profile=any');
    expect(s).toContain('protocol=TCP localport=47821-47831 enable=yes profile=any');
    expect(s).not.toContain('firewallpolicy');
  });

  it('notices a network that blocks all incoming connections, and can undo that', () => {
    expect(blocksAllInbound('Public Profile Settings:\r\n----\r\nState  ON\r\nFirewall Policy  BlockInboundAlways,AllowOutbound\r\n')).toBe(true);
    expect(blocksAllInbound('Firewall Policy  BlockInbound,AllowOutbound\r\n')).toBe(false);
    expect(firewallScript('C:\\a.exe', undefined, true)).toContain('netsh advfirewall set currentprofile firewallpolicy blockinbound,allowoutbound');
  });
});

const servers: http.Server[] = [];
const made: LanPresence[] = [];
afterEach(async () => {
  for (const p of made.splice(0)) await p.stop();
  for (const s of servers.splice(0)) await new Promise((r) => s.close(r));
});

describe('finding a shared map announced on several adapters', () => {
  it('uses the address that answers, not the first one announced', async () => {
    const info = http.createServer((_req, res) => res.end(JSON.stringify({ people: 2 })));
    servers.push(info);
    await new Promise<void>((r) => info.listen(0, '127.0.0.1', r));
    const port = (info.address() as { port: number }).port;
    // 10.255.255.1 goes nowhere; only 127.0.0.1 answers (it stands in for the Wi-Fi address).
    const svc: MdnsService = { name: 'Plan (pc)', port, addresses: ['10.255.255.1', '127.0.0.1'], txt: { title: 'Plan', by: 'Sara' } };
    const mdns: Mdns = {
      publish: () => ({}),
      find: (o) => ({ services: o.type === 'argmap' ? [svc] : [], on: (_e, _fn) => new EventEmitter(), update: () => {}, stop: () => {} }),
    };
    const fetchQuick: typeof fetch = (url, init) =>
      String(url).includes('10.255.255.1') ? Promise.reject(new Error('unreachable')) : fetch(url, init);
    const p = new LanPresence(mdns, fetchQuick, () => []);
    made.push(p);
    await p.start();
    expect(p.nearby().hosts[0].address).toBe('10.255.255.1');
    await p.refresh();
    expect(p.nearby().hosts).toEqual([{ name: 'Plan (pc)', title: 'Plan', hostName: 'Sara', address: '127.0.0.1', port, people: 2 }]);
  });
});
