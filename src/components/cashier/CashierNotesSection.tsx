'use client';

import Button from '@/components/ui/button/Button';
import {
  createCashierNote,
  listCashierNotes,
  updateCashierNote,
} from '@/lib/cashier-notes';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

type CashierNotesSectionProps = {
  accessToken: string;
};

const truncate = (value: string, max = 60) => {
  if (value.length <= max) return value;
  return `${value.slice(0, max).trimEnd()}…`;
};

type ToolbarButtonProps = {
  label: string;
  isActive?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
};

function ToolbarButton({
  label,
  isActive = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-sm transition ${
        isActive
          ? 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400'
          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5'
      } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
    >
      {children}
    </button>
  );
}

function EditorToolbar({ editor }: { editor: Editor }) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 px-3 py-2 dark:border-gray-800">
      <ToolbarButton
        label="Bold"
        isActive={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <span className="font-bold">B</span>
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        isActive={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <span className="italic">I</span>
      </ToolbarButton>
      <ToolbarButton
        label="Strikethrough"
        isActive={editor.isActive('strike')}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <span className="line-through">S</span>
      </ToolbarButton>

      <span className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />

      <ToolbarButton
        label="Heading"
        isActive={editor.isActive('heading', { level: 3 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
      >
        <span className="font-semibold">H</span>
      </ToolbarButton>
      <ToolbarButton
        label="Bullet list"
        isActive={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        •≡
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        isActive={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        1.
      </ToolbarButton>

      <span className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />

      <ToolbarButton
        label="Undo"
        disabled={!editor.can().undo()}
        onClick={() => editor.chain().focus().undo().run()}
      >
        ↶
      </ToolbarButton>
      <ToolbarButton
        label="Redo"
        disabled={!editor.can().redo()}
        onClick={() => editor.chain().focus().redo().run()}
      >
        ↷
      </ToolbarButton>
    </div>
  );
}

export default function CashierNotesSection({
  accessToken,
}: CashierNotesSectionProps) {
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // Latest note content fetched before the editor instance exists.
  const pendingContentRef = useRef<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder: 'Write your note here…',
      }),
    ],
    content: '',
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class:
          'cashier-note-editor min-h-[420px] w-full px-4 py-3 text-sm text-gray-800 focus:outline-none dark:text-white/90',
      },
    },
  });

  const loadLatestNote = useCallback(async () => {
    try {
      const rows = await listCashierNotes(accessToken);
      const latest = [...rows].sort((a, b) => {
        const aTime = Date.parse(String(a.updatedAt || a.createdAt || ''));
        const bTime = Date.parse(String(b.updatedAt || b.createdAt || ''));
        const safeA = Number.isFinite(aTime) ? aTime : 0;
        const safeB = Number.isFinite(bTime) ? bTime : 0;
        return safeB - safeA;
      })[0];

      if (latest) {
        setActiveNoteId(latest.id);
        setTitle(String(latest.title ?? ''));
        pendingContentRef.current = String(latest.content ?? '');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not load cashier notes.',
      );
    } finally {
      setIsLoaded(true);
    }
  }, [accessToken]);

  useEffect(() => {
    // Run asynchronously to avoid synchronous setState in effect body.
    Promise.resolve().then(() => {
      void loadLatestNote();
    });
  }, [loadLatestNote]);

  useEffect(() => {
    if (!editor || pendingContentRef.current === null) return;
    editor.commands.setContent(pendingContentRef.current);
    pendingContentRef.current = null;
  }, [editor, isLoaded]);

  const handleSave = async () => {
    if (!editor) return;

    const plainText = editor.getText().trim();
    const trimmedTitle = title.trim();

    if (!trimmedTitle && !plainText) {
      toast.error('Write something before saving.');
      return;
    }

    const finalTitle =
      trimmedTitle || truncate(plainText.split('\n')[0] || 'Untitled note');
    const content = plainText ? editor.getHTML() : '';

    setIsSaving(true);
    try {
      if (activeNoteId) {
        await updateCashierNote(accessToken, activeNoteId, {
          title: finalTitle,
          content,
        });
      } else {
        const created = await createCashierNote(accessToken, {
          title: finalTitle,
          content,
        });
        setActiveNoteId(created.id);
      }
      setTitle(finalTitle);
      toast.success('Note saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div>
        <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
          Notes
        </h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Cashier Temporary Notes
        </p>
      </div>

      <div className="mt-6 flex flex-col rounded-xl border border-gray-200 dark:border-gray-800">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Note title"
          className="w-full rounded-t-xl border-b border-gray-200 bg-transparent px-4 py-3 text-base font-semibold text-gray-900 placeholder:font-normal placeholder:text-gray-400 focus:outline-none dark:border-gray-800 dark:text-white"
        />

        {editor ? <EditorToolbar editor={editor} /> : null}

        <div className="flex-1">
          <EditorContent editor={editor} />
        </div>

        <div className="flex justify-end border-t border-gray-200 px-4 py-3 dark:border-gray-800">
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSave()}
            disabled={isSaving || !editor || !isLoaded}
          >
            {isSaving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </section>
  );
}
