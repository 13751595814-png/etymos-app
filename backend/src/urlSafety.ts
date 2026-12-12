import { lookup } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Agent } from 'undici';

export class UnsafeEndpointError extends Error {}

const restricted = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3],
] as const) restricted.addSubnet(network, prefix, 'ipv4');
restricted.addAddress('168.63.129.16', 'ipv4'); // Azure platform service
for (const [network, prefix] of [
  ['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2001::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
] as const) restricted.addSubnet(network, prefix, 'ipv6');

export function isLoopbackHost(host: string) {
  return ['localhost', '127.0.0.1', '::1'].includes(host);
}

export function sameEndpointOrigin(left: string, right: string) {
  const origin = URL.canParse(left) ? new URL(left).origin : undefined;
  return origin !== undefined && URL.canParse(right) && new URL(right).origin === origin;
}

type Policy = 'public' | 'private' | 'loopback' | 'any';
const addressAllowed = (address: string, policy: Policy) => {
  if (policy === 'loopback') return isLoopbackHost(address);
  if (policy === 'any') return true;
  const isRestricted = restricted.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
  return policy === 'private' ? isRestricted : !isRestricted;
};

function endpointPolicy(url: URL): Policy {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new UnsafeEndpointError('Use an HTTP or HTTPS endpoint without credentials in the URL.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isLoopbackHost(host)) return 'loopback';
  const allowPrivate = process.env.ALLOW_PRIVATE_ENDPOINTS === '1';
  if (url.protocol === 'http:' && !allowPrivate) {
    throw new UnsafeEndpointError('Use HTTPS or a loopback endpoint.');
  }
  const policy = url.protocol === 'http:' ? 'private' : allowPrivate ? 'any' : 'public';
  if (isIP(host) && !addressAllowed(host, policy)) {
    throw new UnsafeEndpointError('The endpoint address is blocked.');
  }
  return policy;
}

export function checkedEndpoint(value: string) {
  if (!URL.canParse(value)) throw new UnsafeEndpointError('Enter a valid endpoint URL.');
  const url = new URL(value);
  endpointPolicy(url);
  return url;
}

function guardedLookup(policy: Policy): LookupFunction {
  return (host, options, callback) => {
    // The socket uses these checked addresses directly, with the original hostname for TLS.
    lookup(host, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 0);
      if (!addresses.length || addresses.some(({ address }) => !addressAllowed(address, policy))) {
        return callback(new UnsafeEndpointError('The endpoint resolves to a blocked address.'), '', 0);
      }
      if (options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

const dispatchers = {
  public: new Agent({ connect: { lookup: guardedLookup('public') } }),
  private: new Agent({ connect: { lookup: guardedLookup('private') } }),
  loopback: new Agent({ connect: { lookup: guardedLookup('loopback') } }),
  any: new Agent(),
};

export async function fetchEndpoint(url: URL, init: RequestInit) {
  const dispatcher = dispatchers[endpointPolicy(url)];
  const options = { ...init, redirect: 'error', dispatcher } satisfies RequestInit & { dispatcher: Agent };
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error instanceof Error && error.cause instanceof UnsafeEndpointError) throw error.cause;
    throw error;
  }
}
