import { Trash2Icon } from 'lucide-react';
import ProfileDetails from '../components/settings/ProfileDetails';
import { Button } from '../components/ui/Button';
import useTitle from '../hooks/useTitle';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/AlertDialog';
import { useMutation } from '@tanstack/react-query';
import useAxiosPrivate from '../hooks/useAxiosPrivate';
import useLogout from '../hooks/useLogout';
import { toast } from 'react-hot-toast';
import { useT } from '../i18n';

export default function Settings() {
  const axiosPrivate = useAxiosPrivate();
  const logout = useLogout();

  const { t } = useT();
  useTitle(`${t('settings.title')} | Easy Quick Form`);

  const { mutate, isPending } = useMutation({
    mutationFn: () => axiosPrivate.delete('/user/delete-account'),
    onSuccess: () => toast.success(t('settings.accountDeleted')),
    onError: () => toast.error(t('settings.accountDeleteError')),
  });

  return (
    <div className="mt-1">
      <section className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h1 className="text-2xl font-bold tracking-tight">
            {t('settings.heading')}
          </h1>
          <p className="text-muted-foreground">{t('settings.subheading')}</p>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              className="gap-2 whitespace-nowrap text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2Icon className="h-5 w-5" />
              <span>{t('settings.deleteAccount')}</span>
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('settings.deleteAccountTitle')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('settings.deleteAccountDescription')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="sm:space-x-4">
              <Button
                variant="destructive"
                isLoading={isPending}
                onClick={() => {
                  mutate();
                  logout();
                }}
              >
                {t('settings.deleteAccountConfirm')}
              </Button>
              <AlertDialogCancel disabled={isPending}>
                {t('common.cancel')}
              </AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
      <section className="mt-6 space-y-8 rounded-lg border p-8 pt-6">
        <ProfileDetails />
      </section>
    </div>
  );
}
