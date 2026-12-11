import { describe, expect, test } from 'vitest';
import { stripControl, truncate } from './text';

describe('truncate', () => {
  test('returns text that already fits unchanged', () => {
    expect(truncate('JOOLA', 5)).toBe('JOOLA');
  });

  test('cuts longer text at the limit', () => {
    expect(truncate('JOOLA paddle', 5)).toBe('JOOLA');
  });

  test('drops an emoji that the cut would split, because the database rejects half of one', () => {
    expect(truncate(`abc\u{1F3D3}def`, 4)).toBe('abc');
  });

  test('keeps an emoji that ends exactly at the limit', () => {
    expect(truncate(`abc\u{1F3D3}def`, 5)).toBe(`abc\u{1F3D3}`);
  });
});

describe('stripControl', () => {
  test('removes a NUL, which Postgres rejects in text and jsonb', () => {
    expect(stripControl('ab\u0000c')).toBe('abc');
  });

  test.each([
    ['\u0001', 'C0 control'],
    ['\u0008', 'backspace'],
    ['\u000B', 'vertical tab'],
    ['\u000C', 'form feed'],
    ['\u001F', 'unit separator'],
    ['\u007F', 'delete'],
    ['\u200B', 'zero-width space'],
    ['\u200F', 'right-to-left mark'],
    ['\u2028', 'line separator'],
    ['\u2029', 'paragraph separator'],
    ['\uFEFF', 'byte order mark'],
  ])('removes %j (%s)', (character) => {
    expect(stripControl(`a${character}b`)).toBe('ab');
  });

  test('keeps tab, line feed and carriage return', () => {
    expect(stripControl('a\tb\nc\rd')).toBe('a\tb\nc\rd');
  });

  test('removes every occurrence', () => {
    expect(stripControl('\u0000a\u0000\u200Bb\u0000')).toBe('ab');
  });

  test('leaves ordinary text, accents and emoji alone', () => {
    expect(stripControl('JOOLA caf\u00E9 \u{1F3D3} 100%')).toBe('JOOLA caf\u00E9 \u{1F3D3} 100%');
  });
});
