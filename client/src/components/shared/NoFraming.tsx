import { Outlet } from 'react-router-dom';

import { isFramedByAnotherSite } from '../../utils/embed';

/**
 * Only public form pages may be shown inside another site. Everything else
 * (sign-in, the builder, My Forms, settings) refuses to render in a frame, so
 * a hostile page cannot lay it under its own buttons. The web server sends
 * the matching headers; this also covers navigation inside a framed form.
 */
export default function NoFraming() {
  if (!isFramedByAnotherSite()) return <Outlet />;

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground">
      <p className="text-sm text-muted-foreground">
        This page cannot be shown inside another site.
      </p>
      <a
        href={window.location.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm font-medium text-primary underline underline-offset-4"
      >
        Open Easy Quick Form in a new tab
      </a>
    </main>
  );
}
