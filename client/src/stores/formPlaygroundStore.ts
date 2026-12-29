import { createWithEqualityFn } from 'zustand/traditional';
import { immer } from 'zustand/middleware/immer';
import { produce } from 'immer';
import { v4 as uuid } from 'uuid';
import { arrayMove } from '@dnd-kit/sortable';
import type {
  FileUploadElementSettings,
  FormElementsType,
  VisibilityRule,
} from '@form-builder/validation/types';
import {
  FILE_UPLOAD_DEFAULT_SETTINGS,
  FILE_UPLOAD_ELEMENT_TYPE,
  getFileUploadSettings,
} from '../utils/fileUpload';
import { PAGE_BREAK_ELEMENT_TYPE } from '../utils/steps';
import { appTranslator } from '../i18n';

// The first label of a new option, in the language of the interface. It is
// the owner's own text from then on, like every label of a form.
const optionLabel = (number: number) =>
  appTranslator().t('builder.optionDefault', { number });

interface FormPlaygroundStoreType {
  formElements: FormElementsType[];
  setFormElements: (formElements: FormElementsType[]) => void;
  addFormElement: (label: string, type: string) => void;
  moveFormElement: (oldIndex: number, newIndex: number) => void;
  updateLabel: (id: string, label: string) => void;
  toggleRequired: (id: string) => void;
  addOption: (id: string) => void;
  updateOption: (id: string, optionId: string, label: string) => void;
  deleteOption: (id: string, optionId: string) => void;
  updateFileUpload: (
    id: string,
    settings: Partial<FileUploadElementSettings>,
  ) => void;
  /** Sets the "show when" rule of an element; without a rule, removes it. */
  setVisibility: (id: string, rule?: VisibilityRule) => void;
  removeFormElement: (id: string) => void;
  removeAllFormElements: () => void;
}

export const useFormPlaygroundStore = createWithEqualityFn(
  immer<FormPlaygroundStoreType>(set => ({
    formElements: [],
    setFormElements: formElements =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements = formElements;
        }),
      ),
    addFormElement: (label, type) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements.push({
            id: uuid(),
            // The label of a page break is the title of its step: optional.
            label: type === PAGE_BREAK_ELEMENT_TYPE ? '' : label,
            type,
            required: false,
            options: [
              'checklist',
              'multi-choice',
              'dropdown',
              'combobox',
            ].includes(type)
              ? [
                  { label: optionLabel(1), value: uuid() },
                  { label: optionLabel(2), value: uuid() },
                ]
              : undefined,
            fileUpload:
              type === FILE_UPLOAD_ELEMENT_TYPE
                ? { ...FILE_UPLOAD_DEFAULT_SETTINGS }
                : undefined,
          });
        }),
      ),
    moveFormElement: (oldIndex, newIndex) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements = arrayMove(
            draft.formElements,
            oldIndex,
            newIndex,
          );
        }),
      ),
    updateLabel: (id, label) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements.forEach(el => {
            if (el.id === id) {
              el.label = label;
              return;
            }
          });
        }),
      ),
    toggleRequired: id =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements.forEach(el => {
            if (el.id === id) {
              el.required = !el.required;
              return;
            }
          });
        }),
      ),
    addOption: id =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements.forEach(el => {
            if (el.id === id) {
              el.options?.push({
                label: optionLabel(el.options.length + 1),
                value: uuid(),
              });
              return;
            }
          });
        }),
      ),
    updateOption: (id, optionId, label) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          const formEl = draft.formElements.find(el => el.id === id);
          formEl?.options?.forEach(option => {
            if (option.value === optionId) {
              option.label = label;
              return;
            }
          });
        }),
      ),
    deleteOption: (id, optionId) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          const formEl = draft.formElements.find(el => el.id === id);
          if (formEl?.options)
            formEl.options = formEl.options.filter(
              option => option.value !== optionId,
            );
        }),
      ),
    updateFileUpload: (id, settings) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          const formEl = draft.formElements.find(el => el.id === id);
          if (formEl?.type === FILE_UPLOAD_ELEMENT_TYPE)
            formEl.fileUpload = {
              ...getFileUploadSettings(formEl),
              ...settings,
            };
        }),
      ),
    // Rules of other elements that read a removed or moved element are left
    // as they are: the builder flags them and the form ignores them.
    setVisibility: (id, rule) =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          const formEl = draft.formElements.find(el => el.id === id);
          if (!formEl) return;
          if (rule && rule.conditions.length > 0) formEl.visibility = rule;
          else delete formEl.visibility;
        }),
      ),
    removeFormElement: id =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements = draft.formElements.filter(el => el.id !== id);
        }),
      ),
    removeAllFormElements: () =>
      set(
        produce((draft: FormPlaygroundStoreType) => {
          draft.formElements = [];
        }),
      ),
  })),
  Object.is,
);
