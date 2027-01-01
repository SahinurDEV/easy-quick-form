import { cn } from '@/lib/utils';

/** The mark: a form with one answered question. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn('h-8 w-8 shrink-0', className)}
    >
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <rect x="7" y="8" width="18" height="4" rx="2" fill="#fff" />
      <rect
        x="7"
        y="16"
        width="8"
        height="8"
        rx="2.5"
        fill="#fff"
        fillOpacity=".3"
      />
      <path
        d="m9 20 1.6 1.7L14.4 17"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="18"
        y="18"
        width="7"
        height="4"
        rx="2"
        fill="#fff"
        fillOpacity=".6"
      />
    </svg>
  );
}

interface Props {
  className?: string;
  /** Hide the name on a phone, where the header has no room for it. */
  compact?: boolean;
}

/** The mark and the name of the app. The name is never translated. */
export default function Logo({ className, compact = false }: Props) {
  return (
    <span
      lang="en"
      className={cn(
        'inline-flex items-center gap-2.5 whitespace-nowrap text-lg font-bold tracking-tight text-foreground',
        className,
      )}
    >
      <LogoMark />
      <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>
        Easy Quick Form
      </span>
    </span>
  );
}
