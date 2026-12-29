/** The message an embedded form sends to the page around it. */
export const EMBED_HEIGHT_MESSAGE = 'eqf:height';

export type EmbedHeightMessage = {
  type: typeof EMBED_HEIGHT_MESSAGE;
  formId: string;
  height: number;
};

/** True when this page is shown inside a frame of any page. */
export const isFramed = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

/**
 * The theme of an embedded form, or null on every other page. The page
 * around the form decides: light unless its address says `theme=dark`, or
 * `theme=auto` to follow the visitor's device. The visitor's own choice for
 * the app is neither used nor changed.
 */
export const embeddedFormTheme = (): 'light' | 'dark' | 'system' | null => {
  if (!/^\/forms\/[^/]+\/?$/.test(window.location.pathname)) return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('embed') !== '1' && !isFramed()) return null;
  const theme = params.get('theme');
  return theme === 'dark' ? 'dark' : theme === 'auto' ? 'system' : 'light';
};

/** True when this page is shown inside a frame of another site. */
export const isFramedByAnotherSite = () => {
  if (!isFramed()) return false;
  try {
    // Reading the address of a page from another site throws.
    return window.top?.location.origin !== window.location.origin;
  } catch {
    return true;
  }
};

/**
 * The address to leave to after submitting, or null when it is not a plain
 * http(s) one. The server only stores and sends such addresses; this is the
 * last check before the browser is told to go there.
 */
export const safeRedirectUrl = (value: unknown) => {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password
      ? url
      : null;
  } catch {
    return null;
  }
};

/** Leaves the form page; an embedded form takes the page around it along. */
export const leaveTo = (url: URL, embedded: boolean) => {
  if (embedded) {
    try {
      // Browsers allow this after the visitor's click on "Submit".
      if (window.top) window.top.location.href = url.href;
      return;
    } catch {
      // Not allowed (e.g. a sandboxed frame): the link on screen remains.
      return;
    }
  }
  window.location.assign(url.href);
};

export const formLink = (origin: string, formId: string) =>
  `${origin}/forms/${encodeURIComponent(formId)}`;

/**
 * The HTML an owner pastes into their site. The script only listens to
 * messages of its own frame, from this app's origin and of the expected
 * shape, and does nothing but set the height of the frame.
 */
export const embedSnippet = (origin: string, formId: string) => {
  const id = formId.replace(/[^a-zA-Z0-9_-]/g, '');
  const elementId = `eqf-form-${id}`;
  const json = (value: string) =>
    JSON.stringify(value).replace(/</g, '\\u003c');

  return `<iframe id="${elementId}" src="${formLink(origin, id)}?embed=1" title="Form" width="100%" height="600" style="border:0;width:100%" loading="lazy"></iframe>
<script>
(function () {
  var frame = document.getElementById(${json(elementId)});
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!frame || event.origin !== ${json(origin)}) return;
    if (event.source !== frame.contentWindow) return;
    if (!data || data.type !== ${json(EMBED_HEIGHT_MESSAGE)} || data.formId !== ${json(id)}) return;
    if (typeof data.height !== 'number' || !isFinite(data.height)) return;
    if (data.height < 50 || data.height > 20000) return;
    frame.style.height = Math.ceil(data.height) + 'px';
  });
})();
</script>`;
};
