import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CheckIcon, CopyIcon } from 'lucide-react';

import { LanguageSwitcher } from '../components/header/LanguageSwitcher';
import { ThemeToggle } from '../components/header/ThemeToggle';
import MiniBuilder from '../components/landing/MiniBuilder';
import {
  LanguageShowcase,
  LogicShowcase,
  SummaryShowcase,
} from '../components/landing/Showcases';
import Logo from '../components/shared/Logo';
import { Button } from '../components/ui/Button';
import useTitle from '../hooks/useTitle';
import { useT, type AppKey } from '../i18n';

const REPO_URL = 'https://github.com/SahinurDEV/easy-quick-form';

const COMMANDS = `git clone ${REPO_URL}.git
cd easy-quick-form
docker compose up --build`;

const INCLUDED: { title: AppKey; text: AppKey }[] = [
  { title: 'landing.more.files', text: 'landing.more.filesText' },
  { title: 'landing.more.templates', text: 'landing.more.templatesText' },
  { title: 'landing.more.embed', text: 'landing.more.embedText' },
  { title: 'landing.more.notify', text: 'landing.more.notifyText' },
  { title: 'landing.more.limits', text: 'landing.more.limitsText' },
  { title: 'landing.more.csv', text: 'landing.more.csvText' },
];

const container = 'mx-auto w-full max-w-6xl px-4 sm:px-6';
const headingClass =
  'display text-balance text-2xl font-bold sm:text-3xl lg:text-4xl';

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-5 w-5">
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
      />
    </svg>
  );
}

