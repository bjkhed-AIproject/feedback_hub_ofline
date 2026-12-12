import { expect, it } from 'vitest';
import { getImageFileName, isLocalLink } from '../../components/qr/qrFiles';

it.each([
  ['Table 5', 'qr-Table 5.png'],
  ['a/b\\c:d*e?f"g<h>i|j', 'qr-a b c d e f g h i j.png'],
  ['  Café\n टेबल  ', 'qr-Café टेबल.png'],
  ['‮gnp.exe', 'qr-gnp.exe.png'],
  ['???', 'qr-code.png'],
  ['\u{1F600}'.repeat(100), `qr-${'\u{1F600}'.repeat(60)}.png`],
])('turns %j into a safe file name', (label, expected) => {
  expect(getImageFileName(label, 'png')).toBe(expected);
});

it.each([
  ['http://localhost:3000/f/x', true],
  ['http://app.localhost/f/x', true],
  ['http://127.0.0.1/f/x', true],
  ['http://[::1]:3000/f/x', true],
  ['http://192.168.1.20:3000/f/x', false],
  ['https://localhost.example.com/f/x', false],
  ['https://example.com/f/localhost', false],
  ['not a url', false],
])('knows whether %s is local: %s', (url, expected) => {
  expect(isLocalLink(url)).toBe(expected);
});
