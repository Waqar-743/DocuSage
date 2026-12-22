import type { Evidence } from '../types';

export type Explained = { title: string; detail: string; kind: 'cancelled' | 'problem' };

/** Turns the typed errors from the backend into a sentence and a next step. */
export function explainError(raw: unknown): Explained {
  const text = String(raw).replace(/^(Error:\s*)+/, '');
  if (/Review cancelled/i.test(text)) {
    return { kind: 'cancelled', title: 'Not sent', detail: 'The review was cancelled or timed out. Nothing was sent.' };
  }
  if (/^(Generation stopped|Cancelled)/i.test(text)) {
    return { kind: 'cancelled', title: 'Stopped', detail: 'This was stopped before it finished.' };
  }
  if (/^NoEvidence/.test(text)) {
    return {
      kind: 'problem',
      title: 'Nothing in the attached files matches',
      detail: 'Search looks for the words in your question. Try words that are likely to appear in the file.',
    };
  }
  if (/^SourceUnavailable/.test(text)) {
    return {
      kind: 'problem',
      title: 'A file needs to be added again',
      detail: 'It changed, moved, or was added by an older version. Add it again from the Docs list, then retry.',
    };
  }
  if (/^BudgetExceeded/.test(text)) {
    return {
      kind: 'problem',
      title: 'Too much text for this model',
      detail: 'Shorten the question or attach fewer files. You can also change the limits in Settings, Document search.',
    };
  }
  if (/^IndexError/.test(text)) {
    return {
      kind: 'problem',
      title: 'The search index could not be read',
      detail: 'Try again. If it keeps happening, use “Check index” in Settings, Backup.',
    };
  }
  if (/strict offline/i.test(text)) {
    return {
      kind: 'problem',
      title: 'Blocked by offline-only mode',
      detail: 'Choose an offline model, or turn off offline-only mode in Settings, Online services.',
    };
  }
  return { kind: 'problem', title: 'That didn’t work', detail: text };
}

/** Where a passage sits in its file, when that is known. */
export function passageLocation(e: Pick<Evidence, 'page' | 'lineRange'>): string {
  if (e.page) return `Page ${e.page}`;
  if (e.lineRange) {
    const [a, b] = e.lineRange;
    return a === b ? `Line ${a}` : `Lines ${a}–${b}`;
  }
  return '';
}

export function pageList(pages: number[]): string {
  const shown = pages.slice(0, 8).join(', ');
  return `${pages.length === 1 ? 'page' : 'pages'} ${shown}${pages.length > 8 ? ` and ${pages.length - 8} more` : ''}`;
}
