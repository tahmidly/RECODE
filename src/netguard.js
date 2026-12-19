// Which addresses a visitor may make RECODE's server reach: public ones only, never machines on the server's own network.
import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';

const closed = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) closed.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) closed.addSubnet(net, bits, 'ipv6');

// 'none' when the name does not exist, 'closed' when any of its addresses is private, otherwise 'public'.
export async function reach(hostname) {
  const found = await lookup(hostname.replace(/^\[|\]$/g, ''), { all: true }).catch(() => []);
  if (!found.length) return 'none';
  return found.some(a => closed.check(a.address, isIPv6(a.address) ? 'ipv6' : 'ipv4')) ? 'closed' : 'public';
}
