import { describe, expect, it } from 'vitest';
import {
  escapeCsvCell,
  formatAnswerForCsv,
  responsesToCsv,
  stripHtml,
  type CsvFormResponse,
} from './csv';

describe('escapeCsvCell', () => {
  it('returns plain strings unchanged', () => {
    expect(escapeCsvCell('hello world')).toBe('hello world');
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell(-42)).toBe('-42');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('quotes cells containing commas, quotes, or newlines per RFC 4180', () => {
    expect(escapeCsvCell('a, b')).toBe('"a, b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line 1\nline 2')).toBe('"line 1\nline 2"');
    expect(escapeCsvCell('line 1\r\nline 2')).toBe('"line 1\r\nline 2"');
  });

  it('neutralizes formula injection prefixes', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell('@SUM(1,2)')).toBe('"\'@SUM(1,2)"');
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1");
  });
});

describe('stripHtml', () => {
  it('strips rich-text HTML tags and decodes entities', () => {
    expect(stripHtml('<p>What is your <strong>name</strong>?</p>')).toBe(
      'What is your name?',
    );
    expect(stripHtml('<p>A &amp; B &lt; C</p>')).toBe('A & B < C');
  });
});

describe('formatAnswerForCsv', () => {
  it('formats checklist, switch, checkbox, rich-text, and date-range answers', () => {
    expect(formatAnswerForCsv('checklist', ['Red', 'Blue'])).toBe('Red, Blue');
    expect(formatAnswerForCsv('switch', true)).toBe('Yes');
    expect(formatAnswerForCsv('checkbox', false)).toBe('No');
    expect(formatAnswerForCsv('rich-text', '<p>Hello <em>world</em></p>')).toBe(
      'Hello world',
    );
    expect(
      formatAnswerForCsv('date-range', {
        from: '2026-01-01T00:00:00.000Z',
        to: '2026-01-05T00:00:00.000Z',
      }),
    ).toContain(' - ');
  });
});

describe('responsesToCsv', () => {
  it('builds header and rows with Submitted At and escaped answers', () => {
    const responses: CsvFormResponse[] = [
      {
        _id: 'r1',
        createdAt: '2026-05-01T12:00:00.000Z',
        response: [
          {
            _id: 'i1',
            elementType: 'single-line',
            question: '<p>Full Name</p>',
            answer: 'Ada, Lovelace',
          },
          {
            _id: 'i2',
            elementType: 'checkbox',
            question: 'Subscribed',
            answer: true,
          },
        ],
      },
      {
        _id: 'r2',
        createdAt: '2026-05-02T15:30:00.000Z',
        response: [
          {
            _id: 'i3',
            elementType: 'single-line',
            question: '<p>Full Name</p>',
            answer: 'Grace "Amazing" Hopper',
          },
          {
            _id: 'i4',
            elementType: 'multi-line',
            question: 'Notes',
            answer: 'Line 1\nLine 2',
          },
        ],
      },
    ];

    const csv = responsesToCsv(responses);
    expect(csv).toBe(
      [
        'Submitted At,Full Name,Subscribed,Notes',
        '2026-05-01T12:00:00.000Z,"Ada, Lovelace",Yes,',
        '2026-05-02T15:30:00.000Z,"Grace ""Amazing"" Hopper",,"Line 1\nLine 2"',
      ].join('\r\n'),
    );
  });
});
