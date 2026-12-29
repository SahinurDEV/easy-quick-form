import { useMutation } from '@tanstack/react-query';
import InputField from '../shared/InputField';
import SubHeading from '../shared/SubHeading';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import { z } from 'zod';
import { userProfileSchema } from '@form-builder/validation/src/index';
import { SubmitHandler, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '../ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';
import { isAxiosError } from 'axios';
import { useCookies } from 'react-cookie';
import { cookieMaxAge } from '../../utils/constants';
import { getEncryptedData } from '../../utils';
import { useT } from '../../i18n';
import { Avatar, AvatarImage, AvatarFallback } from '../ui/Avatar';
import { UserCircleSvg } from '../../assets/icons/Svgs';
import AvatarEditorDialog from './AvatarEditorDialog';
import { ImageMinusIcon, ImagePlusIcon } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
} from '../ui/AlertDialog';
import { useState } from 'react';
import { useAutoAnimate } from '@formkit/auto-animate/react';

type ProfileDetailsFormType = z.infer<typeof userProfileSchema>;

export default function ProfileDetails() {
  const axiosPrivate = useAxiosPrivate();
  const { auth, setAuth } = useAuth();
  const setCookie = useCookies(['userDetails'])[1];

  const [parent] = useAutoAnimate();

  const [dialogOpen, setDialogOpen] = useState(false);

  const { t } = useT();
  // Messages of the shared schema are English: told apart by kind instead.
  const nameError = (error?: { type?: string | number; message?: string }) =>
    !error
      ? undefined
      : error.type === 'too_big'
        ? t('profile.nameTooLong', { max: 30 })
        : error.type === 'too_small' || error.type === 'invalid_type'
          ? t('profile.nameRequired')
          : error.message;

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    setError,
    reset,
  } = useForm<ProfileDetailsFormType>({
    resolver: zodResolver(userProfileSchema),
    // The email comes from the Google account and can't be changed here.
    values: {
      name: auth.name,
    },
  });

  const { mutate, isPending, variables } = useMutation({
    mutationFn: (data: ProfileDetailsFormType & { avatar?: File | null }) =>
      axiosPrivate.patch('/user/profile', data),
  });

  const onSubmit: SubmitHandler<ProfileDetailsFormType> = data => {
    mutate(data, {
      onSuccess: res => {
        setAuth(prev => ({
          ...prev,
          ...res.data.data.user,
        }));

        setCookie('userDetails', getEncryptedData(res.data.data.user), {
          path: '/',
          maxAge: cookieMaxAge,
        });

        toast.success(t('profile.updated'));
      },
      onError: err => {
        if (isAxiosError(err)) {
          const errors = err.response?.data?.errors;
          if (errors)
            for (const error in errors)
              setError(error as 'name' | 'email', {
                message: errors[error][0],
              });

          toast.error(err.response?.data?.message || t('profile.updateError'));
        }
      },
    });
  };

  return (
    <form className="space-y-6" onSubmit={handleSubmit(onSubmit)}>
      <SubHeading title={t('profile.title')} />
      <article className="flex flex-wrap items-center gap-x-8 gap-y-4">
        {auth.avatar ? (
          <Avatar className="h-20 w-20">
            <AvatarImage src={auth.avatar} />
            <AvatarFallback>
              {auth.name
                ?.match(/\b(\w)/g)
                ?.join('')
                .toUpperCase()}
            </AvatarFallback>
          </Avatar>
        ) : (
          <UserCircleSvg className="h-20 w-20 text-muted-foreground" />
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <AvatarEditorDialog>
            <Button
              type="button"
              className="cursor-pointer gap-2 whitespace-nowrap"
              disabled={isPending}
            >
              <ImagePlusIcon className="h-5 w-5" />
              <span>{t('profile.uploadNew')}</span>
            </Button>
          </AvatarEditorDialog>
          <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                className="gap-2 whitespace-nowrap"
              >
                <ImageMinusIcon className="h-5 w-5" />
                <span>{t('profile.deleteAvatar')}</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t('profile.deleteAvatarTitle')}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t('profile.deleteAvatarDescription')}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="sm:space-x-4">
                <Button
                  variant="destructive"
                  isLoading={isPending}
                  onClick={() => {
                    mutate(
                      {
                        avatar: null,
                      },
                      {
                        onSuccess: res => {
                          setAuth(prev => ({
                            ...prev,
                            ...res.data.data.user,
                          }));

                          setCookie(
                            'userDetails',
                            getEncryptedData(res.data.data.user),
                            {
                              path: '/',
                              maxAge: cookieMaxAge,
                            },
                          );

                          toast.success(t('profile.avatarDeleted'));
                        },
                        onError: () =>
                          toast.error(t('profile.avatarDeleteError')),
                        onSettled: () => setDialogOpen(false),
                      },
                    );
                  }}
                >
                  {t('profile.deleteAvatarConfirm')}
                </Button>
                <AlertDialogCancel disabled={isPending}>
                  {t('common.cancel')}
                </AlertDialogCancel>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </article>
      <article className="grid grid-cols-[repeat(auto-fit,_minmax(300px,_1fr))] gap-6">
        <InputField
          label={t('profile.name')}
          placeholder={t('profile.namePlaceholder')}
          showRequired
          disabled={isPending}
          errorMessage={nameError(errors.name)}
          {...register('name')}
        />
        <InputField
          label={t('profile.email')}
          type="email"
          name="email"
          value={auth.email ?? ''}
          title={t('profile.emailHint')}
          readOnly
          disabled
        />
      </article>
      <div className="flex justify-end gap-4" ref={parent}>
        {isDirty && (
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => reset()}
            className="border-destructive text-destructive hover:bg-destructive/5 hover:text-destructive"
          >
            {t('profile.discard')}
          </Button>
        )}
        <Button
          disabled={!isDirty || isPending}
          isLoading={isPending && variables?.name !== undefined}
        >
          {t('profile.save')}
        </Button>
      </div>
    </form>
  );
}
