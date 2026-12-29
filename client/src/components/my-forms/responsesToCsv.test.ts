import { describe, expect, it } from 'vitest';

import {
  escapeCsvField,
  responsesToCsv,
  responsesToTable,
} from './responsesToCsv';
import type { FormResponse } from './responsesToCsv';

const submittedAt = '2024-01-02T03:04:05.000Z';

describe('responsesToCsv', () => {
  it('builds one column per element plus a Submitted At column', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: 'Alice',
          },
          { elementType: 'number', question: '<p>Age</p>', answer: 30 },
          {
            elementType: 'date',
            question: '<p>Birthday</p>',
            answer: '1990-05-01T00:00:00.000Z',
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      'Name,Age,Birthday,Submitted At\r\n' +
        `Alice,30,1990-05-01T00:00:00.000Z,${submittedAt}`,
    );
  });

  it('escapes commas, quotes and newlines', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'multi-line',
            question: '<p>Comment</p>',
            answer: 'Doe, Jane "JD"\nSecond line',
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      'Comment,Submitted At\r\n' +
        `"Doe, Jane ""JD""\nSecond line",${submittedAt}`,
    );
  });

  it('quotes a header that contains a comma', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'single-line',
            question: '<p>City, state &amp; country?</p>',
            answer: 'NYC',
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      `"City, state & country?",Submitted At\r\nNYC,${submittedAt}`,
    );
  });

  it('unions columns across responses and leaves missing answers empty', () => {
    const responses: FormResponse[] = [
      {
        createdAt: '2024-01-01T00:00:00.000Z',
        response: [
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: 'Alice',
          },
        ],
      },
      {
        createdAt: '2024-01-03T00:00:00.000Z',
        response: [
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: 'Bob',
          },
          {
            elementType: 'single-line',
            question: '<p>City</p>',
            answer: 'NYC',
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      'Name,City,Submitted At\r\n' +
        'Alice,,2024-01-01T00:00:00.000Z\r\n' +
        'Bob,NYC,2024-01-03T00:00:00.000Z',
    );
  });

  it('joins checklist answers and renders booleans as Yes/No', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'checklist',
            question: '<p>Colors</p>',
            answer: ['Red', 'Green'],
          },
          {
            elementType: 'switch',
            question: '<p>Subscribe</p>',
            answer: true,
          },
          {
            elementType: 'checkbox',
            question: '<p>Agree</p>',
            answer: false,
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      `Colors,Subscribe,Agree,Submitted At\r\nRed; Green,Yes,No,${submittedAt}`,
    );
  });

  it('formats date ranges with and without an end date', () => {
    const responses: FormResponse[] = [
      {
        createdAt: '2024-01-06T00:00:00.000Z',
        response: [
          {
            elementType: 'date-range',
            question: '<p>Trip</p>',
            answer: {
              from: '2024-01-01T00:00:00.000Z',
              to: '2024-01-05T00:00:00.000Z',
            },
          },
        ],
      },
      {
        createdAt: '2024-01-07T00:00:00.000Z',
        response: [
          {
            elementType: 'date-range',
            question: '<p>Trip</p>',
            answer: { from: '2024-02-01T00:00:00.000Z' },
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      'Trip,Submitted At\r\n' +
        '2024-01-01T00:00:00.000Z - 2024-01-05T00:00:00.000Z,2024-01-06T00:00:00.000Z\r\n' +
        '2024-02-01T00:00:00.000Z,2024-01-07T00:00:00.000Z',
    );
  });

  it('strips HTML from rich-text answers', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'rich-text',
            question: '<p>Bio</p>',
            answer: '<p>Hello <strong>world</strong></p><p>Second</p>',
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      `Bio,Submitted At\r\n"Hello world\nSecond",${submittedAt}`,
    );
  });

  it('keeps a column for a question whose answer is empty', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: null,
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      `Name,Submitted At\r\n,${submittedAt}`,
    );
  });

  it('keeps duplicate questions in separate columns', () => {
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: 'First',
          },
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: 'Second',
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      `Name,Name,Submitted At\r\nFirst,Second,${submittedAt}`,
    );
  });

  it('returns only the Submitted At header when there are no responses', () => {
    expect(responsesToCsv([])).toBe('Submitted At');
    expect(responsesToCsv([{ createdAt: submittedAt, response: [] }])).toBe(
      `Submitted At\r\n${submittedAt}`,
    );
  });
});

describe('escapeCsvField', () => {
  it('neutralises spreadsheet formulas but leaves numbers alone', () => {
    expect(escapeCsvField('=2+5')).toBe("'=2+5");
    expect(escapeCsvField('@handle')).toBe("'@handle");
    expect(escapeCsvField('-5')).toBe('-5');
    expect(escapeCsvField('+3.14')).toBe('+3.14');
  });
});

describe('responsesToCsv with attached files', () => {
  it('lists the file names of a file upload answer', () => {
    const file = (name: string, id: string) => ({
      id,
      name,
      size: 1234,
      type: 'application/pdf',
    });
    const responses: FormResponse[] = [
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'file-upload',
            question: '<p>Your CV</p>',
            answer: [file('cv.pdf', 'a'.repeat(32)), file('photo, 1.png', 'b')],
          },
        ],
      },
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'file-upload',
            question: '<p>Your CV</p>',
            answer: [],
          },
        ],
      },
      {
        createdAt: submittedAt,
        response: [
          {
            elementType: 'file-upload',
            question: '<p>Your CV</p>',
            // A name that a spreadsheet would run as a formula.
            answer: [file('=HYPERLINK("http://evil.example").pdf', 'c')],
          },
        ],
      },
    ];

    expect(responsesToCsv(responses)).toBe(
      'Your CV,Submitted At\r\n' +
        `"cv.pdf; photo, 1.png",${submittedAt}\r\n` +
        `,${submittedAt}\r\n` +
        `"'=HYPERLINK(""http://evil.example"").pdf",${submittedAt}`,
    );
  });
});

describe('responsesToTable', () => {
  it('returns the columns and cells the CSV is built from', () => {
    const table = responsesToTable([
      {
        createdAt: '2026-12-01T10:00:00.000Z',
        response: [
          {
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: 'Ada',
          },
          { elementType: 'switch', question: '<p>Lunch?</p>', answer: false },
        ],
      },
      {
        createdAt: '2026-12-02T10:00:00.000Z',
        response: [
          { elementType: 'number', question: '<p>Age</p>', answer: '36' },
        ],
      },
    ]);

    expect(table.columns.map(column => column.header)).toEqual([
      'Name',
      'Lunch?',
      'Age',
    ]);
    const cells = (row: number) =>
      table.columns.map(column => table.rows[row].cells.get(column.id));
    expect(cells(0)).toEqual(['Ada', 'No', undefined]);
    expect(cells(1)).toEqual([undefined, undefined, '36']);
    expect(table.rows[1].submittedAt).toBe('2026-12-02T10:00:00.000Z');
  });

  it('writes dates the way the caller asks, in dates and date ranges', () => {
    const table = responsesToTable(
      [
        {
          createdAt: '2026-12-01T10:00:00.000Z',
          response: [
            { elementType: 'date', question: 'When', answer: '2027-01-05' },
            {
              elementType: 'date-range',
              question: 'Stay',
              answer: { from: '2027-06-01', to: '2027-06-03' },
            },
          ],
        },
      ],
      value => `<${String(value)}>`,
    );

    expect([...table.rows[0].cells.values()]).toEqual([
      '<2027-01-05>',
      '<2027-06-01> - <2027-06-03>',
    ]);
  });
});
