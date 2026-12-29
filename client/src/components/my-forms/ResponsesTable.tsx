import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';

import LoadingSvg from '@/assets/loading.svg';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import Error from '../../pages/Error';
import { Button } from '../ui/Button';
import { responsesToTable, type FormResponse } from './responsesToCsv';

const PAGE_SIZE = 20;

type Page = {
  responses: (FormResponse & { _id: string })[];
  total: number;
};

const formatDate = (value: unknown) => {
  if (value === null || value === undefined) return '';
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? String(value) : format(date, 'PP');
};

/** One row per response, one column per question; pages come from the server. */
export default function ResponsesTable({ formId }: { formId: string }) {
  const axiosPrivate = useAxiosPrivate();
  const [page, setPage] = useState(0);

  const { data, isPending, isError, isPlaceholderData } = useQuery<Page>({
    queryKey: ['forms', formId, 'responses', 'page', page],
    queryFn: () =>
      axiosPrivate('/forms/' + formId + '/responses', {
        params: { page, pageSize: PAGE_SIZE },
      }).then(res => res.data.data),
    placeholderData: keepPreviousData,
  });

  const table = useMemo(
    () => responsesToTable(data?.responses ?? [], formatDate),
    [data],
  );

  if (isPending)
    return (
      <img
        src={LoadingSvg}
        alt="Loading Spinner"
        className="mx-auto my-8 h-20"
      />
    );
  if (isError) return <Error fullScreen={false} />;

  const pageCount = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const first = data.total === 0 ? 0 : page * PAGE_SIZE + 1;
  const last = Math.min(data.total, page * PAGE_SIZE + data.responses.length);

  return (
    <div className="space-y-3">
      <div
        // Scrolls both ways inside the dialog; reachable with the keyboard.
        tabIndex={0}
        role="region"
        aria-label="Responses table"
        className="max-h-[55vh] overflow-auto rounded-md border border-border focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <table
          className={
            'w-max min-w-full border-collapse text-left text-sm ' +
            (isPlaceholderData ? 'opacity-60' : '')
          }
        >
          <thead className="sticky top-0 z-10 bg-muted text-foreground">
            <tr>
              <th
                scope="col"
                className="whitespace-nowrap px-3 py-2 font-medium"
              >
                Submitted
              </th>
              {table.columns.map(column => (
                <th
                  key={column.id}
                  scope="col"
                  className="max-w-[16rem] truncate px-3 py-2 font-medium"
                  title={column.header}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr
                key={data.responses[index]._id}
                className="border-t border-border"
              >
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                  {row.submittedAt
                    ? format(new Date(row.submittedAt), 'PP p')
                    : ''}
                </td>
                {table.columns.map(column => {
                  const value = row.cells.get(column.id) ?? '';
                  return (
                    <td
                      key={column.id}
                      className="max-w-[16rem] truncate px-3 py-2"
                      title={value}
                    >
                      {value || (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground" aria-live="polite">
          {first}-{last} of {data.total}, newest first
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={page === 0}
            onClick={() => setPage(prev => prev - 1)}
          >
            <span className="sr-only">Previous page</span>
            <ChevronLeftIcon className="h-4 w-4" />
          </Button>
          <span>
            Page {page + 1} of {pageCount}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={page + 1 >= pageCount}
            onClick={() => setPage(prev => prev + 1)}
          >
            <span className="sr-only">Next page</span>
            <ChevronRightIcon className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
