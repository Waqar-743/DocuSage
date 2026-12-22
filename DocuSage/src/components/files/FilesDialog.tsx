import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useAttachFiles } from '../../hooks/useAttachFiles';
import { explainError, passageLocation } from '../../lib/explain';
import { useChatStore } from '../../stores/useChatStore';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import { LoadingDots } from '../common/LoadingDots';
import { ConfirmButton, Dialog, useTheme } from '../common/ui';
import { ComparisonTable } from './ComparisonTable';

const Problem: React.FC<{ error: string }> = ({ error }) => {
  const theme = useTheme();
  const { title, detail } = explainError(error);
  return (
    <div role="alert" className={`rounded-lg px-3.5 py-2.5 text-[13px] ${theme.dangerSoft}`}>
      <p className="font-medium">{title}</p>
      <p className="mt-0.5 leading-relaxed">{detail}</p>
    </div>
  );
};

const Find: React.FC = () => {
  const theme = useTheme();
  const documents = useDocumentStore((s) => s.documents);
  const results = useDocumentStore((s) => s.results);
  const searching = useDocumentStore((s) => s.searching);
  const searchError = useDocumentStore((s) => s.searchError);
  const searchPassages = useDocumentStore((s) => s.searchPassages);
  const cancelSearch = useDocumentStore((s) => s.cancelSearch);
  const sourceSets = useDocumentStore((s) => s.sourceSets);
  const saveSourceSet = useDocumentStore((s) => s.saveSourceSet);
  const deleteSourceSet = useDocumentStore((s) => s.deleteSourceSet);
  const chat = useChatStore((s) => s.getActiveChat());
  const attach = useChatStore((s) => s.attachDocToChat);
  const setReaderId = useUiStore((s) => s.setReaderId);
  const pushToast = useUiStore((s) => s.pushToast);

  const usable = documents.filter((d) => d.revisionId);
  const [picked, setPicked] = useState<string[]>(() => {
    const attached = usable.filter((d) => chat.attachedDocPaths.includes(d.path)).map((d) => d.id);
    return attached.length ? attached : usable.map((d) => d.id);
  });
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState('');
  const [selectionName, setSelectionName] = useState<string | null>(null);

  useEffect(() => {
    // Results belong to one visit; a reopened window starts clean.
    useDocumentStore.setState({ results: [], searchError: null });
    return cancelSearch;
  }, [cancelSearch]);

  const scope = picked.filter((id) => usable.some((d) => d.id === id));
  const allPicked = scope.length === usable.length;

  const run = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || !scope.length) return;
    setAsked(query.trim());
    void searchPassages(scope, query.trim());
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      saveSourceSet(selectionName ?? '', scope);
      setSelectionName(null);
    } catch (err) {
      pushToast('error', explainError(err).detail);
    }
  };
  const quiet = `text-xs hover:underline disabled:opacity-50 ${theme.textMuted}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
      <div
        className={`sm:w-60 shrink-0 max-h-44 sm:max-h-none overflow-y-auto border-b sm:border-b-0 sm:border-r px-3 py-3 ${theme.border} ${theme.sidebarBg}`}
      >
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className={`text-xs font-medium ${theme.textMuted}`}>Search in</span>
          <button type="button" className={quiet} onClick={() => setPicked(allPicked ? [] : usable.map((d) => d.id))}>
            {allPicked ? 'Clear' : 'Select all'}
          </button>
        </div>
        {usable.map((d) => (
          <label
            key={d.id}
            title={d.path}
            className={`flex items-center gap-2 px-1 py-1.5 rounded-md text-[13px] cursor-pointer ${theme.hoverBg}`}
          >
            <input
              type="checkbox"
              checked={picked.includes(d.id)}
              onChange={() => setPicked(picked.includes(d.id) ? picked.filter((x) => x !== d.id) : [...picked, d.id])}
            />
            <span className="truncate">{d.name}</span>
          </label>
        ))}
        <div className="mt-3 px-1">
          {sourceSets.length > 0 && (
            <p className={`text-xs font-medium mb-1 ${theme.textMuted}`}>Saved selections</p>
          )}
          {sourceSets.map((s) => (
            <div key={s.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPicked(s.documentIds)}
                className={`flex-1 min-w-0 truncate text-left px-1 py-1 rounded-md text-[13px] ${theme.hoverBg}`}
              >
                {s.name}
              </button>
              <ConfirmButton
                label={`Delete selection ${s.name}`}
                onConfirm={() => deleteSourceSet(s.id)}
                className={`p-1 rounded-md ${theme.textMuted} ${theme.hoverBg}`}
              >
                <X className="w-3.5 h-3.5" />
              </ConfirmButton>
            </div>
          ))}
          {selectionName === null ? (
            <button type="button" disabled={!scope.length} className={quiet} onClick={() => setSelectionName('')}>
              Save this selection
            </button>
          ) : (
            <form onSubmit={save} className="flex gap-1.5">
              <input
                autoFocus
                aria-label="Selection name"
                value={selectionName}
                onChange={(e) => setSelectionName(e.target.value)}
                placeholder="Name"
                className={`flex-1 min-w-0 h-7 rounded-md border px-2 text-[13px] ${theme.inputBg} ${theme.border}`}
              />
              <button
                type="submit"
                disabled={!selectionName.trim() || !scope.length}
                className={`h-7 px-2 rounded-md text-xs disabled:opacity-45 ${theme.accent}`}
              >
                Save
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <form onSubmit={run} className="flex gap-2 p-4 pb-3">
          <input
            autoFocus
            aria-label="Words to find"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Words to find, such as notice period"
            className={`flex-1 min-w-0 h-9 rounded-md border px-3 text-[14px] ${theme.inputBg} ${theme.border}`}
          />
          {searching ? (
            <button
              type="button"
              onClick={cancelSearch}
              className={`h-9 px-4 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!query.trim() || !scope.length}
              className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-md text-[13px] font-medium disabled:opacity-45 ${theme.accent}`}
            >
              <Search className="w-4 h-4" />
              Find
            </button>
          )}
        </form>
        <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-4" aria-live="polite">
          {!scope.length && <p className={`text-[13px] ${theme.textMuted}`}>Select at least one file to search.</p>}
          {searching && <LoadingDots className={theme.accentText} label="Searching" />}
          {searchError && <Problem error={searchError} />}
          {!searching && !searchError && asked && results.length === 0 && (
            <p className={`text-[13px] leading-relaxed ${theme.textMuted}`}>
              Nothing found for “{asked}”. Try other words, or select more files.
            </p>
          )}
          {results.map((hit) => {
            const doc = documents.find((d) => d.id === hit.documentId);
            const inChat = Boolean(doc && chat.attachedDocPaths.includes(doc.path));
            return (
              <article key={hit.id}>
                <div className="flex items-baseline gap-2 mb-1 text-[13px]">
                  <span className="font-medium truncate">{hit.documentName}</span>
                  <span className={`text-xs shrink-0 ${theme.textMuted}`}>{passageLocation(hit)}</span>
                </div>
                <blockquote
                  className={`ds-passage border-l-2 pl-3 pr-2 py-1.5 text-[14px] whitespace-pre-wrap ${theme.marker}`}
                >
                  {hit.text}
                </blockquote>
                <div className="mt-1 flex gap-4">
                  <button type="button" className={quiet} onClick={() => setReaderId(hit.id)}>
                    Read around it
                  </button>
                  {doc && !inChat && (
                    <button type="button" className={quiet} onClick={() => attach(chat.id, doc.path)}>
                      Use this file in the chat
                    </button>
                  )}
                  {inChat && <span className={`text-xs ${theme.accentText}`}>In this chat</span>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const Compare: React.FC = () => {
  const theme = useTheme();
  const documents = useDocumentStore((s) => s.documents);
  const compareDocuments = useDocumentStore((s) => s.compareDocuments);
  const cancelComparison = useDocumentStore((s) => s.cancelComparison);
  const comparison = useDocumentStore((s) => s.comparison);
  const comparing = useDocumentStore((s) => s.comparing);
  const comparisonError = useDocumentStore((s) => s.comparisonError);
  const saveComparison = useChatStore((s) => s.saveComparison);
  const setView = useUiStore((s) => s.setFilesView);

  const usable = documents.filter((d) => d.revisionId);
  const [left, setLeft] = useState(usable[0]?.id ?? '');
  const [right, setRight] = useState(usable[1]?.id ?? '');
  const [question, setQuestion] = useState('');
  useEffect(() => {
    useDocumentStore.setState({ comparison: null, comparisonError: null });
    return cancelComparison;
  }, [cancelComparison]);

  const ready = Boolean(question.trim() && left && right && left !== right);
  const field = `h-9 min-w-0 rounded-md border px-2.5 text-[13px] ${theme.inputBg} ${theme.border}`;
  const select = (label: string, value: string, onChange: (v: string) => void) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`w-full ${field}`}>
      {usable.map((d) => (
        <option key={d.id} value={d.id} className={theme.selectOption}>
          {d.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <form
        className="p-4 space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void compareDocuments(left, right, question.trim());
        }}
      >
        <div className="grid grid-cols-2 gap-2.5">
          {select('First file', left, setLeft)}
          {select('Second file', right, setRight)}
        </div>
        <div className="flex gap-2">
          <input
            autoFocus
            aria-label="What to compare"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What to compare, such as notice period"
            className={`flex-1 ${field}`}
          />
          {comparing ? (
            <button
              type="button"
              onClick={cancelComparison}
              className={`h-9 px-4 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!ready}
              className={`h-9 px-4 rounded-md text-[13px] font-medium disabled:opacity-45 ${theme.accent}`}
            >
              Compare
            </button>
          )}
        </div>
        {left === right && <p className={`text-xs ${theme.textMuted}`}>Choose two different files.</p>}
      </form>
      <div className="flex-1 overflow-y-auto px-4 pb-4" aria-live="polite">
        {comparing && <LoadingDots className={theme.accentText} label="Comparing" />}
        {comparisonError && <Problem error={comparisonError} />}
        {comparison && (
          <ComparisonTable data={comparison}>
            <button
              type="button"
              onClick={() => {
                saveComparison(comparison);
                setView(null);
              }}
              className={`h-8 px-3 rounded-md font-medium ${theme.accent}`}
            >
              Save to this chat
            </button>
          </ComparisonTable>
        )}
      </div>
    </div>
  );
};

