import { useEffect } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../components/ui/Card';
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
        <CardTitle lang="en" className="font-cursive text-4xl text-primary">
          Easy Quick Form
        </CardTitle>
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
      </CardContent>
    </Card>
  );
}
