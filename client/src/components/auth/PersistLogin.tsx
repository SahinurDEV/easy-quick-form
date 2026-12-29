import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';

import useRefreshToken from '../../hooks/useRefreshToken';
import { initialAuthState, useAuth } from '../../contexts/AuthContext';
import LoadingSvg from '../../assets/loading.svg';
import { useT } from '../../i18n';

export default function PersistLogin() {
  const refresh = useRefreshToken();
  const { auth, setAuth, persist } = useAuth();
  // Only show the spinner when we actually need to restore the session.
  const [isLoading, setIsLoading] = useState(
    () => !auth?.accessToken && persist,
  );
  const navigate = useNavigate();
  const { pathname } = useLocation();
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
          const href =
            pathname === '/'
              ? '/login'
              : `/login?callbackUrl=${encodeURIComponent(pathname)}`;

          setAuth(initialAuthState);
          navigate(href, { replace: true });
        } finally {
          if (isMounted) setIsLoading(false);
        }
      }
    };

    if (!auth?.accessToken && persist) {
      verifyRefreshToken();
    }

    return () => {
      isMounted = false;
    };
  }, [refresh, auth, persist, navigate, pathname, setAuth]);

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
