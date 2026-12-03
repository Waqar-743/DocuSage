import { useState } from 'react';
import { Cloud, KeyRound, Laptop, WifiOff } from 'lucide-react';

type Mode = 'offline' | 'cloud';

const STAYS = ['Your original files', 'Extracted text', 'Search index (SQLite)', 'Chat history', 'Offline models'];
const TRAVELS = ['Your question', 'The recent chat', 'Text needed to answer'];

export function PrivacyBoundary() {
  const [mode, setMode] = useState<Mode>('offline');
  const cloud = mode === 'cloud';

  return (
    <div className={`boundary ${cloud ? 'is-cloud' : 'is-offline'}`}>
      <div className="seg seg-night boundary-switch" role="group" aria-label="Choose how DocuSage answers">
        <button type="button" aria-pressed={!cloud} onClick={() => setMode('offline')}>
          <WifiOff size={15} aria-hidden="true" /> Offline model
        </button>
        <button type="button" aria-pressed={cloud} onClick={() => setMode('cloud')}>
          <Cloud size={15} aria-hidden="true" /> Cloud provider
        </button>
      </div>

      <div className="boundary-map">
        <div className="zone zone-home">
          <p className="zone-title">
            <Laptop size={16} aria-hidden="true" /> Your computer
          </p>
          <ul className="zone-items" aria-label="Always stays on your computer">
            {STAYS.map((item) => (
              <li key={item}>{item}</li>
            ))}
            <li className="is-key">
              <KeyRound size={13} aria-hidden="true" /> API keys, in the OS keyring
            </li>
          </ul>
          <ul className="zone-items zone-travel" aria-label={cloud ? 'Sent to the provider for each answer' : 'Kept on your computer too'}>
            {TRAVELS.map((item, i) => (
              <li key={item} style={{ ['--i' as string]: i }}>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="wire" aria-hidden="true">
          <span className="wire-line" />
          <span className="wire-packet" />
          <span className="wire-packet wire-packet-2" />
          <span className="wire-cut">✕</span>
        </div>

        <div className="zone zone-cloud">
          <p className="zone-title">
            <Cloud size={16} aria-hidden="true" /> The internet
          </p>
          <p className="zone-note">{cloud ? 'The AI provider you chose' : 'Not needed'}</p>
        </div>
      </div>

      <div className="boundary-verdict" aria-live="polite">
        <p className="verdict-label">What leaves your computer</p>
        <p className="verdict-main">
          {cloud
            ? 'Your question, the recent chat, and the text needed to answer it.'
            : 'Nothing. Not a byte — unplug the router if you like.'}
        </p>
        <p className="verdict-fine">
          {cloud
            ? 'That’s the full text of a small file, or the best-matching passages of a large one. With Gemini or ChatGPT, passages may also be sent to build the search index; choose “FTS5 Offline Only” in Settings → RAG & Context to keep that local.'
            : 'Reading, indexing, searching and answering all happen on your machine with a downloaded model.'}
        </p>
      </div>
    </div>
  );
}
