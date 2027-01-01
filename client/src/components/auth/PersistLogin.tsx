import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';

import useRefreshToken from '../../hooks/useRefreshToken';
import { initialAuthState, useAuth } from '../../contexts/AuthContext';
import LoadingSvg from '../../assets/loading.svg';
import { useT } from '../../i18n';

export default function PersistLogin() {
  const refresh = useRefreshToken();
  const { auth, setAuth, persist } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Someone who never signed in here has no session to restore: they get the
  // landing page at once, without waiting for the API.
  const isVisitor = pathname === '/' && !auth?.accessToken && !auth?.email;
  const needsRefresh = !auth?.accessToken && persist && !isVisitor;
  // Only show the spinner when we actually need to restore the session.
  const [isLoading, setIsLoading] = useState(needsRefresh);
  const initialized = useRef(false);
  const { t } = useT();

  useEffect(() => {
    let isMounted = true;

    const verifyRefreshToken = async () => {
      if (!initialized.current) {
        try {
          initialized.current = true;
          await refresh();
        } catch {
          setAuth(initialAuthState);
          // "/" then shows the landing page (see RequireAuth).
          if (pathname !== '/')
            navigate(`/login?callbackUrl=${encodeURIComponent(pathname)}`, {
              replace: true,
            });
        } finally {
          if (isMounted) setIsLoading(false);
        }
      }
    };

    if (needsRefresh) {
      verifyRefreshToken();
    }

    return () => {
      isMounted = false;
    };
  }, [refresh, needsRefresh, navigate, pathname, setAuth]);

  return !persist ? (
    <Outlet />
  ) : isLoading && !auth?.accessToken ? (
    <img
      src={LoadingSvg}
      alt={t('common.loading')}
      className="mx-auto mt-8 h-20"
    />
  ) : (
    <Outlet />
  );
}
