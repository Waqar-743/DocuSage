import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { useProviderStore } from '../../stores/useProviderStore';
import type { RagConfig } from '../../types';
import { Switch, useTheme } from '../common/ui';

const Slider: React.FC<{
  label: string;
  help: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}> = ({ label, help, value, display, min, max, step, onChange }) => {
  const theme = useTheme();
  return (
    <label className="block py-3">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium">{label}</span>
        <span className="text-[13px] tabular-nums">{display}</span>
      </span>
      <span className={`block text-xs mt-0.5 mb-2 ${theme.textMuted}`}>{help}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </label>
  );
};

/**
 * Document search settings. Search is keyword based and runs on this
 * computer; there is no embedding choice to make (see FRONTEND_CONTRACT.md).
 */
export const RagContextTab: React.FC = () => {
  const theme = useTheme();
  const ragConfig = useProviderStore((s) => s.ragConfig);
  const saveRagConfig = useProviderStore((s) => s.saveRagConfig);
  const resetRagConfig = useProviderStore((s) => s.resetRagConfig);

  const [draft, setDraft] = useState<RagConfig>(ragConfig);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(ragConfig);
  }, [ragConfig]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(ragConfig);
  const set = (patch: Partial<RagConfig>) => {
    setStatusMsg(null);
    setDraft({ ...draft, ...patch });
  };

  const handleSave = async () => {
    setStatusMsg(null);
    const ok = await saveRagConfig({ ...draft, embedding: { ...draft.embedding, backend: 'none' } });
    if (ok) setStatusMsg('Saved.');
  };

  const handleReset = async () => {
    setStatusMsg(null);
    const ok = await resetRagConfig();
    if (ok) setStatusMsg('Back to the recommended settings.');
  };

  const card = `rounded-lg border px-4 ${theme.border} ${theme.surfaceBg}`;

  return (
    <div className="max-w-2xl space-y-5">
      <div className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 ${theme.border} ${theme.surfaceBg}`}>
        <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${theme.accentText}`} />
        <div>
          <p className="text-[13px] font-medium">Keyword search ready</p>
          <p className={`text-xs mt-0.5 leading-relaxed ${theme.textMuted}`}>
            Your files are indexed and searched on this computer. Only the passages that match a question are given to the model.
          </p>
        </div>
      </div>

      <div className={`${card} ds-divide`}>
        <div>
          <Switch
            checked={!draft.forceRagAlways}
            onChange={(on) => set({ forceRagAlways: !on })}
            label="Read small files in full"
            description={`Files under ${draft.fullContextThreshold.toLocaleString()} characters are given to the model whole instead of searched.`}
          />
        </div>
        <Slider
          label="Small file limit"
          help="Files up to this size count as small."
          value={draft.fullContextThreshold}
          display={`${draft.fullContextThreshold.toLocaleString()} characters`}
          min={2000}
          max={48000}
          step={1000}
          onChange={(v) => set({ fullContextThreshold: v })}
        />
        <Slider
          label="Text per question"
          help="The most file text sent with one question. More gives fuller answers but is slower and, for online services, costs more."
          value={draft.tokenBudget}
          display={`${draft.tokenBudget.toLocaleString()} tokens`}
          min={1000}
          max={16000}
          step={500}
          onChange={(v) => set({ tokenBudget: v })}
        />
      </div>

      <details className="group">
        <summary className={`inline-flex items-center gap-1 cursor-pointer select-none text-[13px] font-medium ${theme.textMuted}`}>
          <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" />
          Advanced
        </summary>
        <div className={`mt-2 ${card} ds-divide`}>
          <Slider
            label="Passages per question"
            help="How many matching passages to look at for each question."
            value={draft.topK}
            display={String(draft.topK)}
            min={1}
            max={20}
            step={1}
            onChange={(v) => set({ topK: v })}
          />
          <Slider
            label="Passage length"
            help="Applies to files you add from now on."
            value={draft.chunkSize}
            display={`${draft.chunkSize} tokens`}
            min={150}
            max={1200}
            step={50}
            onChange={(v) => set({ chunkSize: v, chunkOverlap: Math.min(draft.chunkOverlap, v - 20) })}
          />
          <Slider
            label="Passage overlap"
            help="Text repeated between neighbouring passages so sentences are not cut in half."
            value={draft.chunkOverlap}
            display={`${draft.chunkOverlap} tokens`}
            min={0}
            max={Math.min(300, draft.chunkSize - 20)}
            step={10}
            onChange={(v) => set({ chunkOverlap: v })}
          />
        </div>
      </details>

      <div className="flex items-center justify-between gap-3">
        <p className={`text-[13px] ${theme.accentText}`} role="status">
          {statusMsg}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleReset()}
            className={`h-8 px-3 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}
            title="Return to the recommended settings"
          >
            Reset
          </button>
          <button
            type="button"
            disabled={!dirty}
            onClick={() => void handleSave()}
            className={`h-8 px-4 rounded-md text-[13px] font-medium disabled:opacity-45 ${theme.accent}`}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
