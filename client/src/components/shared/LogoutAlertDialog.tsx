import useLogout from '../../hooks/useLogout';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTrigger,
  AlertDialogTitle,
} from '../ui/AlertDialog';
import { useT } from '../../i18n';

interface Props {
  children: React.ReactNode;
  closeHandler?: () => void;
}

export default function LogoutAlertDialog({ children, closeHandler }: Props) {
  const logout = useLogout();
  const { t } = useT();

  return (
    <AlertDialog
      onOpenChange={open => {
        if (!open && closeHandler) closeHandler();
      }}
    >
      <AlertDialogTrigger className="w-full">{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('common.confirmTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('logout.description')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:space-x-4">
          <AlertDialogAction onClick={logout}>
            {t('logout.confirm')}
          </AlertDialogAction>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
