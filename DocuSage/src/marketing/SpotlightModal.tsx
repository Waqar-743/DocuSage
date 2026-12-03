import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, FileText, Lock, Search, X } from 'lucide-react';
import { DESK_DOCS } from './data';

type Props = { open: boolean; onClose: () => void };

type Message = { id: number; role: 'user' | 'assistant'; text: string; source?: string };

const SUGGESTIONS = ['Are my files uploaded?', 'Does it work offline?', 'How much notice do I give?'];

/** A scripted stand-in for the model: everything runs in this page. */
function reply(prompt: string, docId: string): { text: string; source?: string } {
  const q = prompt.toLowerCase();
  const doc = DESK_DOCS.find((d) => d.id === docId) ?? DESK_DOCS[0];
  if (/upload|cloud|privacy|private|safe|send|share/.test(q)) {
    return {
      text: 'No. Your files are read and indexed on your computer. With an offline model nothing is sent anywhere. With a cloud AI, your question, the recent chat and the text needed to answer are shared — the Privacy section below has the details.',
      source: 'Privacy · how DocuSage answers',
    };
  }
  if (/offline|internet|wi-?fi|plane|network/.test(q)) {
    return {
      text: 'Yes. Download a free model once — the smallest is 229 MB — and DocuSage answers with no internet connection at all.',
      source: 'Settings → Offline models',
    };
  }
  if (/notice|move|lease|rent|landlord/.test(q)) {
    const lease = DESK_DOCS[0];
    return { text: lease.answer, source: lease.where };
  }
  if (/search|rank|keyword|meaning|rrf|fusion/.test(q)) {
    const code = DESK_DOCS[1];
    return { text: code.answer, source: code.where };
  }
  if (/trial|result|study|recall/.test(q)) {
    const notes = DESK_DOCS[2];
    return { text: notes.answer, source: notes.where };
  }
  return {
    text: `This demo only knows a little about ${doc.name}. Here’s what it found: ${doc.answer}`,
    source: doc.where,
  };
}

export function SpotlightModal({ open, onClose }: Props) {
  const [docId, setDocId] = useState(DESK_DOCS[0].id);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Hi — pick a file below and ask me anything about it. This demo runs entirely in your browser.',
    },
  ]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  // Focus the input on open, restore focus to the opener on close, lock page scroll.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    feedRef.current?.scrollTo?.({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  if (!open) return null;

  const ask = (text: string) => {
    const question = text.trim();
    if (!question) return;
    const answer = reply(question, docId);
    setMessages((prev) => [
      ...prev.slice(-4),
      { id: nextId.current++, role: 'user', text: question },
      { id: nextId.current++, role: 'assistant', text: answer.text, source: answer.source },
    ]);
    setInput('');
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    ask(input);
  };

  // Escape closes; Tab is trapped inside the dialog.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const activeDoc = DESK_DOCS.find((d) => d.id === docId) ?? DESK_DOCS[0];

  return (
    <div
      className="sl-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} className="sl" role="dialog" aria-modal="true" aria-label="DocuSage Spotlight" onKeyDown={onKeyDown}>
        <form className="sl-form" onSubmit={onSubmit}>
          <Search size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="sl-input">
            Ask a question about {activeDoc.name}
          </label>
          <input
            id="sl-input"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${activeDoc.name}…`}
            autoComplete="off"
          />
          <button type="submit" className="sl-send" aria-label="Send question" disabled={!input.trim()}>
            <ArrowUp size={16} aria-hidden="true" />
          </button>
          <button type="button" className="sl-close" onClick={onClose} aria-label="Close Spotlight demo">
            <X size={16} aria-hidden="true" />
          </button>
        </form>

        <div className="sl-feed" ref={feedRef} role="log" aria-label="Conversation" tabIndex={0}>
          {messages.map((m) => (
            <div key={m.id} className={`sl-msg sl-${m.role}`}>
              <p>{m.text}</p>
              {m.source && (
                <p className="sl-source">
                  <span aria-hidden="true">1</span> {m.source}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="sl-suggest" role="group" aria-label="Suggested questions">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>

        <footer className="sl-foot">
          <div className="sl-docs" role="group" aria-label="Attached file">
            {DESK_DOCS.map((d) => (
              <button key={d.id} type="button" aria-pressed={d.id === docId} onClick={() => setDocId(d.id)}>
                <FileText size={12} aria-hidden="true" /> {d.name}
              </button>
            ))}
          </div>
          <span className="sl-hint">
            <Lock size={11} aria-hidden="true" /> Nothing leaves this page · <kbd>Esc</kbd> to close
          </span>
        </footer>
      </div>
    </div>
  );
}
