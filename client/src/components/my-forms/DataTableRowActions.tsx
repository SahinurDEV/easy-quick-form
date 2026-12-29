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

export default function DataTableRowActions({ formId }: { formId: string }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const queryClient = useQueryClient();
  const axiosPrivate = useAxiosPrivate();
  const { mutate, isPending } = useMutation({
    mutationFn: () => axiosPrivate.delete('/forms/' + formId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['forms'],
      });
      toast.success('Form deleted successfully');
    },
    onError: () => toast.error('Error deleting form'),
  });

  const copyFormLink = async () => {
    const formUrl = window.location.origin + '/forms/' + formId;

    try {
      await navigator.clipboard.writeText(formUrl);
      toast.success('Form link copied to clipboard');
    } catch {
      toast.error('Error copying form link');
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
          <span className="sr-only">Open menu</span>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[190px]"
        onClick={e => e.stopPropagation()}
      >
        <DropdownMenuLabel>Actions</DropdownMenuLabel>
        <DropdownMenuItem
          className="flex items-center gap-2"
          onClick={() =>
            window.open(window.location.origin + '/forms/' + formId, '_blank')
          }
        >
          <LinkIcon className="h-4 w-4 text-muted-foreground" />
          <span>Open Form Link</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="flex items-center gap-2"
          onClick={copyFormLink}
        >
          <CopyIcon className="h-4 w-4 text-muted-foreground" />
          <span>Copy form link</span>
        </DropdownMenuItem>
        <EmbedDialog formId={formId} closeHandler={() => setOpen(false)}>
          <DropdownMenuItem
            className="flex items-center gap-2"
            onSelect={e => e.preventDefault()}
          >
            <CodeIcon className="h-4 w-4 text-muted-foreground" />
            <span>Embed</span>
          </DropdownMenuItem>
        </EmbedDialog>
        <ResponsesDialog formId={formId} closeHandler={() => setOpen(false)}>
          <DropdownMenuItem
            className="flex items-center gap-2"
            onSelect={e => e.preventDefault()}
          >
            <FilesIcon className="h-4 w-4 text-muted-foreground" />
            <span>Show Responses</span>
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
            <span>Notifications</span>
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
            <span>Limits &amp; protection</span>
          </DropdownMenuItem>
        </SubmissionSettingsDialog>
        <DropdownMenuItem
          className="flex items-center gap-2"
          onClick={() => navigate(formId + '/edit')}
        >
          <EditIcon className="h-4 w-4 text-muted-foreground" />
          <span>Edit</span>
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
              <span>Delete</span>
            </DropdownMenuItem>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
              <AlertDialogDescription>
                This action cannot be undone. This will permanently delete your
                data and remove your data from our servers.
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
                Yes, delete form
              </Button>
              <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
