import { useEffect, useId, useState } from 'react';
import { Columns2, Command, GitBranch, HardDrive, Keyboard, Palette, Plug, Search } from 'lucide-react';
import { APP_THEMES, OFFLINE_MODELS, PROVIDERS, SHORTCUTS } from './data';
import { Ref } from './Footnotes';

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const formatSize = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${mb} MB`);

function SpotlightCard({ onOpen }: { onOpen: () => void }) {
  return (
    <article className="card card-spot" data-reveal>
      <div className="card-head">
        <span className="card-icon">
          <Command size={18} aria-hidden="true" />
        </span>
        <h3>Alt+Space, from anywhere</h3>
      </div>
      <p>
        A small window opens right next to your cursor — over your browser, your editor, your spreadsheet. Ask, copy
        the answer, press Esc, and you’re back where you were.
      </p>
      <div className="spot-scene" aria-hidden="true">
        <div className="spot-app">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="spot-float">
          <Search size={13} />
          <span>Summarise section 3 in two lines</span>
        </div>
        <svg className="spot-cursor" viewBox="0 0 16 22">
          <path d="M1 1 L1 17 L5 13 L8 20 L11 19 L8 12 L14 12 Z" />
        </svg>
      </div>
      <button type="button" className="keycap-btn" onClick={onOpen}>
        <span className="keys" aria-hidden="true">
          <kbd>Alt</kbd>
          <kbd>Space</kbd>
        </span>
        Press to try it here
      </button>
    </article>
  );
}

function ModelsCard() {
  const max = Math.max(...OFFLINE_MODELS.map((m) => m.mb));
  return (
    <article className="card card-models" data-reveal>
      <div className="card-head">
        <span className="card-icon">
          <HardDrive size={18} aria-hidden="true" />
        </span>
        <h3>Works on a plane</h3>
      </div>
      <p>
        Download a free model once and DocuSage answers with the Wi-Fi off. Each model runs in its own process, so even
        a crash can’t take the app down
        <Ref id="worker" />.
      </p>
      <table className="models">
        <caption className="sr-only">A few of the offline models and their download sizes</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Model</th>
            <th scope="col">Download size</th>
          </tr>
        </thead>
        <tbody>
          {OFFLINE_MODELS.map((m) => (
            <tr key={m.name}>
              <th scope="row">
                {m.name} <span>{m.maker}</span>
              </th>
              <td>
                <span className="models-bar" style={{ ['--w' as string]: `${(m.mb / max) * 100}%` }} aria-hidden="true" />
                <span className="models-size">{formatSize(m.mb)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

function ProvidersCard() {
  return (
    <article className="card card-providers" data-reveal>
      <div className="card-head">
        <span className="card-icon">
          <Plug size={18} aria-hidden="true" />
        </span>
        <h3>Or bring any AI you like</h3>
      </div>
      <p>
        Paste a key for the latest cloud models, or connect AI already running on your PC. Keys are kept in your
        operating system’s keyring, never in a file
        <Ref id="keyring" />.
      </p>
      <ul className="chips" aria-label="Supported AI providers">
        {PROVIDERS.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </article>
  );
}

function CompareCard() {
  const columns = ['Claude Sonnet 5.5', 'GPT-6.2 Sol', 'Gemini 4 Neon', 'Qwen 3.5 4B'];
  return (
    <article className="card card-compare" data-reveal>
      <div className="card-head">
        <span className="card-icon">
          <Columns2 size={18} aria-hidden="true" />
        </span>
        <h3>Compare, then branch</h3>
      </div>
      <p>Ask up to four models the same question side by side. Branch any reply to explore another direction.</p>
      <div className="compare" aria-hidden="true">
        {columns.map((name, i) => (
          <div key={name} className="compare-col" style={{ ['--i' as string]: i }}>
            <b>{name}</b>
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        ))}
      </div>
      <p className="card-foot">
        <GitBranch size={14} aria-hidden="true" /> Branches keep the original thread intact.
      </p>
    </article>
  );
}

function ShortcutsCard() {
  const [pressed, setPressed] = useState<string | null>(null);

  useEffect(() => {
    let timer = 0;
    const onKey = (event: KeyboardEvent) => {
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      let hit: string | null = null;
      if (event.altKey && event.code === 'Space') hit = 'spotlight';
      else if (ctrl && event.shiftKey && key === 'v') hit = 'quote';
      else if (ctrl && key === 'k') hit = 'palette';
      else if (ctrl && key === 'n') hit = 'new';
      else if (ctrl && (key === '/' || event.code === 'Slash')) hit = 'help';
      else if (event.shiftKey && event.code === 'Minus' && !isTyping(event.target)) hit = 'fade';
      if (!hit) return;
      setPressed(hit);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setPressed(null), 900);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <article className="card card-keys" data-reveal>
      <div className="card-head">
        <span className="card-icon">
          <Keyboard size={18} aria-hidden="true" />
        </span>
        <h3>Hands stay on the keys</h3>
      </div>
      <p>Try them here — each row lights up as you press it.</p>
      <dl className="shortcuts">
        {SHORTCUTS.map((s) => (
          <div key={s.id} className={pressed === s.id ? 'is-pressed' : undefined}>
            <dt>
              {s.keys.map((k, i) => (
                <span key={k}>
                  {i > 0 && <span className="plus">+</span>}
                  <kbd>{k}</kbd>
                </span>
              ))}
            </dt>
            <dd>{s.action}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function ThemesCard() {
  const [themeId, setThemeId] = useState<string>(APP_THEMES[0].id);
  const [opacity, setOpacity] = useState(100);
  const sliderId = useId();
  const theme = APP_THEMES.find((t) => t.id === themeId) ?? APP_THEMES[0];
  const [bg, surface, accent] = theme.swatch;

  // The real shortcut works on the preview too: Shift + − / Shift + +.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.shiftKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (event.code === 'Minus') setOpacity((v) => Math.max(35, v - 5));
      else if (event.code === 'Equal') setOpacity((v) => Math.min(100, v + 5));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <article className="card card-themes" data-reveal>
      <div className="themes-copy">
        <div className="card-head">
          <span className="card-icon">
            <Palette size={18} aria-hidden="true" />
          </span>
          <h3>Make it yours — or see right through it</h3>
        </div>
        <p>
          Eight themes
          <Ref id="themes" />, and a see-through window you can fade down to 35%
          <Ref id="opacity" /> to read what’s underneath while you type.
        </p>

        <div className="swatches" role="group" aria-label="Preview a theme">
          {APP_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === theme.id}
              aria-label={t.label}
              title={t.label}
              onClick={() => setThemeId(t.id)}
              style={{
                ['--s1' as string]: t.swatch[0],
                ['--s2' as string]: t.swatch[1],
                ['--s3' as string]: t.swatch[2],
              }}
            />
          ))}
        </div>
        <p className="themes-name" aria-live="polite">
          {theme.label}
        </p>

        <label className="themes-slider" htmlFor={sliderId}>
          <span>
            Window opacity <b>{opacity}%</b>
          </span>
          <input
            id={sliderId}
            type="range"
            min={35}
            max={100}
            step={5}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            style={{ ['--fill' as string]: `${((opacity - 35) / 65) * 100}%` }}
          />
        </label>
        <p className="card-foot">
          Or press <kbd>Shift</kbd> + <kbd>−</kbd> / <kbd>+</kbd>, just like in the app.
        </p>
      </div>

      <div className="themes-stage" aria-hidden="true">
        <div className="themes-under">
          <b>Quarterly planning — draft</b>
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <div
          className={`themes-window ${theme.dark ? 'is-dark' : ''}`}
          style={{
            ['--tw-bg' as string]: bg,
            ['--tw-surface' as string]: surface,
            ['--tw-accent' as string]: accent,
            opacity: opacity / 100,
          }}
        >
          <div className="tw-side">
            <i className="tw-new" />
            <i />
            <i />
            <i />
          </div>
          <div className="tw-main">
            <i className="tw-user" />
            <i className="tw-bot" />
            <i className="tw-bot tw-short" />
            <i className="tw-input" />
          </div>
        </div>
      </div>
    </article>
  );
}

export function Features({ onOpenSpotlight }: { onOpenSpotlight: () => void }) {
  return (
    <div className="cards">
      <SpotlightCard onOpen={onOpenSpotlight} />
      <ModelsCard />
      <ProvidersCard />
      <CompareCard />
      <ShortcutsCard />
      <ThemesCard />
    </div>
  );
}
