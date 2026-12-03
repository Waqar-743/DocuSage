import { useState } from 'react';
import { Cloud, FileCode2, FileText, NotebookPen, WifiOff } from 'lucide-react';
import { DESK_DOCS, FULL_READ_LIMIT, type DeskDoc } from './data';
import { useStreamedText } from './hooks';

type Mode = 'offline' | 'cloud';

const KIND_ICON = { PDF: FileText, RS: FileCode2, MD: NotebookPen } as const;

function DeskFile({ doc, active, onPick }: { doc: DeskDoc; active: boolean; onPick: () => void }) {
  const Icon = KIND_ICON[doc.kind];
  return (
    <button type="button" className="desk-file" aria-pressed={active} onClick={onPick}>
      <Icon size={16} aria-hidden="true" />
      <span className="desk-file-name">{doc.name}</span>
      <span className="desk-file-meta">{doc.meta}</span>
    </button>
  );
}

/** The hero's working demo: pick a file, watch a cited answer arrive. */
export function HeroDesk() {
  const [docId, setDocId] = useState(DESK_DOCS[0].id);
  const [mode, setMode] = useState<Mode>('offline');
  const doc = DESK_DOCS.find((d) => d.id === docId) ?? DESK_DOCS[0];
  const { shown, done } = useStreamedText(doc.answer);
  const readsWhole = doc.chars <= FULL_READ_LIMIT;
  const page = doc.where.split(' · ')[1];

  return (
    <div className="desk">
      <div className="desk-bar">
        <span className="desk-lights" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="desk-title">DocuSage</span>
        <div className="seg desk-mode" role="group" aria-label="Where the AI runs">
          <button type="button" aria-pressed={mode === 'offline'} onClick={() => setMode('offline')}>
            <WifiOff size={14} aria-hidden="true" /> Offline
          </button>
          <button type="button" aria-pressed={mode === 'cloud'} onClick={() => setMode('cloud')}>
            <Cloud size={14} aria-hidden="true" /> Cloud AI
          </button>
        </div>
      </div>

      <div className="desk-body">
        <div className="desk-files" role="group" aria-label="Pick a file to ask about">
          <p className="desk-label" aria-hidden="true">
            Your files
          </p>
          {DESK_DOCS.map((d) => (
            <DeskFile key={d.id} doc={d} active={d.id === doc.id} onPick={() => setDocId(d.id)} />
          ))}
        </div>

        <article className={`sheet ${done ? 'is-lit' : ''}`} aria-label={`Excerpt from ${doc.name}, ${page}`}>
          <header className="sheet-head">
            <span>{doc.name}</span>
            <span>{page}</span>
          </header>
          <ol className={`sheet-lines ${doc.kind === 'RS' ? 'is-code' : ''}`}>
            {doc.lines.map((line) => (
              <li key={line.text} className={line.cited ? 'is-cited' : undefined}>
                {line.cited ? <mark>{line.text}</mark> : line.text}
              </li>
            ))}
          </ol>
        </article>

        <div className="desk-chat">
          <div className="bubble-q">
            <p className="who">You asked</p>
            <p>{doc.question}</p>
          </div>

          <div className="bubble-a">
            <p className="who">
              DocuSage
              <span className="route">{readsWhole ? 'Read in full' : 'Smart search'}</span>
            </p>
            <p className="answer-text">
              {shown}
              {done ? (
                <sup className="answer-cite" aria-hidden="true">
                  1
                </sup>
              ) : (
                <span className="caret" aria-hidden="true" />
              )}
            </p>
            <p className={`answer-source ${done ? 'is-shown' : ''}`}>
              <span className="answer-source-n" aria-hidden="true">
                1
              </span>
              {doc.where}
            </p>
          </div>

          <div className={`egress egress-${mode}`} aria-live="polite">
            <span className="egress-label">Leaves your computer</span>
            <strong>{mode === 'offline' ? 'Nothing — 0 bytes' : doc.cloudPayload}</strong>
            {mode === 'cloud' && (
              <a className="egress-more" href="#privacy">
                Full details
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
