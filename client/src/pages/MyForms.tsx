import { useMemo } from 'react';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ColumnDef } from '@tanstack/react-table';
import toast from 'react-hot-toast';

import { DataTable } from '../components/shared/data-table/DataTable';
import useTitle from '../hooks/useTitle';
import useAxiosPrivate from '../hooks/useAxiosPrivate';
import type { FormType, PaginatedResponseType } from '../types';
import { Button } from '../components/ui/Button';
import { Checkbox } from '../components/ui/Checkbox';
import { DataTableColumnHeader } from '../components/shared/data-table/DataTableColumnHeader';
import { Switch } from '../components/ui/Switch';
import DataTableRowActions from '../components/my-forms/DataTableRowActions';
import Error from './Error';
import DataTableShimmer from '../components/shared/data-table/DataTableShimmer';
import { useT } from '../i18n';

interface FormsResponseType extends PaginatedResponseType {
  forms: FormType[];
}

export default function MyForms() {
  const { t, number, date, relativeTime } = useT();
  useTitle(`${t('myForms.title')} | Easy Quick Form`);
  const [searchParams] = useSearchParams();
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();

  const params = {
    page: searchParams.get('page') || 0,
    pageSize: searchParams.get('pageSize') || 10,
    sort: searchParams.get('sort') || '-createdAt',
    search: searchParams.get('query'),
  };
  const { data, isPending, isError, isFetching, isPlaceholderData } =
    useQuery<FormsResponseType>({
      queryKey: ['forms', params],
      queryFn: () =>
        axiosPrivate({
          url: '/forms',
          params,
        }).then(res => res.data.data),
      placeholderData: keepPreviousData,
    });

  const {
    mutate: toggleActive,
    isPending: isTogglePending,
    variables: toggleVariables,
  } = useMutation({
    mutationFn: ({ formId, isActive }: { formId: string; isActive: boolean }) =>
      axiosPrivate.patch('/forms/' + formId, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['forms'],
      });
      toast.success(t('myForms.updatedToast'));
    },
    onError: () => toast.error(t('myForms.updateError')),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (forms: string[]) =>
      axiosPrivate.patch('/forms/bulk-delete', {
        forms,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['forms'],
      });
      toast.success(t('myForms.deletedManyToast'));
    },
    onError: () => toast.error(t('myForms.deleteManyError')),
  });

  const columns: ColumnDef<FormType>[] = useMemo(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            onCheckedChange={value => table.toggleAllPageRowsSelected(!!value)}
            aria-label={t('myForms.selectAll')}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={value => row.toggleSelected(!!value)}
            aria-label={t('myForms.selectRow')}
            onClick={e => e.stopPropagation()}
          />
        ),
        enableSorting: false,
        enableHiding: false,
      },
      {
        accessorKey: 'isActive',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('myForms.status')} />
        ),
        cell: ({ row }) => (
          <Switch
            checked={row.original.isActive}
            disabled={
              isTogglePending && toggleVariables?.formId === row.original._id
            }
            onCheckedChange={checked => {
              toggleActive({ formId: row.original._id, isActive: checked });
            }}
            onClick={e => e.stopPropagation()}
          />
        ),
      },
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('myForms.name')} />
        ),
      },
      {
        accessorKey: 'responseCount',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('myForms.responses')}
          />
        ),
        cell: ({ row }) => (
          <span>{number(row.original.responseCount ?? 0)}</span>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('myForms.created')} />
        ),
        cell: ({ row }) => <span>{date(row.original.createdAt)}</span>,
      },
      {
        accessorKey: 'updatedAt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('myForms.updated')} />
        ),
        cell: ({ row }) => <span>{relativeTime(row.original.updatedAt)}</span>,
      },
      {
        id: 'actions',
        cell: ({ row }) => <DataTableRowActions formId={row.original._id} />,
      },
    ],
    [
      toggleActive,
      isTogglePending,
      toggleVariables,
      t,
      number,
      date,
      relativeTime,
    ],
  );

  if (isPending) return <DataTableShimmer columns={4} />;
  if (isError) return <Error fullScreen={false} />;

  if (
    !isPlaceholderData &&
    !params.search &&
    data.total === 0 &&
    data.forms.length === 0
  )
    return (
      <div className="flex flex-col items-center gap-4 rounded-md border px-6 py-12 text-center">
        <h2 className="text-lg font-medium">{t('myForms.emptyTitle')}</h2>
        <p className="text-sm text-muted-foreground">
          {t('myForms.emptyText')}
        </p>
        <Button asChild>
          <Link to="/">{t('myForms.emptyAction')}</Link>
        </Button>
      </div>
    );

  return (
    <DataTable<FormType, string>
      columns={columns}
      data={data.forms}
      totalEntries={data.total}
      isFetching={isFetching}
      bulkDeleteHandler={forms => {
        bulkDeleteMutation.mutate(forms);
      }}
      bulkDeleteIsLoading={bulkDeleteMutation.isPending}
      clickHandler={formId => {
        window.open(window.location.origin + '/forms/' + formId, '_blank');
      }}
    />
  );
}
