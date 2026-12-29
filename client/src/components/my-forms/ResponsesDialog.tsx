import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/Dialog';
import { useQuery } from '@tanstack/react-query';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import Error from '../../pages/Error';
import LoadingSvg from '@/assets/loading.svg';
import Input from '../ui/Input';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { UploadedFileAnswer } from '@form-builder/validation/types';
import {
  formatFileSize,
  isUploadedFile,
  saveBlob,
} from '../../utils/fileUpload';
import { Button } from '../ui/Button';
import { ScrollArea } from '../ui/ScrollArea';
import { useState } from 'react';
import BubbleMenuEditor from '../shared/BubbleMenuEditor';
import { downloadCsv, responsesToCsv } from './responsesToCsv';
import ResponseSummary from './ResponseSummary';
import ResponsesTable from './ResponsesTable';
import { LIST_NUMBERS, useT, type AppKey } from '../../i18n';

type FormResponseType = {
  createdAt: string;
  form: string;
  response: {
    elementType: string;
    question: string;
    answer: any;
    _id: string;
  }[];
  updatedAt: string;
  _id: string;
};

const VIEWS = [
  { id: 'responses', label: 'responses.viewOne' },
  { id: 'summary', label: 'responses.viewSummary' },
  { id: 'table', label: 'responses.viewTable' },
] as const satisfies readonly { id: string; label: AppKey }[];
type View = (typeof VIEWS)[number]['id'];

interface ViewTabsProps {
  view: View;
  onChange: (view: View) => void;
}

