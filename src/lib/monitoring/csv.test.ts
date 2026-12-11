import { describe, expect, test } from 'vitest';
import { csvCell, mentionsToCsv, toCsv } from './csv';
import type { Mention } from './types';

const MENTION: Mention = {
  id: '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b',
  url: 'https://joola-outlet.shop/perseus',
  domain: 'joola-outlet.shop',
  hostname: 'joola-outlet.shop',
  title: 'JOOLA Perseus 70% off',
  snippet: 'Replica paddles',
  publishedAt: '2026-12-10T18:22:33Z',
  firstSeenAt: '2026-12-10T19:00:00.000Z',
  aiStatus: 'classified',
  category: 'counterfeit_seller',
  riskScore: 85,
  riskLevel: 'high',
  reasons: ['Deep discount', 'Brand in domain'],
  safeListed: false,
  status: 'confirmed_infringement',
  reviewerNote: 'Checked, "fake" stock',
  promotedDomainId: null,
};

describe('csvCell', () => {
  test('leaves a plain value alone', () => {
    expect(csvCell('joola.com')).toBe('joola.com');
    expect(csvCell(85)).toBe('85');
  });

  test('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a, "b"\nc')).toBe('"a, ""b""\nc"');
  });

  test('renders null as empty', () => {
    expect(csvCell(null)).toBe('');
  });

  test.each(['=HYPERLINK("http://evil")', '+1', '-1', '@SUM(A1)', '\tx'])(
    'neutralises the spreadsheet formula %s',
    (value) => {
      expect(csvCell(value).replace(/^"/, '').startsWith("'")).toBe(true);
    }
  );
});

test('toCsv joins rows with CRLF and ends with a line break', () => {
  expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('a,b\r\n1,x\r\n');
});

describe('mentionsToCsv', () => {
  const [header, row] = mentionsToCsv([MENTION]).trim().split('\r\n');

  test('has the required columns', () => {
    expect(header).toBe('URL,Domain,Date found,Published,Risk level,Risk score,Category,Reasons,Status,Notes');
  });

  test('writes one mention per row with day-precision dates', () => {
    expect(row).toBe(
      'https://joola-outlet.shop/perseus,joola-outlet.shop,2026-12-10,2026-12-10,high,85,' +
        'Counterfeit seller,Deep discount; Brand in domain,Confirmed infringement,"Checked, ""fake"" stock"'
    );
  });

  test('marks an unclassified mention and leaves a missing date blank', () => {
    const line = mentionsToCsv([
      { ...MENTION, aiStatus: 'pending', category: null, riskScore: null, riskLevel: null, reasons: [], publishedAt: null },
    ])
      .trim()
      .split('\r\n')[1];
    expect(line).toContain(',2026-12-10,,unclassified,,,,');
  });
});
