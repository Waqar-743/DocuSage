import { useId, useMemo, useState } from 'react';
import { FULL_READ_LIMIT, SIZE_STEPS } from './data';
import { Ref } from './Footnotes';

const SIZE_NAMES = ['A memo', 'A letter', 'A short report', 'A long report', 'A contract', 'A thesis', 'A novel'];
const CHARS_PER_PASSAGE = 2_000; // ≈ 500 tokens
const CHARS_PER_PAGE = 3_000;
const MAX_CELLS = 120;
const TOP_K = 8;

const fmt = (n: number) => n.toLocaleString('en-US');

/** Deterministic "best match" positions so the picture is stable per size. */
function pickWinners(cells: number, seed: number): Set<number> {
  const winners = new Set<number>();
  let x = seed >>> 0 || 1;
  while (winners.size < Math.min(TOP_K, cells)) {
    // xorshift32: cheap, well spread, and stable for a given size.
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    winners.add(x % cells);
  }
  return winners;
}

export function SmartSearch() {
  const [index, setIndex] = useState(4);
  const sliderId = useId();
  const chars = SIZE_STEPS[index];
  const whole = chars <= FULL_READ_LIMIT;
  const passages = Math.max(1, Math.ceil(chars / CHARS_PER_PASSAGE));
  const pages = Math.max(1, Math.round(chars / CHARS_PER_PAGE));
  const cells = Math.min(passages, MAX_CELLS);
  const winners = useMemo(() => (whole ? new Set<number>() : pickWinners(cells, chars)), [whole, cells, chars]);
  const valueText = `${fmt(chars)} characters, about ${pages} ${pages === 1 ? 'page' : 'pages'}`;

  return (
    <div className={`lab ${whole ? 'is-whole' : 'is-search'}`}>
      <div className="lab-control">
        <label htmlFor={sliderId} className="lab-label">
          File size
          <span className="lab-size">
            {SIZE_NAMES[index]} · {valueText}
          </span>
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={SIZE_STEPS.length - 1}
          step={1}
          value={index}
          aria-valuetext={valueText}
          onChange={(e) => setIndex(Number(e.target.value))}
          style={{ ['--fill' as string]: `${(index / (SIZE_STEPS.length - 1)) * 100}%` }}
        />
        <div className="lab-scale" aria-hidden="true">
          <span>Memo</span>
          <span className="lab-limit">12k limit</span>
          <span>Novel</span>
        </div>
      </div>

      <div className="lab-result">
        <output className="lab-verdict" htmlFor={sliderId} aria-live="polite">
          <strong>{whole ? 'Reads the whole file' : `Searches for the ${TOP_K} best passages`}</strong>
          <span>
            {whole
              ? 'It fits comfortably, so the model gets every word.'
              : `About ${fmt(passages)} passages — only the ${TOP_K} that match your question best reach the model.`}
          </span>
        </output>

        <div className="lab-doc" aria-hidden="true">
          {Array.from({ length: cells }, (_, i) => (
            <span key={i} className={whole ? 'cell is-read' : winners.has(i) ? 'cell is-best' : 'cell'} />
          ))}
          {passages > MAX_CELLS && <em className="lab-more">+{fmt(passages - MAX_CELLS)} more passages</em>}
        </div>
      </div>

      <ol className="pipeline">
        <li className="is-always">
          <span className="pipe-n">1</span>
          <strong>Extract the text</strong>
          <span>On your computer, never uploaded.</span>
        </li>
        <li>
          <span className="pipe-n">2</span>
          <strong>Keyword match</strong>
          <span>SQLite FTS5 finds your exact words.</span>
        </li>
        <li>
          <span className="pipe-n">3</span>
          <strong>Meaning match</strong>
          <span>Stored vectors find the same idea in other words.</span>
        </li>
        <li>
          <span className="pipe-n">4</span>
          <strong>
            Merge the rankings
            <Ref id="rrf" />
          </strong>
          <span>Reciprocal Rank Fusion rewards passages both agree on.</span>
        </li>
        <li className="is-always">
          <span className="pipe-n">5</span>
          <strong>
            Answer with sources
            <Ref id="topk" />
          </strong>
          <span>{whole ? 'The whole text goes to the model.' : `The best ${TOP_K} passages go to the model.`}</span>
        </li>
      </ol>
      <p className="lab-foot">
        {whole
          ? 'Steps 2–4 are skipped — small files don’t need searching.'
          : 'Searching and ranking happen on your computer, in a local SQLite index.'}
      </p>
    </div>
  );
}
