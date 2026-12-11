import { describe, expect, test } from 'vitest';
import { PAGE_SIZE, filtersToQuery, isUuid, pageRange, parseFilters } from './filters';

const KEYWORD = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b';

describe('parseFilters', () => {
  test('reads every supported filter', () => {
    expect(
      parseFilters({
        risk: 'high',
        category: 'lookalike_site',
        status: 'in_review',
        keyword: KEYWORD,
        from: '2026-12-01',
        to: '2026-12-11',
        page: '3',
      })
    ).toEqual({
      risk: 'high',
      category: 'lookalike_site',
      status: 'in_review',
      keywordId: KEYWORD,
      from: '2026-12-01',
      to: '2026-12-11',
      page: 3,
    });
  });

  test('drops anything it does not recognise', () => {
    expect(
      parseFilters({
        risk: 'extreme',
        category: "x'; drop table",
        status: 'deleted',
        keyword: 'not-a-uuid',
        from: '12/01/2026',
        to: '2026-13-99x',
        page: '-4',
      })
    ).toEqual({ risk: null, category: null, status: null, keywordId: null, from: null, to: null, page: 1 });
  });

  test('drops a date that has the right shape but does not exist', () => {
    expect(parseFilters({ from: '2026-02-31', to: '2026-13-01' })).toMatchObject({ from: null, to: null });
  });

  test('accepts the unclassified risk filter', () => {
    expect(parseFilters({ risk: 'unclassified' }).risk).toBe('unclassified');
  });

  test('uses the first value when a parameter is repeated', () => {
    expect(parseFilters({ risk: ['low', 'high'] }).risk).toBe('low');
  });
});

describe('filtersToQuery', () => {
  test('round-trips through parseFilters', () => {
    const filters = parseFilters({ risk: 'high', status: 'new', from: '2026-12-01' });
    const query = filtersToQuery(filters, 2);
    expect(query).toBe('risk=high&status=new&from=2026-12-01&page=2');
    expect(parseFilters(Object.fromEntries(new URLSearchParams(query)))).toEqual({ ...filters, page: 2 });
  });

  test('is empty when nothing is set', () => {
    expect(filtersToQuery(parseFilters({}))).toBe('');
  });
});

test('pageRange gives zero-based inclusive bounds', () => {
  expect(pageRange(1)).toEqual({ from: 0, to: PAGE_SIZE - 1 });
  expect(pageRange(3)).toEqual({ from: PAGE_SIZE * 2, to: PAGE_SIZE * 3 - 1 });
});

test('isUuid', () => {
  expect(isUuid(KEYWORD)).toBe(true);
  expect(isUuid('123')).toBe(false);
  expect(isUuid(null)).toBe(false);
});
