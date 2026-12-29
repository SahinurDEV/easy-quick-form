import { Link, Outlet, NavLink } from 'react-router-dom';
import UserNav from '../components/header/UserNav';
import { ThemeToggle } from '../components/header/ThemeToggle';
import { LanguageSwitcher } from '../components/header/LanguageSwitcher';
import { useT, type AppKey } from '../i18n';

const navItems: { label: AppKey; href: string }[] = [
  {
    label: 'nav.createForm',
    href: '/',
  },
  {
    label: 'nav.myForms',
    href: '/my-forms',
  },
  {
    label: 'nav.settings',
    href: '/settings',
  },
];

export default function BaseLayout() {
  const { t } = useT();

  return (
    <>
      <header className="fixed left-0 right-0 top-0 z-30 border-b bg-background/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
          {/* No room for the name next to the navigation on a phone. */}
          <Link to="/" className="hidden md:block">
            {/* The name of the app is not translated. */}
            <h1
              lang="en"
              className="font-cursive text-3xl font-bold text-primary"
            >
              Easy Quick Form
            </h1>
          </Link>
          <nav className="min-w-0 flex-1 md:flex-none">
            <ul className="grid h-9 w-full max-w-96 grid-cols-3 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground md:w-96">
              {navItems.map(({ label, href }, i) => (
                <li key={i}>
                  <NavLink
                    to={href}
                    className={({ isActive }) =>
                      `inline-flex w-full items-center justify-center whitespace-nowrap rounded-md px-1 py-1 text-xs font-medium ring-offset-background transition-all hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm ${
                        isActive ? 'bg-background text-foreground shadow' : ''
                      }`
                    }
                  >
                    {t(label)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex shrink-0 items-center gap-1 sm:gap-4">
            <div className="flex items-center gap-1">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
            <UserNav />
          </div>
        </div>
      </header>
      <main className="mx-auto mt-16 max-w-[1440px] px-3 py-5 sm:px-6">
        <Outlet />
      </main>
    </>
  );
}
