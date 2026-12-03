import { useRef, useState, type KeyboardEvent } from 'react';
import { Maximize2, Moon, Sun } from 'lucide-react';
import { IMAGES, TOUR_TABS } from './data';
import { tabKeyTarget } from './hooks';

export function Tour() {
  const [tabId, setTabId] = useState(TOUR_TABS[0].id);
  const [shot, setShot] = useState<'light' | 'dark'>('dark');
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = TOUR_TABS.find((t) => t.id === tabId) ?? TOUR_TABS[0];
  const image = tab.hasThemeSwitch ? (shot === 'light' ? IMAGES.dashboardLight : IMAGES.dashboardDark) : tab.image!;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = tabKeyTarget(event.key, index, TOUR_TABS.length);
    if (next === null) return;
    event.preventDefault();
    setTabId(TOUR_TABS[next].id);
    tabs.current[next]?.focus();
  };

  return (
    <div className="tour">
      <div className="tour-tabs" role="tablist" aria-label="App screens">
        {TOUR_TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tour-tab-${t.id}`}
            aria-selected={t.id === tab.id}
            aria-controls="tour-panel"
            tabIndex={t.id === tab.id ? 0 : -1}
            onClick={() => setTabId(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="tour-panel" role="tabpanel" id="tour-panel" aria-labelledby={`tour-tab-${tab.id}`}>
        <div className="tour-caption">
          <p>{tab.caption}</p>
          {tab.hasThemeSwitch && (
            <div className="seg seg-sm" role="group" aria-label="Screenshot theme">
              <button type="button" aria-pressed={shot === 'light'} onClick={() => setShot('light')}>
                <Sun size={13} aria-hidden="true" /> Light
              </button>
              <button type="button" aria-pressed={shot === 'dark'} onClick={() => setShot('dark')}>
                <Moon size={13} aria-hidden="true" /> Dark
              </button>
            </div>
          )}
        </div>

        <figure className="frame">
          <div className="frame-bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>DocuSage — {tab.label}</span>
          </div>
          <a className="frame-shot" href={image} target="_blank" rel="noopener noreferrer">
            <img key={image} src={image} alt={tab.alt} width="1440" height="920" loading="lazy" decoding="async" />
            <span className="frame-zoom">
              <Maximize2 size={14} aria-hidden="true" />
              <span className="sr-only">Open the full-size {tab.label} screenshot</span>
            </span>
          </a>
        </figure>
      </div>
    </div>
  );
}
