import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '@tiptap/react';
import type { ControllerRenderProps, FieldValues } from 'react-hook-form';

import BubbleMenuEditor, { Menu } from './BubbleMenuEditor';
import RichTextEditor from './RichTextEditor';

// Tiptap stores the editor instance on the ProseMirror element.
const getEditor = (container: HTMLElement) => {
  const dom = container.querySelector('.ProseMirror') as
    (HTMLElement & { editor?: Editor }) | null;
  if (!dom?.editor) throw new Error('The editor did not mount');
  return { dom, editor: dom.editor };
};

const fieldMock = (value?: string) =>
  ({
    value,
    onChange: vi.fn(),
  }) as unknown as ControllerRenderProps<FieldValues, string> & {
    onChange: ReturnType<typeof vi.fn>;
  };

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  // Tiptap warns about duplicate extensions, React logs render errors.
  const tiptapWarnings = warn.mock.calls.filter((args: unknown[]) =>
    args.some(arg => String(arg).toLowerCase().includes('tiptap')),
  );
  expect(tiptapWarnings).toEqual([]);
  expect(error).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe('BubbleMenuEditor', () => {
  it('mounts with its content and both menus', () => {
    const { container } = render(
      <BubbleMenuEditor content="<p>Your <strong>name</strong></p>" />,
    );
    const { dom, editor } = getEditor(container);

    expect(dom).toHaveAttribute('contenteditable', 'true');
    expect(dom.querySelector('strong')).toHaveTextContent('name');
    expect(editor.getText()).toBe('Your name');
  });

  it('reports edits as HTML and keeps the menu state in sync', () => {
    const updateHandler = vi.fn();
    const { container } = render(
      <BubbleMenuEditor content="Question" updateHandler={updateHandler} />,
    );
    const { editor } = getEditor(container);

    act(() => {
      editor.chain().selectAll().toggleBold().toggleUnderline().run();
    });

    expect(updateHandler).toHaveBeenLastCalledWith(
      '<p class="my-0"><strong><u>Question</u></strong></p>',
    );
    expect(editor.isActive('bold')).toBe(true);
    expect(editor.isActive('underline')).toBe(true);

    act(() => {
      editor.chain().selectAll().clearNodes().unsetAllMarks().run();
    });
    expect(updateHandler).toHaveBeenLastCalledWith(
      '<p class="my-0">Question</p>',
    );
    expect(editor.can().undo()).toBe(true);
  });

  it('renders readable text in dark mode', () => {
    const { container } = render(<BubbleMenuEditor content="Label" />);
    expect(getEditor(container).dom).toHaveClass('prose', 'dark:prose-invert');
  });

  it('styles the menu with theme tokens instead of fixed white', () => {
    const { container } = render(<BubbleMenuEditor content="Label" />);
    const { editor } = getEditor(container);
    act(() => {
      editor.chain().selectAll().toggleBold().run();
    });

    // The bubble menu itself is only attached while it is shown.
    const menu = render(<Menu editor={editor} />);
    const buttons = [...menu.container.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons)
      expect(button.className).not.toMatch(/\b(bg|text)-white\b/);

    const active = buttons.filter(b => b.getAttribute('data-state') === 'on');
    expect(active.length).toBeGreaterThan(0);
    for (const button of active)
      expect(button).toHaveClass(
        'data-[state=on]:bg-primary',
        'data-[state=on]:text-primary-foreground',
      );
  });

  it('shows the placeholder when empty', () => {
    const { container } = render(
      <BubbleMenuEditor placeholder="Question or Text" />,
    );
    const { dom } = getEditor(container);

    expect(dom.querySelector('p.is-editor-empty')).toHaveAttribute(
      'data-placeholder',
      'Question or Text',
    );
  });

  it('is not editable when read only and keeps only supported markup', () => {
    const { container } = render(
      <BubbleMenuEditor
        readOnly
        content='<p><u>Under</u> <a href="https://example.com">link</a></p><ul><li>item</li></ul>'
      />,
    );
    const { dom, editor } = getEditor(container);

    expect(dom).toHaveAttribute('contenteditable', 'false');
    expect(editor.isEditable).toBe(false);
    expect(dom.querySelector('u')).toHaveTextContent('Under');
    expect(dom.querySelector('a')).toBeNull();
    expect(dom.querySelector('ul')).toBeNull();
    expect(editor.getText()).toContain('link');
  });

  it('unmounts cleanly', async () => {
    const { container, unmount } = render(<BubbleMenuEditor content="Bye" />);
    const { editor } = getEditor(container);

    unmount();
    // Tiptap destroys the editor shortly after React removes the component.
    await vi.waitFor(() => expect(editor.isDestroyed).toBe(true));
  });
});

