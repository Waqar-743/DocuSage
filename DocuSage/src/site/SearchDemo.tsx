import { useEffect, useRef, useState } from 'react';
import { SAMPLE, SAMPLE_QUESTIONS, type Clause } from './content';
import { findClause } from './search';

type Result = { asked: string; clause: Clause | null };
const ask = (asked: string): Result => ({ asked, clause: findClause(asked, SAMPLE.clauses) });

export function SearchDemo() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result>(() => ask(SAMPLE_QUESTIONS[0]));
  const sheet = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);

  // On short screens the sheet scrolls; bring the marked line into it without moving the page.
  useEffect(() => {
    if (sheet.current && line.current) {
      sheet.current.scrollTop = line.current.offsetTop - sheet.current.clientHeight / 2;
    }
  }, [result]);

  const submit = (question: string) => {
    if (!question.trim()) return;
    setText(question);
    setResult(ask(question.trim()));
  };

  return (
    <div className="demo">
      <div className="demo-ask">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(text);
          }}
        >
          <label htmlFor="demo-question">Ask about the rental agreement</label>
          <div className="demo-field">
            <input
              id="demo-question"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type a question"
              autoComplete="off"
            />
            <button type="submit">Find</button>
          </div>
        </form>
        <div className="demo-picks">
          {SAMPLE_QUESTIONS.map((q) => (
            <button key={q} type="button" aria-pressed={result.asked === q} onClick={() => submit(q)}>
              {q}
            </button>
          ))}
        </div>
        <p className="demo-result" role="status">
          {result.clause ? (
            <>
              Found in clause {result.clause.id}, on page {result.clause.page}.
            </>
          ) : (
            <>Nothing in this document matches “{result.asked}”. Try words that are likely to be in it.</>
          )}
        </p>
        <p className="demo-note">This demo runs in your browser and only finds the passage. The app also writes an answer.</p>
      </div>

      <div className="sheet" ref={sheet} tabIndex={0} role="region" aria-label="Sample document">
        <h3>{SAMPLE.title}</h3>
        {SAMPLE.clauses.map((c, i) => {
          const hit = result.clause?.id === c.id;
          return (
            <div key={c.id}>
              {c.page !== SAMPLE.clauses[i - 1]?.page && <div className="sheet-page">Page {c.page}</div>}
              <p ref={hit ? line : undefined}>
                <span className="sheet-num">{c.id}</span>
                <span>{hit ? <mark key={result.asked}>{c.text}</mark> : c.text}</span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