/** Search inside files, or compare two of them, without asking a model. */
export const FilesDialog: React.FC = () => {
  const theme = useTheme();
  const view = useUiStore((s) => s.filesView);
  const setView = useUiStore((s) => s.setFilesView);
  const documents = useDocumentStore((s) => s.documents);
  const attachFiles = useAttachFiles();
  if (!view) return null;
  const usable = documents.filter((d) => d.revisionId).length;

  return (
    <Dialog
      label="Search files"
      onClose={() => setView(null)}
      className="max-w-4xl h-[86vh] max-h-[760px] flex flex-col"
    >
      <div className={`flex items-center justify-between gap-3 px-3 h-12 shrink-0 border-b ${theme.border}`}>
        <div role="tablist" aria-label="Files" className={`grid grid-cols-2 p-0.5 rounded-md ${theme.subtleBg}`}>
          {(['find', 'compare'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`h-7 px-3 rounded-[5px] text-[13px] font-medium ${
                view === id ? `${theme.surfaceElevated} shadow-sm` : theme.textMuted
              }`}
            >
              {id === 'find' ? 'Find in files' : 'Compare two files'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setView(null)}
          aria-label="Close file search"
          className={`p-1.5 rounded-md ${theme.textMuted} ${theme.hoverBg}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {usable < (view === 'find' ? 1 : 2) ? (
        <div className="m-auto max-w-sm px-6 text-center">
          <p className="text-[14px] font-medium">
            {view === 'find' ? 'Add a file to search it' : 'Add two files to compare them'}
          </p>
          {documents.length > usable && (
            <p className={`mt-1 text-[13px] leading-relaxed ${theme.textMuted}`}>
              Files from an older version of DocuSage need to be added once more.
            </p>
          )}
          <button
            type="button"
            onClick={() => void attachFiles()}
            className={`mt-4 h-8 px-4 rounded-md text-[13px] font-medium ${theme.accent}`}
          >
            Add files
          </button>
        </div>
      ) : view === 'find' ? (
        <Find />
      ) : (
        <Compare />
      )}
    </Dialog>
  );
};
