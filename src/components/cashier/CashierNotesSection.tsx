'use client';

import ClientTablePagination from '@/components/common/ClientTablePagination';
import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import TextArea from '@/components/form/input/TextArea';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  createCashierNote,
  deleteCashierNote,
  listCashierNotes,
  updateCashierNote,
  type CashierNote,
} from '@/lib/cashier-notes';
import { formatDateTimeForDisplay } from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type CashierNotesSectionProps = {
  accessToken: string;
};

type NoteFormState = {
  title: string;
  content: string;
};

const emptyForm = (): NoteFormState => ({
  title: '',
  content: '',
});

const truncate = (value: string, max = 120) => {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max).trimEnd()}…`;
};

export default function CashierNotesSection({
  accessToken,
}: CashierNotesSectionProps) {
  const [notes, setNotes] = useState<CashierNote[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<CashierNote | null>(null);
  const [noteForm, setNoteForm] = useState<NoteFormState>(emptyForm);
  const [isSaving, setIsSaving] = useState(false);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const rows = await listCashierNotes(accessToken);
      setNotes(rows);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not load cashier notes.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    // Run refresh asynchronously to avoid synchronous setState in effect body.
    Promise.resolve().then(() => {
      void refresh();
    });
  }, [refresh]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return notes;

    return notes.filter((note) => {
      const title = String(note.title ?? '').toLowerCase();
      const content = String(note.content ?? '').toLowerCase();
      const createdAt = String(note.createdAt ?? '').toLowerCase();
      const updatedAt = String(note.updatedAt ?? '').toLowerCase();
      return (
        title.includes(q) ||
        content.includes(q) ||
        createdAt.includes(q) ||
        updatedAt.includes(q)
      );
    });
  }, [notes, searchQuery]);

  const sortedNotes = useMemo(() => {
    return [...filteredNotes].sort((a, b) => {
      const aTime = Date.parse(String(a.updatedAt || a.createdAt || ''));
      const bTime = Date.parse(String(b.updatedAt || b.createdAt || ''));
      const safeA = Number.isFinite(aTime) ? aTime : 0;
      const safeB = Number.isFinite(bTime) ? bTime : 0;
      return safeB - safeA;
    });
  }, [filteredNotes]);

  const pagedNotes = useClientPagedSlice(sortedNotes, page, pageSize);

  const openCreateModal = () => {
    setEditingNote(null);
    setNoteForm(emptyForm());
    setIsModalOpen(true);
  };

  const openEditModal = (note: CashierNote) => {
    setEditingNote(note);
    setNoteForm({
      title: String(note.title ?? ''),
      content: String(note.content ?? ''),
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingNote(null);
    setNoteForm(emptyForm());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = noteForm.title.trim();
    const content = noteForm.content.trim();

    if (!title) {
      toast.error('Enter a title.');
      return;
    }
    if (!content) {
      toast.error('Enter note content.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingNote) {
        await updateCashierNote(accessToken, editingNote.id, {
          title,
          content,
        });
        toast.success('Note updated.');
      } else {
        await createCashierNote(accessToken, { title, content });
        toast.success('Note created.');
      }
      closeModal();
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (note: CashierNote) => {
    if (!window.confirm('Delete this note?')) return;
    try {
      await deleteCashierNote(accessToken, note.id);
      toast.success('Note deleted.');
      await refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not delete note.',
      );
    }
  };

  return (
    <>
      <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Notes
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Shift handovers and reminders for the cashier team.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void refresh()}
              disabled={isLoading}
            >
              {isLoading ? 'Refreshing…' : 'Refresh'}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openCreateModal}
              disabled={isLoading}
            >
              New note
            </Button>
          </div>
        </div>

        <div className="mt-6">
          <div className="mb-4">
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by title or content..."
              className="h-11! md:max-w-sm"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-400">
                  <th className="py-2 pr-4 font-medium">Title</th>
                  <th className="py-2 pr-4 font-medium">Content</th>
                  <th className="py-2 pr-4 font-medium">Updated</th>
                  <th className="py-2 pr-4 font-medium">Created</th>
                  <th className="py-2 pr-0 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedNotes.length === 0 && !isLoading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-6 text-center text-gray-500 dark:text-gray-400"
                    >
                      {searchQuery
                        ? 'No matching notes found.'
                        : 'No cashier notes yet.'}
                    </td>
                  </tr>
                ) : null}
                {pagedNotes.slice.map((note) => (
                  <tr
                    key={note.id}
                    className="border-b border-gray-100 dark:border-gray-800"
                  >
                    <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-white">
                      {note.title?.trim() || '—'}
                    </td>
                    <td className="max-w-md py-2.5 pr-4 text-gray-700 dark:text-gray-300">
                      {note.content?.trim()
                        ? truncate(String(note.content))
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-gray-800 dark:text-gray-200">
                      {formatDateTimeForDisplay(note.updatedAt)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-gray-800 dark:text-gray-200">
                      {formatDateTimeForDisplay(note.createdAt)}
                    </td>
                    <td className="py-2.5 pr-0 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(note)}
                          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(note)}
                          className="rounded-md border border-error-300 px-2.5 py-1 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/50 dark:text-error-400 dark:hover:bg-error-500/10"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {sortedNotes.length > 0 ? (
          <ClientTablePagination
            page={pagedNotes.safePage}
            totalPages={pagedNotes.totalPages}
            totalItems={pagedNotes.total}
            pageSize={pageSize}
            rangeFrom={pagedNotes.rangeFrom}
            rangeTo={pagedNotes.rangeTo}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            disabled={isLoading}
          />
        ) : null}
      </section>

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        className="max-w-lg p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {editingNote ? 'Edit note' : 'New note'}
            </h3>
            {!editingNote ? (
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                Add a handover note or reminder for other cashiers.
              </p>
            ) : null}
          </div>

          <form className="space-y-4" onSubmit={(e) => void handleSave(e)}>
            <div>
              <Label htmlFor="cashier-note-title">Title</Label>
              <Input
                id="cashier-note-title"
                type="text"
                value={noteForm.title}
                onChange={(ev) =>
                  setNoteForm((prev) => ({ ...prev, title: ev.target.value }))
                }
                placeholder="e.g. Shift handover"
              />
            </div>

            <div>
              <Label>Content</Label>
              <TextArea
                rows={5}
                value={noteForm.content}
                onChange={(value) =>
                  setNoteForm((prev) => ({ ...prev, content: value }))
                }
                placeholder="e.g. Pending delivery for table 4 — customer called back."
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving
                  ? 'Saving…'
                  : editingNote
                    ? 'Save changes'
                    : 'Save note'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </>
  );
}
