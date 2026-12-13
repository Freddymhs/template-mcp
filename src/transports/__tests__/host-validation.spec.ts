import { describe, expect, it } from 'vitest';
import { isAllowedHost, isAllowedOrigin } from '../host-validation.js';

const ALLOWED = ['localhost', '127.0.0.1', '[::1]'];

describe('isAllowedHost', () => {
  it.each([
    ['localhost:3000', true],
    ['127.0.0.1:3000', true],
    ['[::1]:3000', true],
    ['LOCALHOST', true],
    ['evil.example.com', false],
    ['localhost.evil.com', false],
    [undefined, false],
    ['', false],
  ])('%s → %s', (host, expected) => {
    expect(isAllowedHost(host, ALLOWED)).toBe(expected);
  });
});

describe('isAllowedOrigin', () => {
  it.each([
    [undefined, true],
    ['http://localhost:5173', true],
    ['https://127.0.0.1', true],
    ['http://evil.example.com', false],
    ['null', false],
    ['no-es-url', false],
  ])('%s → %s', (origin, expected) => {
    expect(isAllowedOrigin(origin, ALLOWED)).toBe(expected);
  });
});