function Header() {
  const { t } = useT();

  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
      <div
        className={`${container} flex h-16 items-center justify-between gap-3`}
      >
        <Link to="/" aria-label="Easy Quick Form" className="flex">
          <Logo compact />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
          <Button variant="ghost" className="hidden gap-2 sm:flex" asChild>
            <a href={REPO_URL}>
              <GitHubMark />
              GitHub
            </a>
          </Button>
          <Button asChild>
            <Link to="/login">{t('nav.signIn')}</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

function Showcase({
  title,
  text,
  flip = false,
  children,
}: {
  title: AppKey;
  text: AppKey;
  /** The example goes left of the text on a wide screen. */
  flip?: boolean;
  children: ReactNode;
}) {
  const { t } = useT();

  return (
    <div className="grid items-center gap-7 lg:grid-cols-2 lg:gap-16">
      <div className={flip ? 'lg:order-2' : undefined}>
        <h2 className={headingClass}>{t(title)}</h2>
        <p className="mt-4 max-w-lg text-pretty text-muted-foreground sm:text-lg">
          {t(text)}
        </p>
      </div>
      {children}
    </div>
  );
}

function SelfHost() {
  const { t } = useT();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(COMMANDS);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('landing.host.copyError'));
    }
  };

  return (
    <section className="border-y bg-muted/40 py-16 sm:py-24">
      <div
        className={`${container} grid items-center gap-8 lg:grid-cols-2 lg:gap-16`}
      >
        <div>
          <h2 className={headingClass}>{t('landing.host.title')}</h2>
          <p className="mt-4 max-w-lg text-pretty text-muted-foreground sm:text-lg">
            {t('landing.host.text')}
          </p>
          <p className="mt-4 max-w-lg text-sm text-muted-foreground">
            {t('landing.host.need')}{' '}
            <a
              href={`${REPO_URL}#getting-started`}
              className="font-medium text-primary underline underline-offset-4"
            >
              {t('landing.host.guide')}
            </a>
          </p>
        </div>
        <div className="min-w-0 overflow-hidden rounded-2xl bg-slate-950 text-slate-100 ring-1 ring-border">
          <div className="flex items-center justify-between border-b border-white/10 py-2 pl-5 pr-2">
            <span className="text-sm text-slate-400">
              {t('landing.host.terminal')}
            </span>
            <button
              type="button"
              onClick={copy}
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white"
            >
              {copied ? (
                <CheckIcon className="h-4 w-4" />
              ) : (
                <CopyIcon className="h-4 w-4" />
              )}
              <span aria-live="polite">
                {t(copied ? 'landing.host.copied' : 'landing.host.copy')}
              </span>
            </button>
          </div>
          <pre
            lang="en"
            tabIndex={0}
            className="overflow-x-auto p-5 font-mono text-[13px] leading-7 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
          >
            <code>{COMMANDS}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const { t } = useT();
  const links = [
    { href: REPO_URL, label: 'GitHub' },
    { href: `${REPO_URL}#readme`, label: t('landing.footer.docs') },
    { href: `${REPO_URL}/issues`, label: t('landing.footer.issues') },
    { href: '/privacy.html', label: t('landing.footer.privacy') },
    { href: '/terms.html', label: t('landing.footer.terms') },
  ];

  return (
    <footer className="border-t py-10">
      <div
        className={`${container} flex flex-col gap-6 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between`}
      >
        <div>
          <Logo className="text-base" />
          <p className="mt-3">
            {t('landing.footer.license')}{' '}
            <a
              href="https://www.sahinur.dev"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Sahinur
            </a>
          </p>
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-3">
          {links.map(({ href, label }) => (
            <li key={href}>
              <a
                href={href}
                className="underline-offset-4 hover:text-foreground hover:underline"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}

/** What someone who is not signed in sees at "/". */
export default function Landing() {
  const { t } = useT();
  useTitle(t('landing.title'));

  return (
    <>
      <Header />
      <main>
        <section className={`${container} pb-16 pt-10 sm:pb-24 sm:pt-16`}>
          <div className="max-w-3xl">
            <h1 className="display whitespace-pre-line text-4xl font-bold sm:text-5xl lg:text-6xl">
              {t('landing.hero.title')}
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-lg text-muted-foreground sm:text-xl">
              {t('landing.hero.text')}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" className="h-12 px-6 text-base" asChild>
                <Link to="/demo">{t('landing.hero.try')}</Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 gap-2.5 px-6 text-base"
                asChild
              >
                <a href={REPO_URL}>
                  <GitHubMark />
                  {t('landing.hero.source')}
                </a>
              </Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              {t('landing.hero.note')}
            </p>
          </div>
          <div className="mt-10 sm:mt-12">
            <MiniBuilder />
          </div>
        </section>

        <section
          className={`${container} space-y-20 pb-20 sm:space-y-28 sm:pb-28`}
        >
          <Showcase title="landing.logic.title" text="landing.logic.text">
            <LogicShowcase />
          </Showcase>
          <Showcase
            title="landing.summary.title"
            text="landing.summary.text"
            flip
          >
            <SummaryShowcase />
          </Showcase>
          <Showcase title="landing.language.title" text="landing.language.text">
            <LanguageShowcase />
          </Showcase>
        </section>

        <SelfHost />

        <section className={`${container} py-16 sm:py-24`}>
          <h2 className={headingClass}>{t('landing.more.title')}</h2>
          <dl className="mt-10 grid gap-x-16 md:grid-cols-2">
            {INCLUDED.map(({ title, text }) => (
              <div key={title} className="border-t py-5">
                <dt className="font-semibold">{t(title)}</dt>
                <dd className="mt-1.5 text-pretty text-muted-foreground">
                  {t(text)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={`${container} pb-20 sm:pb-28`}>
          <div className="flex flex-col gap-7 rounded-2xl bg-primary px-6 py-10 text-primary-foreground sm:px-12 sm:py-14 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className={headingClass}>{t('landing.end.title')}</h2>
              <p className="mt-3 max-w-xl text-pretty opacity-90">
                {t('landing.end.text')}
              </p>
            </div>
            <Button
              size="lg"
              className="h-12 shrink-0 self-start bg-white px-6 text-base text-indigo-700 hover:bg-white/90 lg:self-auto"
              asChild
            >
              <Link to="/login">{t('login.google')}</Link>
            </Button>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
