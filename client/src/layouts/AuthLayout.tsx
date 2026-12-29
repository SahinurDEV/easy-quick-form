import { Link, Outlet, useLocation } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { ThemeToggle } from '../components/header/ThemeToggle';
import { LanguageSwitcher } from '../components/header/LanguageSwitcher';
import { useT } from '../i18n';

export default function AuthLayout() {
  const { pathname } = useLocation();
  const { t } = useT();

  return (
    <div className="flex h-[100dvh] flex-col">
      <header className="fixed left-0 right-0 top-0 z-30 border-b bg-background/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
          <Link to="/">
            {/* The name of the app is not translated. */}
            <h1
              lang="en"
              className="whitespace-nowrap font-cursive text-2xl font-bold text-primary sm:text-3xl"
            >
              Easy Quick Form
            </h1>
          </Link>
          <div className="flex shrink-0 items-center gap-1 sm:gap-6">
            <div className="flex items-center gap-1">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
            <Button
              className="border-primary px-2.5 text-primary hover:text-primary sm:px-8"
              variant="outline"
              size="lg"
              asChild
            >
              <Link to="/demo">{t('nav.demo')}</Link>
            </Button>
            {pathname !== '/login' && (
              <Button size="lg" className="px-2.5 sm:px-8" asChild>
                <Link to="/login">{t('nav.signIn')}</Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <main
        className={`mx-auto mt-16 w-full max-w-[1440px] flex-grow px-3 py-5 sm:px-6 ${
          pathname === '/demo' ? '' : 'flex'
        }`}
      >
        {pathname === '/demo' ? (
          <Outlet />
        ) : (
          <section className="mx-auto w-[424px] self-center">
            <Outlet />
          </section>
        )}
      </main>
    </div>
  );
}
