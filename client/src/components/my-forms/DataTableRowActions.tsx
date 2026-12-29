import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  MoreHorizontal,
  EditIcon,
  Trash2Icon,
  LinkIcon,
  FilesIcon,
  CopyIcon,
  BellIcon,
  ShieldCheckIcon,
  CodeIcon,
} from 'lucide-react';

import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../ui/AlertDialog';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ResponsesDialog from './ResponsesDialog';
import NotificationsDialog from './NotificationsDialog';
import SubmissionSettingsDialog from './SubmissionSettingsDialog';
import EmbedDialog from './EmbedDialog';
import { useT } from '../../i18n';

export default function DataTableRowActions({ formId }: { formId: string }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { t } = useT();

  const queryClient = useQueryClient();
  const axiosPrivate = useAxiosPrivate();
  const { mutate, isPending } = useMutation({
    mutationFn: () => axiosPrivate.delete('/forms/' + formId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['forms'],
      });
      toast.success(t('actions.deletedToast'));
    },
    onError: () => toast.error(t('actions.deleteError')),
  });

  const copyFormLink = async () => {
    const formUrl = window.location.origin + '/forms/' + formId;

    try {
      await navigator.clipboard.writeText(formUrl);
      toast.success(t('actions.linkCopied'));
    } catch {
      toast.error(t('actions.linkCopyError'));
    }
  };

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-8 w-8 p-0 data-[state=open]:bg-muted"
          onClick={e => e.stopPropagation()}
        >
          <span className="sr-only">{t('actions.openMenu')}</span>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-[190px]"
        onClick={e => e.stopPropagation()}
      >
        <DropdownMenuLabel>{t('actions.title')}</DropdownMenuLabel>
        <DropdownMenuItem
          className="flex items-center gap-2"
          onClick={() =>
            window.open(window.location.origin + '/forms/' + formId, '_blank')
          }
        >
          <LinkIcon className="h-4 w-4 text-muted-foreground" />
          <span>{t('actions.openLink')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="flex items-center gap-2"
          onClick={copyFormLink}
        >
          <CopyIcon className="h-4 w-4 text-muted-foreground" />
          <span>{t('actions.copyLink')}</span>
        </DropdownMenuItem>
        <EmbedDialog formId={formId} closeHandler={() => setOpen(false)}>
          <DropdownMenuItem
            className="flex items-center gap-2"
            onSelect={e => e.preventDefault()}
          >
            <CodeIcon className="h-4 w-4 text-muted-foreground" />
            <span>{t('actions.embed')}</span>
          </DropdownMenuItem>
        </EmbedDialog>
        <ResponsesDialog formId={formId} closeHandler={() => setOpen(false)}>
          <DropdownMenuItem
            className="flex items-center gap-2"
            onSelect={e => e.preventDefault()}
          >
            <FilesIcon className="h-4 w-4 text-muted-foreground" />
            <span>{t('actions.responses')}</span>
          </DropdownMenuItem>
        </ResponsesDialog>
        <NotificationsDialog
          formId={formId}
          closeHandler={() => setOpen(false)}
        >
          <DropdownMenuItem
            className="flex items-center gap-2"
            onSelect={e => e.preventDefault()}
          >
            <BellIcon className="h-4 w-4 text-muted-foreground" />
            <span>{t('actions.notifications')}</span>
          </DropdownMenuItem>
        </NotificationsDialog>
        <SubmissionSettingsDialog
          formId={formId}
          closeHandler={() => setOpen(false)}
        >
          <DropdownMenuItem
            className="flex items-center gap-2"
            onSelect={e => e.preventDefault()}
          >
            <ShieldCheckIcon className="h-4 w-4 text-muted-foreground" />
            <span>{t('actions.limits')}</span>
          </DropdownMenuItem>
        </SubmissionSettingsDialog>
        <DropdownMenuItem
          className="flex items-center gap-2"
          onClick={() => navigate(formId + '/edit')}
        >
          <EditIcon className="h-4 w-4 text-muted-foreground" />
          <span>{t('common.edit')}</span>
        </DropdownMenuItem>
        <AlertDialog
          onOpenChange={open => {
            if (!open) setOpen(false);
          }}
        >
          <AlertDialogTrigger asChild>
            <DropdownMenuItem
              className="flex items-center gap-2"
              onSelect={e => e.preventDefault()}
            >
              <Trash2Icon className="h-4 w-4 text-muted-foreground" />
              <span>{t('common.delete')}</span>
            </DropdownMenuItem>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('common.confirmTitle')}</AlertDialogTitle>
              <AlertDialogDescription>
                {t('common.confirmDeleteDescription')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="sm:space-x-4">
              <Button
                variant="destructive"
                isLoading={isPending}
                onClick={() => {
                  mutate();
                }}
              >
                {t('actions.confirmDelete')}
              </Button>
              <AlertDialogCancel disabled={isPending}>
                {t('common.cancel')}
              </AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
