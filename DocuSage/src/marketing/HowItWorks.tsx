import { useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import { FileCode2, FileSpreadsheet, FileText, NotebookPen, Search, Upload } from 'lucide-react';
import { FORMAT_GROUPS, HOW_STEPS } from './data';
import { tabKeyTarget } from './hooks';

type StepId = (typeof HOW_STEPS)[number]['id'];

function AddVisual() {
  const files = [
    { name: 'Q3_board_report.pdf', Icon: FileText },
    { name: 'budget_2026.csv', Icon: FileSpreadsheet },
    { name: 'meeting_notes.md', Icon: NotebookPen },
    { name: 'parser.py', Icon: FileCode2 },
  ];
  return (
    <div className="hv hv-add">
      <div className="dropzone">
        <Upload size={20} aria-hidden="true" />
        <p>Drop files here</p>
        <ul className="drop-files" aria-label="Example files">
          {files.map(({ name, Icon }, i) => (
            <li key={name} style={{ ['--i' as string]: i }}>
              <Icon size={14} aria-hidden="true" /> {name}
            </li>
          ))}
        </ul>
      </div>
      <div className="formats">
        {FORMAT_GROUPS.map((group) => (
          <div key={group.label} className="formats-group">
            <p className="formats-label">
              {group.label} <span>{group.items.length}</span>
            </p>
            <ul aria-label={`${group.label} formats`}>
              {group.items.map((ext) => (
                <li key={ext}>.{ext}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function AskVisual() {
  return (
    <div className="hv hv-ask">
      <div className="ask-backdrop" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <div className="ask-keys" aria-hidden="true">
        <kbd>Alt</kbd>
        <span>+</span>
        <kbd>Space</kbd>
      </div>
      <div className="ask-bar">
        <Search size={17} aria-hidden="true" />
        <p>
          <span className="sr-only">Example question: </span>
          What did we decide about the Lisbon office?
        </p>
        <span className="caret" aria-hidden="true" />
      </div>
      <p className="ask-note">Appears next to your cursor, over whatever you’re doing. Esc puts it away.</p>
    </div>
  );
}

function CheckVisual() {
  return (
    <div className="hv hv-check">
      <div className="check-answer">
        <p>
          The team agreed to open the Lisbon office in March
          <sup>1</sup>, with a hiring budget of €240k for the first year<sup>2</sup>.
        </p>
      </div>
      <div className="check-sources">
        <div className="check-source is-open">
          <p className="check-source-head">
            <span className="check-n">1</span> meeting_notes.md · line 88
            <span className="check-tag">keyword + meaning</span>
          </p>
          <p className="check-quote">
            Decision: <mark>Lisbon opens in March</mark>, pending the lease review.
          </p>
        </div>
        <div className="check-source">
          <p className="check-source-head">
            <span className="check-n">2</span> Q3_board_report.pdf · page 12
            <span className="check-tag">meaning</span>
          </p>
        </div>
      </div>
    </div>
  );
}

const VISUALS: Record<StepId, ComponentType> = { add: AddVisual, ask: AskVisual, check: CheckVisual };

export function HowItWorks() {
  const [active, setActive] = useState<StepId>('add');
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const step = HOW_STEPS.find((s) => s.id === active) ?? HOW_STEPS[0];
  const Visual = VISUALS[step.id];

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = tabKeyTarget(event.key, index, HOW_STEPS.length);
    if (next === null) return;
    event.preventDefault();
    setActive(HOW_STEPS[next].id);
    tabs.current[next]?.focus();
  };

  return (
    <div className="how">
      <div className="how-tabs" role="tablist" aria-label="How DocuSage works" aria-orientation="vertical">
        {HOW_STEPS.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`how-tab-${s.id}`}
            aria-selected={s.id === active}
            aria-controls="how-panel"
            tabIndex={s.id === active ? 0 : -1}
            onClick={() => setActive(s.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            <span className="how-n" aria-hidden="true">
              {s.n}
            </span>
            <span className="how-title">{s.title}</span>
          </button>
        ))}
      </div>

      <div className="how-panel" role="tabpanel" id="how-panel" aria-labelledby={`how-tab-${step.id}`} tabIndex={0}>
        <p className="how-body">{step.body}</p>
        <Visual key={step.id} />
      </div>
    </div>
  );
}
