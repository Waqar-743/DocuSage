import { ArrowUpRight, CornerLeftUp } from 'lucide-react';
import { SOURCES, sourceNumber } from './data';

/**
 * A numbered citation, like the ones DocuSage puts on its answers. Each source
 * is cited exactly once on the page so every back-link has a single target.
 */
export function Ref({ id }: { id: string }) {
  const n = sourceNumber(id);
  const source = SOURCES[n - 1];
  return (
    <sup className="ref">
      <a id={`ref-${id}`} href={`#src-${id}`} aria-label={`Source ${n}: ${source.file}`} data-tip={source.file}>
        {n}
      </a>
    </sup>
  );
}

export function SourcesList() {
  return (
    <ol className="sources-list">
      {SOURCES.map((source, i) => (
        <li key={source.id} id={`src-${source.id}`}>
          <span className="sources-n" aria-hidden="true">
            {i + 1}
          </span>
          <p>
            {source.claim}{' '}
            <a className="sources-file" href={source.href} target="_blank" rel="noopener noreferrer">
              {source.file}
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          </p>
          <a className="sources-back" href={`#ref-${source.id}`} aria-label={`Back to citation ${i + 1}`}>
            <CornerLeftUp size={14} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ol>
  );
}
