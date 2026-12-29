import { BlockList, isIP } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';

/**
 * Guards outgoing requests to user-supplied URLs (webhooks) against SSRF:
 * the server must never be tricked into calling itself, the private network
 * or a cloud metadata service.
 */

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

export interface SafeTarget {
  url: URL;
  /** The validated IP address the request must connect to. */
  address: string;
  family: 4 | 6;
}

export interface ResolvedAddress {
  address: string;
  family: number;
}

export type HostLookup = (hostname: string) => Promise<ResolvedAddress[]>;

const MAX_URL_LENGTH = 2048;
const DNS_TIMEOUT_MS = 3000;

const blockedV4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. 169.254.169.254 metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, incl. broadcast
] as const)
  blockedV4.addSubnet(network, prefix, 'ipv4');

// For IPv6 only global unicast (2000::/3) is allowed, which already excludes
// loopback (::1), unspecified (::), IPv4-mapped (::ffff:0:0/96), NAT64
// (64:ff9b::/96), unique local (fc00::/7), link-local (fe80::/10) and
// multicast (ff00::/8). The ranges below are the non-public parts of 2000::/3.
const globalUnicastV6 = new BlockList();
globalUnicastV6.addSubnet('2000::', 3, 'ipv6');

const blockedV6 = new BlockList();
for (const [network, prefix] of [
  ['2001::', 23], // IETF protocol assignments, incl. Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 (embeds an IPv4 address)
  ['3fff::', 20], // documentation
] as const)
  blockedV6.addSubnet(network, prefix, 'ipv6');

/** True unless the address is a public, routable unicast IP address. */
export const isBlockedAddress = (address: string): boolean => {
  try {
    const family = isIP(address);
    if (family === 4) return blockedV4.check(address, 'ipv4');
    if (family === 6)
      return (
        !globalUnicastV6.check(address, 'ipv6') ||
        blockedV6.check(address, 'ipv6')
      );
    return true;
  } catch {
    return true;
  }
};

const systemLookup: HostLookup = hostname => {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('DNS lookup timed out')),
      DNS_TIMEOUT_MS,
    );
  });
  return Promise.race([dnsLookup(hostname, { all: true }), timeout]).finally(
    () => clearTimeout(timer),
  );
};

/**
 * Parses and validates a URL and resolves its host. Rejects anything that is
 * not plain http(s) to a public address. The caller must connect to the
 * returned `address` (not resolve the host again), otherwise a DNS answer that
 * changes between the check and the request could still reach a private
 * address (DNS rebinding).
 */
export async function resolveSafeUrl(
  rawUrl: string,
  lookup: HostLookup = systemLookup,
): Promise<SafeTarget> {
  if (typeof rawUrl !== 'string' || rawUrl.length > MAX_URL_LENGTH)
    throw new UnsafeUrlError('The URL is not valid');

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError('The URL is not valid');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new UnsafeUrlError('The URL must start with http:// or https://');
  if (url.username || url.password)
    throw new UnsafeUrlError('The URL must not contain credentials');

  // WHATWG URL parsing has already normalised decimal, hex and octal IPv4
  // forms (http://2130706433/, http://0x7f.1/) to dotted notation here.
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) throw new UnsafeUrlError('The URL is not valid');

  const literalFamily = isIP(host);
  if (literalFamily) {
    if (isBlockedAddress(host))
      throw new UnsafeUrlError('The URL must point to a public address');
    return { url, address: host, family: literalFamily as 4 | 6 };
  }

  const name = host.toLowerCase();
  if (name === 'localhost' || name.endsWith('.localhost'))
    throw new UnsafeUrlError('The URL must point to a public address');

  let addresses: ResolvedAddress[];
  try {
    addresses = await lookup(host);
  } catch {
    throw new UnsafeUrlError('The host of the URL could not be resolved');
  }
  if (!addresses.length)
    throw new UnsafeUrlError('The host of the URL could not be resolved');

  // Every address must be public: a host that resolves to both a public and a
  // private address is refused rather than trusting the order of the answers.
  if (addresses.some(({ address }) => isBlockedAddress(address)))
    throw new UnsafeUrlError('The URL must point to a public address');

  const [{ address }] = addresses;
  return { url, address, family: isIP(address) as 4 | 6 };
}
