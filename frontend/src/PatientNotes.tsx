import { ClinicalZone } from './patient-display';
import { useContext, type FormEvent, useEffect, useState } from 'react';
import {
  createPatientNote,
  deletePatientNote,
  listPatientNotes,
  type PatientNoteResponse,
} from './api/generated';

function currentLocalDateTime() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function PatientNotes({
  patientId,
  onChanged,
}: {
  patientId: string;
  onChanged: () => void;
}) {
  const [notes, setNotes] = useState<PatientNoteResponse[]>();
  const [requestPath, setRequestPath] = useState({ id: patientId });
  const [loadFailed, setLoadFailed] = useState(false);
  const [content, setContent] = useState('');
  const [timestamp, setTimestamp] = useState(currentLocalDateTime);
  const noteDateFormat = new Intl.DateTimeFormat(undefined, {
    timeZone: useContext(ClinicalZone),
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const [pending, setPending] = useState(false);
  const [addError, setAddError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadNotes() {
      try {
        const { data } = await listPatientNotes({
          path: requestPath,
          signal: controller.signal,
          throwOnError: true,
        });
        if (!controller.signal.aborted) setNotes(data.notes);
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      }
    }

    void loadNotes();
    return () => controller.abort();
  }, [requestPath]);

  function reloadNotes() {
    setLoadFailed(false);
    setRequestPath({ id: patientId });
  }

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!content.trim()) {
      setAddError('Enter some text for the note.');
      return;
    }

    const date = new Date(timestamp);
    if (!Number.isFinite(date.getTime())) {
      setAddError('Enter a valid date and time for the note.');
      return;
    }

    setPending(true);
    setAddError('');
    try {
      await createPatientNote({
        path: { id: patientId },
        body: { timestamp: date.toISOString(), content },
        throwOnError: true,
      });
      setContent('');
      setTimestamp(currentLocalDateTime());
      reloadNotes();
      onChanged();
    } catch {
      setAddError(
        'Could not confirm that the note was added. Check the notes list before trying again.',
      );
      reloadNotes();
      onChanged();
    } finally {
      setPending(false);
    }
  }

  async function removeNote(note: PatientNoteResponse) {
    if (
      pending ||
      !window.confirm('Delete this note? This cannot be undone.')
    ) {
      return;
    }

    setPending(true);
    setDeleteError('');
    try {
      const { response } = await deletePatientNote({
        path: { id: patientId, note_id: note.id },
      });
      if (response?.status !== 204 && response?.status !== 404) {
        throw new Error('Note deletion failed');
      }
      setNotes((current) => current?.filter(({ id }) => id !== note.id));
      reloadNotes();
      onChanged();
    } catch {
      setDeleteError(
        'Could not confirm deletion. Check the notes list before trying again.',
      );
      reloadNotes();
      onChanged();
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className="detail-card patient-notes"
      data-testid="patient-notes"
      aria-labelledby="patient-notes"
    >
      <h2 id="patient-notes">Notes</h2>
      {loadFailed && (
        <p role="alert" className="save-error">
          Could not load notes. Try again in a moment.
        </p>
      )}
      {loadFailed && (
        <button
          type="button"
          className="secondary-action"
          onClick={reloadNotes}
        >
          Refresh notes
        </button>
      )}
      {!notes && !loadFailed && <p role="status">Loading notes…</p>}
      {notes?.length === 0 && <p>No notes yet.</p>}
      {deleteError && (
        <p role="alert" className="save-error">
          {deleteError}
        </p>
      )}
      {!!notes?.length && (
        <ul className="patient-notes-list">
          {notes.map((note) => (
            <li key={note.id}>
              <div className="patient-note-heading">
                <time dateTime={note.timestamp}>
                  {noteDateFormat.format(new Date(note.timestamp))}
                </time>
                <button
                  type="button"
                  className="secondary-action"
                  disabled={pending}
                  onClick={() => void removeNote(note)}
                >
                  Delete note
                </button>
              </div>
              <p>{note.content}</p>
            </li>
          ))}
        </ul>
      )}

      <form
        className="patient-note-form"
        aria-labelledby="add-note"
        onSubmit={addNote}
      >
        <h3 id="add-note">Add a note</h3>
        <fieldset className="patient-form-grid" disabled={pending}>
          <label className="wide-field">
            Note text
            <textarea
              required
              rows={4}
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
          </label>
          <label>
            Date and time (local)
            <input
              type="datetime-local"
              required
              value={timestamp}
              onChange={(event) => setTimestamp(event.target.value)}
            />
          </label>
        </fieldset>
        {addError && (
          <p role="alert" className="save-error">
            {addError}
          </p>
        )}
        <div className="patient-form-actions">
          <button type="submit" className="primary-action" disabled={pending}>
            Add note
          </button>
        </div>
      </form>
    </section>
  );
}
