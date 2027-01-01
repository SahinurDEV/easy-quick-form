import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../components/ui/Card';
import { LogoMark } from '../../components/shared/Logo';
import SignInButtons from '../../components/auth/SignInButtons';
import { GOOGLE_CLIENT_ID } from '../../utils/constants';
import { useAuth } from '../../contexts/AuthContext';
import useTitle from '../../hooks/useTitle';
import { useT } from '../../i18n';

export default function Login() {
  const { setPersist } = useAuth();
  const { t } = useT();
  useTitle(`${t('login.title')} | Easy Quick Form`);

  // Keep users signed in across reloads (refresh-token based).
  useEffect(() => {
    setPersist(true);
    localStorage.setItem('persist', 'true');
  }, [setPersist]);

  return (
    <Card className="text-center">
      <CardHeader className="space-y-2 pb-4">
        <LogoMark className="mx-auto mb-3 h-12 w-12" />
        <CardTitle>{t('login.title')}</CardTitle>
        <CardDescription>{t('login.tagline')}</CardDescription>
      </CardHeader>
      <CardContent className="pb-8">
        {GOOGLE_CLIENT_ID ? (
          <SignInButtons />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('login.notConfigured')}
          </p>
        )}
        <p className="mt-6 text-sm text-muted-foreground">
          {t('login.tryFirst')}{' '}
          <Link
            to="/demo"
            className="font-medium text-primary underline underline-offset-4"
          >
            {t('login.tryLink')}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
