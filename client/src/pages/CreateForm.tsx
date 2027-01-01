import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { DndContext, DragOverlay, useSensor, useSensors } from '@dnd-kit/core';
import { restrictToWindowEdges } from '@dnd-kit/modifiers';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

import { KeyboardSensor, PointerSensor } from '../lib/dndKitSensors';
import FormElements from '../components/create-form/FormElements';
import {
  FormElementButton,
  FormElementButtonProps,
} from '../components/create-form/DraggableButton';
import { useCallback, useEffect, useState } from 'react';
import FormPlayground from '../components/create-form/FormPlayground';
import Input from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { EyeIcon, HammerIcon, LockIcon } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../components/ui/AlertDialog';
import { useFormPlaygroundStore } from '../stores/formPlaygroundStore';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import useAxiosPrivate from '../hooks/useAxiosPrivate';
import toast from 'react-hot-toast';
import DemoInfoCard from '../components/create-form/DemoInfoCard';
import type { FormType } from '../types';
import { Switch } from '../components/ui/Switch';
import FormPreview from '../components/create-form/FormPreview';
import TemplatePicker from '../components/create-form/TemplatePicker';
import { useT } from '../i18n';
import { elementTypeOf } from '../utils/elementType';

interface Props {
  formType?: 'add' | 'edit';
  form?: FormType;
}

export default function CreateForm({ formType = 'add', form }: Props) {
  const { pathname } = useLocation();
  const { id } = useParams();
  const navigate = useNavigate();
  const isDemo = pathname === '/demo';
  const queryClient = useQueryClient();
  const { t } = useT();

  const [isPreview, setIsPreview] = useState(false);

  const [formName, setFormName] = useState(form?.name ?? '');
  const [activeButton, setActiveButton] =
    useState<FormElementButtonProps | null>(null);
  const [isDropped, setIsDropped] = useState(false);
  const resetIsDropped = useCallback(() => setIsDropped(false), []);

  const addFormElement = useFormPlaygroundStore(state => state.addFormElement);
  const removeAllFormElements = useFormPlaygroundStore(
    state => state.removeAllFormElements,
  );
  const formElements = useFormPlaygroundStore(state => state.formElements);

  useEffect(() => {
    return () => {
      if (formType === 'edit') removeAllFormElements();
    };
  }, [removeAllFormElements, formType]);

  const sensors = useSensors(
    // The distance keeps a click a click: it adds the element too.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // The first label of a new element is its name, in the language of the
  // interface: it is the owner's text from then on.
  const addElement = (element: FormElementButtonProps) => {
    addFormElement(element.label ?? element.text, elementTypeOf(element.text));
    setIsDropped(true);
  };

  const axiosPrivate = useAxiosPrivate();
  const { mutate, isPending } = useMutation({
    mutationFn: () =>
      axiosPrivate({
        url: formType === 'add' ? '/forms' : '/forms/' + id,
        method: formType === 'add' ? 'post' : 'patch',
        data: {
          name: formName,
          elements: formElements,
        },
      }),
    onSuccess: () => {
      if (formType === 'edit') navigate('/my-forms');
      queryClient.invalidateQueries({
        queryKey: ['forms'],
      });
      setFormName('');
      removeAllFormElements();
      toast.success(
        t(formType === 'add' ? 'builder.created' : 'builder.updated'),
      );
    },
    onError: () =>
      toast.error(
        t(formType === 'add' ? 'builder.createError' : 'builder.updateError'),
      ),
  });

  return (
    <DndContext
      sensors={sensors}
      onDragStart={e => {
        setActiveButton(e.active.data.current?.element);
        setIsDropped(false);
      }}
      onDragCancel={() => {
        setActiveButton(null);
        setIsDropped(false);
      }}
      onDragEnd={({ over, active }) => {
        setActiveButton(null);
        if (!over) return;
        addElement(active.data.current?.element as FormElementButtonProps);
      }}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:gap-10">
        <FormElements isUpdate={formType === 'edit'} onAdd={addElement} />
        <form
          className="flex min-w-0 flex-grow flex-col"
          onSubmit={e => {
            e.preventDefault();
            if (formElements.length === 0) {
              toast.error(t('builder.empty'));
              return;
            }
            mutate();
          }}
        >
          <section className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 whitespace-nowrap sm:flex-nowrap">
              <label className="font-medium">{t('builder.formName')}</label>
              <Input
                required
                placeholder={t('builder.formNamePlaceholder')}
                value={formName}
                onChange={e => setFormName(e.target.value)}
              />
              {formType === 'add' ? (
                <TemplatePicker
                  onApply={template => {
                    if (formName.trim() === '') setFormName(template.name);
                    setIsPreview(false);
                  }}
                />
              ) : null}
            </div>
            <div className="flex items-center gap-4 text-sm font-medium">
              <div
                className={`flex items-center gap-2 transition-colors ${
                  isPreview ? '' : 'text-primary'
                }`}
              >
                <HammerIcon className="h-5 w-5" />
                <span>{t('builder.builder')}</span>
              </div>
              <Switch
                className="data-[state=unchecked]:bg-primary"
                checked={isPreview}
                onCheckedChange={setIsPreview}
              />
              <div
                className={`flex items-center gap-2 transition-colors ${
                  isPreview ? 'text-primary' : ''
                }`}
              >
                <EyeIcon className="h-5 w-5" />
                <span>{t('builder.preview')}</span>
              </div>
            </div>
          </section>
          {isPreview ? (
            <FormPreview />
          ) : (
            <FormPlayground
              isDropped={isDropped}
              resetIsDropped={resetIsDropped}
              isUpdate={formType === 'edit'}
            />
          )}
          <section className="mt-5 flex items-center gap-5 self-end">
            {isDemo && <DemoInfoCard />}
            {form ? (
              <Button onClick={() => navigate('/my-forms')} variant="outline">
                {t('common.cancel')}
              </Button>
            ) : null}
            {formElements.length !== 0 ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="destructive">
                    {t('builder.clear')}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t('builder.clearTitle')}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('builder.clearDescription')}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter className="sm:space-x-4">
                    <AlertDialogAction onClick={removeAllFormElements}>
                      {t('builder.clearConfirm')}
                    </AlertDialogAction>
                    <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
            <Button
              disabled={isDemo}
              isLoading={isPending}
              className={isDemo ? 'gap-2.5' : ''}
            >
              {isDemo && <LockIcon className="h-[18px] w-[18px]" />}
              <span>{t(form ? 'builder.update' : 'builder.save')}</span>
            </Button>
          </section>
        </form>
      </div>
      <DragOverlay modifiers={[restrictToWindowEdges]}>
        {activeButton ? (
          <FormElementButton className="cursor-grabbing" {...activeButton} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
