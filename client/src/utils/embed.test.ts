import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  embeddedFormTheme,
  embedSnippet,
  formLink,
  safeRedirectUrl,
} from './embed';

const ORIGIN = 'https://forms.example.com';
const FORM_ID = '65f1c0ffee65f1c0ffee65f1';

/** Puts the snippet into the page the way an owner's site would. */
const install = (snippet: string) => {
  const holder = document.createElement('div');
  holder.innerHTML = snippet;
  const frame = holder.querySelector('iframe')!;
  document.body.append(frame);
  // Scripts added through innerHTML do not run: run its text ourselves.
  new Function(holder.querySelector('script')!.textContent!)();
  return frame;
};

const post = (init: MessageEventInit) =>
  window.dispatchEvent(new MessageEvent('message', init));

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('embedSnippet', () => {
  it('frames the form in embed mode', () => {
    const frame = install(embedSnippet(ORIGIN, FORM_ID));

    expect(frame.getAttribute('src')).toBe(
      `${ORIGIN}/forms/${FORM_ID}?embed=1`,
    );
    expect(frame.getAttribute('title')).toBe('Form');
    expect(formLink(ORIGIN, FORM_ID)).toBe(`${ORIGIN}/forms/${FORM_ID}`);
  });

  it('fits the frame to the height its own form reports', () => {
    const frame = install(embedSnippet(ORIGIN, FORM_ID));

    post({
      origin: ORIGIN,
      source: frame.contentWindow,
      data: { type: 'eqf:height', formId: FORM_ID, height: 812.4 },
    });

    expect(frame.style.height).toBe('813px');
  });

  it.each([
    ['another origin', { origin: 'https://evil.example' }],
    ['another window', { source: window }],
    ['another kind of message', { data: { type: 'x', height: 900 } }],
    [
      'another form',
      { data: { type: 'eqf:height', formId: 'other', height: 900 } },
    ],
    [
      'a height that is not a number',
      {
        data: {
          type: 'eqf:height',
          formId: FORM_ID,
          height: '900px;position:fixed',
        },
      },
    ],
    [
      'an absurd height',
      { data: { type: 'eqf:height', formId: FORM_ID, height: 1e9 } },
    ],
    [
      'a tiny height',
      { data: { type: 'eqf:height', formId: FORM_ID, height: 0 } },
    ],
    ['no data', { data: null }],
  ])('ignores a message from %s', (_name, override) => {
    const frame = install(embedSnippet(ORIGIN, FORM_ID));

    post({
      origin: ORIGIN,
      source: frame.contentWindow,
      data: { type: 'eqf:height', formId: FORM_ID, height: 900 },
      ...override,
    });

    expect(frame.style.height).toBe('');
  });

  it('cannot be broken out of through the form id', () => {
    const snippet = embedSnippet(ORIGIN, '"></iframe><script>alert(1)//');

    expect(snippet.match(/<script>/g)).toHaveLength(1);
    expect(snippet).toContain('id="eqf-form-iframescriptalert1"');
  });
});

describe('safeRedirectUrl', () => {
  it('accepts http and https addresses', () => {
    expect(safeRedirectUrl('https://example.com/a?b=1')?.href).toBe(
      'https://example.com/a?b=1',
    );
    expect(safeRedirectUrl('http://example.com')?.host).toBe('example.com');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://example.com',
    '//example.com',
    '/path',
    'https://user:pw@example.com',
    '',
    null,
    undefined,
    42,
  ])('refuses %s', value => {
    expect(safeRedirectUrl(value)).toBeNull();
  });
});

describe('embeddedFormTheme', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it.each([
    ['/forms/abc?embed=1', 'light'],
    ['/forms/abc?embed=1&theme=dark', 'dark'],
    ['/forms/abc?embed=1&theme=auto', 'system'],
    ['/forms/abc?embed=1&theme=pink', 'light'],
    ['/forms/abc', null],
    ['/forms/abc?theme=dark', null],
    ['/my-forms?embed=1&theme=dark', null],
    ['/login?embed=1', null],
  ])('%s gives %s', (address, theme) => {
    window.history.replaceState(null, '', address);

    expect(embeddedFormTheme()).toBe(theme);
  });
});