function ViewTabs({ view, onChange }: ViewTabsProps) {
  const { t } = useT();
  // Arrow keys move between the tabs, as in any tab list.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = VIEWS.findIndex(({ id }) => id === view);
    const next = VIEWS[(index + step + VIEWS.length) % VIEWS.length].id;
    onChange(next);
    event.currentTarget
      .querySelector<HTMLButtonElement>(`#responses-tab-${next}`)
      ?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={t('responses.views')}
      className="inline-flex w-fit rounded-md bg-muted p-1"
      onKeyDown={onKeyDown}
    >
      {VIEWS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`responses-tab-${id}`}
          aria-selected={view === id}
          aria-controls="responses-tabpanel"
          tabIndex={view === id ? 0 : -1}
          className={
            'rounded px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ' +
            (view === id
              ? 'bg-background text-foreground shadow'
              : 'text-muted-foreground hover:text-foreground')
          }
          onClick={() => onChange(id)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
}

interface Props {
  children: React.ReactNode;
  formId: string;
  closeHandler: () => void;
}

export default function ResponsesDialog({
  children,
  formId,
  closeHandler,
}: Props) {
  const axiosPrivate = useAxiosPrivate();
  const { t, locale, date, relativeTime } = useT();

  const { data, isPending, isError } = useQuery<FormResponseType[]>({
    queryKey: ['forms', formId, 'responses'],
    queryFn: () =>
      axiosPrivate('/forms/' + formId + '/responses').then(
        res => res.data.data.responses,
      ),
  });

  const [responseNum, setResponseNum] = useState(1);
  const [view, setView] = useState<View>('responses');

  // Files have no public link: they are fetched with the owner's sign-in and
  // saved, never opened in the browser.
  const handleDownloadFile = async (
    responseId: string,
    file: UploadedFileAnswer,
  ) => {
    try {
      const res = await axiosPrivate.get(
        `/forms/${formId}/responses/${responseId}/files/${file.id}`,
        { responseType: 'blob' },
      );
      saveBlob(res.data, file.name);
    } catch {
      toast.error(t('responses.downloadError', { name: file.name }));
    }
  };

  const handleDownloadCsv = () => {
    downloadCsv(responsesToCsv(data ?? []), `form-${formId}-responses.csv`);
  };

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) closeHandler();
      }}
    >
      <DialogTrigger>{children}</DialogTrigger>
      <DialogContent className="max-h-[95vh] gap-0 overflow-y-auto sm:max-w-2xl">
        {isPending ? (
          <img
            src={LoadingSvg}
            alt={t('common.loading')}
            className="mx-auto my-8 h-20"
          />
        ) : isError ? (
          <div className="mx-6 mb-10">
            <Error fullScreen={false} />
          </div>
        ) : data.length === 0 ? (
          <DialogHeader className="space-y-3">
            <DialogTitle>
              {t('responses.count', { count: data.length })}
            </DialogTitle>
            <DialogDescription>{t('responses.none')}</DialogDescription>
          </DialogHeader>
        ) : (
          <>
            <DialogHeader className="space-y-4">
              <div className="flex items-center justify-between pr-6">
                <DialogTitle>
                  {t('responses.count', { count: data.length })}
                </DialogTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadCsv}
                >
                  <DownloadIcon className="mr-2 h-4 w-4" />
                  {t('responses.downloadCsv')}
                </Button>
              </div>
              <ViewTabs view={view} onChange={setView} />
              <div
                hidden={view !== 'responses'}
                className={
                  view === 'responses'
                    ? 'flex items-center justify-between'
                    : 'hidden'
                }
              >
                <div className="flex items-center gap-4">
                  <Button
                    variant="ghost"
                    className="h-8 w-8 rounded-full p-0"
                    onClick={() => {
                      setResponseNum(prev => prev - 1);
                    }}
                    disabled={responseNum === 1}
                  >
                    <span className="sr-only">{t('responses.previous')}</span>
                    <ChevronLeftIcon className="h-4 w-4" />
                  </Button>
                  <Input
                    type="number"
                    className="h-8 w-12 rounded-none border-x-0 border-t-0 px-0 text-right shadow-none"
                    min="1"
                    max={data.length}
                    value={responseNum}
                    onChange={e => {
                      const num = Number(e.target.value);
                      if (num < 1 || num > data.length) return;
                      setResponseNum(num);
                    }}
                    onFocus={e => e.target.select()}
                  />
                  {/* Next to a number field, which only shows 0-9: same digits. */}
                  <span>
                    {t('responses.ofTotal', { total: String(data.length) })}
                  </span>
                  <Button
                    variant="ghost"
                    className="h-8 w-8 rounded-full p-0"
                    onClick={() => {
                      setResponseNum(prev => prev + 1);
                    }}
                    disabled={responseNum === data.length}
                  >
                    <span className="sr-only">{t('responses.next')}</span>
                    <ChevronRightIcon className="h-4 w-4" />
                  </Button>
                </div>
                <span className="text-sm font-medium">
                  {relativeTime(data[responseNum - 1].createdAt)}
                </span>
              </div>
            </DialogHeader>
            {view === 'responses' ? null : (
              <div
                role="tabpanel"
                id="responses-tabpanel"
                aria-labelledby={`responses-tab-${view}`}
                className="mt-6 min-w-0"
              >
                {view === 'summary' ? (
                  <ResponseSummary formId={formId} />
                ) : (
                  <ResponsesTable formId={formId} />
                )}
              </div>
            )}
            <ScrollArea
              role={view === 'responses' ? 'tabpanel' : undefined}
              id={view === 'responses' ? 'responses-tabpanel' : undefined}
              aria-labelledby={
                view === 'responses' ? 'responses-tab-responses' : undefined
              }
              // Kept mounted so the response being read is still there.
              hidden={view !== 'responses'}
              className={view === 'responses' ? 'mt-6 h-96' : 'hidden'}
            >
              <ol
                className="mx-6 mb-2 list-decimal space-y-4"
                style={{ listStyleType: LIST_NUMBERS[locale] }}
              >
                {data[responseNum - 1].response.map(
                  ({ answer, _id, elementType, question }) =>
                    answer !== undefined &&
                    answer !== null &&
                    // A page break separates steps; it was never a question.
                    elementType !== 'page-break' && (
                      <li key={_id} className="space-y-1">
                        <BubbleMenuEditor readOnly content={question} />
                        <div className="rounded-md border px-2 py-1 text-[15px]">
                          {elementType === 'multi-line' ? (
                            <pre className="font-sans">{answer}</pre>
                          ) : elementType === 'checklist' ? (
                            answer.length === 0 ? (
                              '-'
                            ) : (
                              <ul className="list-disc px-5">
                                {answer.map((item: string, i: number) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            )
                          ) : elementType === 'date' ? (
                            date(answer, { dateStyle: 'long' })
                          ) : elementType === 'date-range' ? (
                            answer.to ? (
                              <p>
                                {date(answer.from)} - {date(answer.to)}
                              </p>
                            ) : (
                              date(answer.from)
                            )
                          ) : elementType === 'file-upload' ? (
                            !Array.isArray(answer) ||
                            answer.filter(isUploadedFile).length === 0 ? (
                              '-'
                            ) : (
                              <ul className="space-y-1 py-1">
                                {answer
                                  .filter(isUploadedFile)
                                  .map((file: UploadedFileAnswer) => (
                                    <li
                                      key={file.id}
                                      className="flex items-center gap-2"
                                    >
                                      <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                                      <span className="min-w-0 flex-grow truncate">
                                        {file.name}
                                      </span>
                                      <span className="shrink-0 text-xs text-muted-foreground">
                                        {formatFileSize(file.size, locale)}
                                      </span>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 shrink-0 gap-1.5 px-2"
                                        aria-label={t(
                                          'responses.downloadFile',
                                          {
                                            name: file.name,
                                          },
                                        )}
                                        onClick={() =>
                                          handleDownloadFile(
                                            data[responseNum - 1]._id,
                                            file,
                                          )
                                        }
                                      >
                                        <DownloadIcon className="h-4 w-4" />
                                        {t('responses.download')}
                                      </Button>
                                    </li>
                                  ))}
                              </ul>
                            )
                          ) : elementType === 'rich-text' ? (
                            <BubbleMenuEditor content={answer} readOnly />
                          ) : elementType === 'switch' ||
                            elementType === 'checkbox' ? (
                            answer ? (
                              t('common.yes')
                            ) : (
                              t('common.no')
                            )
                          ) : (
                            answer
                          )}
                        </div>
                      </li>
                    ),
                )}
              </ol>
            </ScrollArea>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
