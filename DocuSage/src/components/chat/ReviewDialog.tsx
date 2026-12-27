import React, { useEffect, useState } from 'react';
import { Cloud, Laptop, TriangleAlert } from 'lucide-react';
import { useChatStore } from '../../stores/useChatStore';
import type { ChatPlan } from '../../types';
import { Dialog, useTheme } from '../common/ui';

function target(destination: string): { host: string; onDevice: boolean } {
  try {
    const { hostname, host } = new URL(destination);
    return { host, onDevice: /^(localhost$|127\.|\[::1\])/.test(hostname) };
  } catch {
    return { host: destination, onDevice: false };
  }
}

const Section: React.FC<{ title: string; note?: string; open?: boolean; children: string }> = ({
  title,
  note,
  open,
  children,
}) => {
  const theme = useTheme();
  return (
    <details open={open} className={`rounded-lg border ${theme.border} ${theme.surfaceBg}`}>
      <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[13px] font-medium">
        {title}
        {note && <span className={`ml-2 text-xs font-normal ${theme.textMuted}`}>{note}</span>}
      </summary>
      <pre
        className={`max-h-56 overflow-auto border-t px-3.5 py-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words ${theme.border}`}
      >
        {children}
      </pre>
    </details>
  );
};

const Review: React.FC<{ plan: ChatPlan; count: number }> = ({ plan, count }) => {
  const theme = useTheme();
  const confirmPlan = useChatStore((s) => s.confirmPlan);
  const cancelPlan = useChatStore((s) => s.cancelPlan);
  const excludeHistory = useChatStore((s) => s.excludeHistory);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = Math.max(0, Math.ceil((plan.expiresAt - now) / 1000));
  const { host, onDevice } = target(plan.destination);
  const { telemetry } = plan;
  const wholeFiles = telemetry.mode === 'full' || Boolean(telemetry.scope?.some((d) => d.fullText));
  const files = [...new Set(telemetry.citations.map((c) => c.documentName))];
  const Icon = onDevice ? Laptop : Cloud;
  const button = `h-8 px-3 rounded-md border text-[13px] disabled:opacity-45 ${theme.border} ${theme.hoverBg}`;

  return (
    <Dialog
      label="Review before sending"
      onClose={() => void cancelPlan(plan.planId)}
      className="max-w-2xl max-h-[88vh] flex flex-col"
    >
      <div className={`px-5 py-4 border-b ${theme.border}`}>
        {/* Focus starts on the heading, so a stray Enter can never approve a send. */}
        <h2 tabIndex={-1} data-autofocus className="flex items-center gap-2 text-[15px] font-semibold outline-none">
          <Icon className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
          <span className="min-w-0 break-words">
            Send this to {host}
            {onDevice ? ' on this computer' : ''}?
          </span>
          {count > 1 && (
            <span className={`ml-auto shrink-0 text-xs font-normal ${theme.textMuted}`}>1 of {count}</span>
          )}
        </h2>
        <p className={`mt-1 text-[13px] leading-relaxed ${theme.textMuted}`}>
          Nothing has been sent yet. This is everything the request contains, for the model {plan.model}.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
        {wholeFiles && (
          <p className={`flex gap-2 border-l-2 px-3 py-2.5 text-[13px] leading-relaxed ${theme.marker}`}>
            <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>This includes the whole text of at least one file, not just matching passages.</span>
          </p>
        )}
        <Section title="Your question" open>
          {plan.prompt}
        </Section>
        <Section
          title={files.length > 0 ? 'Instructions and text from your files' : 'Instructions'}
          note={files.length > 0 ? files.join(', ') : undefined}
          open={files.length > 0}
        >
          {plan.systemPrompt}
        </Section>
        {plan.history.length > 0 && (
          <Section title="Earlier messages in this chat" note={`${plan.history.length} messages`}>
            {plan.history.map((m) => `${m.sender === 'user' ? 'You' : 'Answer'}:\n${m.text}`).join('\n\n')}
          </Section>
        )}
        <Section title="Full address">{plan.destination}</Section>
      </div>

      <div className={`flex flex-wrap items-center gap-2 px-5 py-3 border-t ${theme.border}`}>
        <span className={`mr-auto text-xs tabular-nums ${theme.textMuted}`}>
          {left > 0 ? `Cancels itself in ${left} s` : 'Timed out'}
        </span>
        <button type="button" className={button} onClick={() => void cancelPlan(plan.planId)}>
          Don’t send
        </button>
        {plan.history.length > 0 && (
          <button type="button" className={button} disabled={left === 0} onClick={() => void excludeHistory(plan.planId)}>
            Leave out earlier messages
          </button>
        )}
        <button
          type="button"
          disabled={left === 0}
          onClick={() => void confirmPlan(plan.planId)}
          className={`h-8 px-4 rounded-md text-[13px] font-medium disabled:opacity-45 ${theme.accent}`}
        >
          Send
        </button>
      </div>
    </Dialog>
  );
};

const Agreement: React.FC<{ plan: ChatPlan }> = ({ plan }) => {
  const theme = useTheme();
  const confirmPlan = useChatStore((s) => s.confirmPlan);
  const cancelPlan = useChatStore((s) => s.cancelPlan);
  const [saving, setSaving] = useState(false);
  return (
    <Dialog label="Allow this service" onClose={() => void cancelPlan(plan.planId)} className="max-w-md p-5">
      <h2 tabIndex={-1} data-autofocus className="text-[15px] font-semibold outline-none">
        Allow messages to this service?
      </h2>
      <p className="my-3 break-all text-[13px] font-medium">{plan.service.baseUrl}</p>
      <p className={`text-[13px] leading-relaxed ${theme.textMuted}`}>
        When you use this service, DocuSage sends your questions, earlier messages and text from attached files,
        sometimes the whole file. This applies to all chats.{' '}
        {plan.reviewRequired
          ? 'You’ll still review each message before sending.'
          : 'Future messages go straight through unless you turn on review in Settings.'}
      </p>
      <div className="flex justify-end gap-2 mt-4 text-[13px]">
        <button type="button" className={`h-8 px-3 rounded-md border ${theme.border}`} onClick={() => void cancelPlan(plan.planId)}>
          Cancel
        </button>
        <button type="button" disabled={saving} className={`h-8 px-4 rounded-md ${theme.accent}`}
          onClick={() => { setSaving(true); void confirmPlan(plan.planId); }}>
          {plan.reviewRequired ? 'Allow and review' : 'Allow and send'}
        </button>
      </div>
    </Dialog>
  );
};

export const ReviewDialog: React.FC = () => {
  const plans = useChatStore((s) => s.pendingPlans);
  const plan = plans[0];
  if (plan?.needsAgreement) return <Agreement key={plan.planId} plan={plan} />;
  return plan ? <Review key={plan.planId} plan={plan} count={plans.length} /> : null;
};