describe('RichTextEditor', () => {
  it('mounts with the toolbar and the field value', () => {
    const { container } = render(
      <RichTextEditor field={fieldMock('<h2>Title</h2><p>Body</p>')} />,
    );
    const { dom } = getEditor(container);

    expect(dom.querySelector('h2')).toHaveTextContent('Title');
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(container.querySelectorAll('button').length).toBeGreaterThan(10);
  });

  it('sends formatted HTML to the form field', () => {
    const field = fieldMock();
    const { container } = render(<RichTextEditor field={field} />);
    const { editor } = getEditor(container);

    act(() => {
      editor.commands.setContent('<p>Hello</p>');
    });
    expect(field.onChange).toHaveBeenLastCalledWith('<p>Hello</p>');

    act(() => {
      editor.chain().selectAll().toggleUnderline().toggleBulletList().run();
    });
    const html = field.onChange.mock.lastCall?.[0] as string;
    expect(html).toContain('<ul');
    expect(html).toContain('<u>Hello</u>');
    // No extra empty paragraph is appended after the list.
    expect(html.endsWith('</ul>')).toBe(true);
    expect(editor.isActive('bulletList')).toBe(true);

    act(() => {
      editor.chain().toggleBulletList().toggleHeading({ level: 2 }).run();
    });
    expect(editor.isActive('heading', { level: 2 })).toBe(true);
  });

  it('keeps the block type select controlled outside paragraphs and headings', () => {
    const { container } = render(
      <RichTextEditor field={fieldMock('<p>Text</p>')} />,
    );
    const { editor } = getEditor(container);
    const select = screen.getByRole('combobox');
    expect(select).toHaveTextContent('Paragraph');

    // A code block is neither a paragraph nor a heading.
    act(() => {
      editor.chain().selectAll().toggleCodeBlock().run();
    });
    expect(editor.isActive('codeBlock')).toBe(true);
    expect(select).toHaveTextContent('Text style');

    act(() => {
      editor.chain().toggleCodeBlock().toggleHeading({ level: 3 }).run();
    });
    expect(select).toHaveTextContent('Heading 3');

    // Radix warns when a controlled select gets an undefined value.
    const messages = [...warn.mock.calls, ...error.mock.calls].map(
      (args: unknown[]) => args.join(' '),
    );
    expect(messages.filter(m => m.includes('controlled'))).toEqual([]);
  });

  it('renders readable text in dark mode', () => {
    const { container } = render(<RichTextEditor field={fieldMock('Hi')} />);
    expect(getEditor(container).dom).toHaveClass('prose', 'dark:prose-invert');
  });

  it('sends an empty string when the content is cleared', () => {
    const field = fieldMock('<p>Something</p>');
    const { container } = render(<RichTextEditor field={field} />);
    const { editor } = getEditor(container);

    act(() => {
      editor.commands.clearContent();
    });
    expect(field.onChange).toHaveBeenLastCalledWith('');
  });

  it('does not turn typed URLs into links', () => {
    const field = fieldMock();
    const { container } = render(<RichTextEditor field={field} />);
    const { editor } = getEditor(container);

    act(() => {
      editor.commands.setContent(
        '<p>See <a href="https://example.com">https://example.com</a></p>',
      );
    });
    expect(field.onChange).toHaveBeenLastCalledWith(
      '<p>See https://example.com</p>',
    );
  });
});
