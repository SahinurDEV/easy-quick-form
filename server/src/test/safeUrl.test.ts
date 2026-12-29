import { describe, it, expect, vi } from 'vitest';
import {
  isBlockedAddress,
  resolveSafeUrl,
  UnsafeUrlError,
  type HostLookup,
} from '../utils/safeUrl';

const neverLookup: HostLookup = () => {
  throw new Error('DNS must not be used for this URL');
};

const lookupOf =
  (...addresses: string[]): HostLookup =>
  async () =>
    addresses.map(address => ({
      address,
      family: address.includes(':') ? 6 : 4,
    }));

describe('isBlockedAddress', () => {
  it.each([
    ['0.0.0.0', 'unspecified'],
    ['0.1.2.3', '"this" network'],
    ['10.0.0.1', 'private'],
    ['10.255.255.255', 'private'],
    ['100.64.0.1', 'CGNAT'],
    ['100.127.255.254', 'CGNAT'],
    ['127.0.0.1', 'loopback'],
    ['127.255.255.254', 'loopback'],
    ['169.254.0.1', 'link-local'],
    ['169.254.169.254', 'cloud metadata'],
    ['172.16.0.1', 'private'],
    ['172.31.255.255', 'private'],
    ['192.0.0.1', 'IETF protocol assignments'],
    ['192.0.2.10', 'documentation'],
    ['192.168.1.1', 'private'],
    ['198.18.0.1', 'benchmarking'],
    ['198.51.100.7', 'documentation'],
    ['203.0.113.7', 'documentation'],
    ['224.0.0.1', 'multicast'],
    ['239.255.255.250', 'multicast'],
    ['240.0.0.1', 'reserved'],
    ['255.255.255.255', 'broadcast'],
    ['::', 'unspecified'],
    ['::1', 'loopback'],
    ['::ffff:127.0.0.1', 'IPv4-mapped loopback'],
    ['::ffff:7f00:1', 'IPv4-mapped loopback (hex)'],
    ['::ffff:169.254.169.254', 'IPv4-mapped metadata'],
    ['::ffff:8.8.8.8', 'IPv4-mapped (never a legitimate target)'],
    ['::127.0.0.1', 'IPv4-compatible loopback'],
    ['64:ff9b::7f00:1', 'NAT64 loopback'],
    ['64:ff9b::a9fe:a9fe', 'NAT64 metadata'],
    ['fc00::1', 'unique local'],
    ['fd12:3456:789a::1', 'unique local'],
    ['fe80::1', 'link-local'],
    ['fe80::1%eth0', 'link-local with zone'],
    ['fec0::1', 'site-local'],
    ['ff02::1', 'multicast'],
    ['2001::1', 'Teredo'],
    ['2001:db8::1', 'documentation'],
    ['2002:7f00:1::1', '6to4 loopback'],
    ['2002:a9fe:a9fe::1', '6to4 metadata'],
    ['fd00:ec2::254', 'AWS IPv6 metadata'],
    ['not-an-ip', 'not an address'],
    ['', 'empty'],
  ])('blocks %s (%s)', address => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each([
    '1.1.1.1',
    '8.8.8.8',
    '93.184.216.34',
    '100.63.255.255',
    '100.128.0.1',
    '172.15.255.255',
    '172.32.0.1',
    '169.253.255.255',
    '192.169.0.1',
    '223.255.255.254',
    '2606:4700:4700::1111',
    '2a00:1450:4001:81b::200e',
    '2001:4860:4860::8888',
  ])('allows %s', address => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe('resolveSafeUrl', () => {
  it.each([
    ['http://127.0.0.1/hook', 'loopback'],
    ['http://127.1/hook', 'short loopback'],
    ['http://2130706433/hook', 'decimal loopback'],
    ['http://0x7f000001/hook', 'hex loopback'],
    ['http://0x7f.0.0.1/hook', 'hex octet loopback'],
    ['http://0177.0.0.1/hook', 'octal loopback'],
    ['http://017700000001/hook', 'octal integer loopback'],
    ['http://0/hook', 'zero'],
    ['http://0.0.0.0:8000/hook', 'unspecified'],
    ['http://2852039166/latest/meta-data/', 'decimal metadata'],
    ['http://0xa9fea9fe/latest/meta-data/', 'hex metadata'],
    ['http://169.254.169.254/latest/meta-data/', 'metadata'],
    ['http://10.0.0.5:27017/', 'private'],
    ['http://192.168.0.1/', 'private'],
    ['http://172.16.4.4/', 'private'],
    ['http://100.64.1.1/', 'CGNAT'],
    ['http://224.0.0.1/', 'multicast'],
    ['http://[::1]:8000/', 'IPv6 loopback'],
    ['http://[::]/', 'IPv6 unspecified'],
    ['http://[::ffff:127.0.0.1]/', 'IPv4-mapped loopback'],
    ['http://[::ffff:a9fe:a9fe]/', 'IPv4-mapped metadata'],
    ['http://[0:0:0:0:0:ffff:7f00:1]/', 'expanded IPv4-mapped loopback'],
    ['http://[fe80::1]/', 'IPv6 link-local'],
    ['http://[fd00::1]/', 'IPv6 unique local'],
    ['http://[ff02::1]/', 'IPv6 multicast'],
    ['http://[64:ff9b::7f00:1]/', 'NAT64 loopback'],
    ['http://localhost:8000/', 'localhost'],
    ['http://LOCALHOST/', 'localhost, upper case'],
    ['http://localhost./', 'localhost with trailing dot'],
    ['http://app.localhost/', 'localhost subdomain'],
    ['http://127.0.0.1./', 'loopback with trailing dot'],
    ['ftp://example.com/file', 'ftp'],
    ['file:///etc/passwd', 'file'],
    ['gopher://example.com/', 'gopher'],
    ['javascript:alert(1)', 'javascript'],
    ['//example.com/hook', 'no scheme'],
    ['example.com/hook', 'no scheme'],
    ['http://user:pass@93.184.216.34/', 'credentials'],
    ['http://', 'no host'],
    ['', 'empty'],
    [`https://93.184.216.34/${'a'.repeat(2100)}`, 'too long'],
  ])('rejects %s (%s)', async url => {
    await expect(resolveSafeUrl(url, neverLookup)).rejects.toBeInstanceOf(
      UnsafeUrlError,
    );
  });

  it('accepts a public IP literal without a DNS lookup', async () => {
    const target = await resolveSafeUrl(
      'https://93.184.216.34:8443/hook?x=1',
      neverLookup,
    );
    expect(target.address).toBe('93.184.216.34');
    expect(target.family).toBe(4);
    expect(target.url.href).toBe('https://93.184.216.34:8443/hook?x=1');
  });

  it('accepts a public IPv6 literal', async () => {
    const target = await resolveSafeUrl(
      'https://[2606:4700:4700::1111]/hook',
      neverLookup,
    );
    expect(target.address).toBe('2606:4700:4700::1111');
    expect(target.family).toBe(6);
  });

  it('resolves a host name and returns the address to connect to', async () => {
    const lookup = vi.fn(lookupOf('93.184.216.34'));
    const target = await resolveSafeUrl('https://hooks.example.com/a', lookup);
    expect(lookup).toHaveBeenCalledWith('hooks.example.com');
    expect(target).toMatchObject({ address: '93.184.216.34', family: 4 });
  });

  it.each([
    ['127.0.0.1'],
    ['10.1.2.3'],
    ['169.254.169.254'],
    ['::1'],
    ['fd00::5'],
    ['::ffff:10.0.0.1'],
  ])('rejects a host name that resolves to %s', async address => {
    await expect(
      resolveSafeUrl('https://internal.example.com/', lookupOf(address)),
    ).rejects.toThrow('public address');
  });

  it('rejects a host with one private address among public ones', async () => {
    await expect(
      resolveSafeUrl(
        'https://mixed.example.com/',
        lookupOf('93.184.216.34', '10.0.0.1'),
      ),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it('rejects a host that does not resolve', async () => {
    await expect(
      resolveSafeUrl('https://nx.example.com/', lookupOf()),
    ).rejects.toBeInstanceOf(UnsafeUrlError);
    await expect(
      resolveSafeUrl('https://nx.example.com/', async () => {
        throw new Error('ENOTFOUND');
      }),
    ).rejects.toThrow('could not be resolved');
  });
});
