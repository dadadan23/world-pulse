import { describe, it, expect } from 'vitest';
import { resolveServerUrl } from './config';

const LOCAL = 'http://localhost:3000';
const lan = { protocol: 'http:', origin: 'http://192.168.1.20:3000' };

describe('resolveServerUrl', () => {
  it('uses the address the page came from in a production web build', () => {
    expect(resolveServerUrl(undefined, false, lan)).toBe(lan.origin);
  });

  it('uses the local server in the desktop app, whose page is a file', () => {
    expect(resolveServerUrl(undefined, false, { protocol: 'file:', origin: 'null' })).toBe(LOCAL);
  });

  it('uses the local server in development, where Vite serves the page', () => {
    expect(resolveServerUrl(undefined, true, lan)).toBe(LOCAL);
  });

  it('prefers VITE_SERVER_URL', () => {
    expect(resolveServerUrl('http://example.test', false, lan)).toBe('http://example.test');
  });
});
