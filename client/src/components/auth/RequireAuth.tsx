import { lazy, Suspense } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

const Landing = lazy(() => import('../../pages/Landing'));

export default function RequireAuth() {
  const { auth } = useAuth();
  const { pathname } = useLocation();

  if (auth.accessToken) return <Outlet />;
  // "/" is the builder for its owner and the landing page for everyone else.
  if (pathname === '/')
    return (
      <Suspense>
        <Landing />
      </Suspense>
    );

  return (
    <Navigate
      to={`/login?callbackUrl=${encodeURIComponent(pathname)}`}
      replace
    />
  );
}
