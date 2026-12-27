import { useState } from 'react';
import '@fontsource-variable/familjen-grotesk';
import '@fontsource-variable/literata';
import logo from '../assets/logo-mark.svg';
import approveSlip from './assets/approve-slip.webp';
import appAnswer from './assets/app-answer.webp';
import appApprove from './assets/app-approve.webp';
import closingStack from './assets/closing-stack.webp';
import compareSheets from './assets/compare-sheets.webp';
import heroStack from './assets/hero-stack.webp';
import offlineDesk from './assets/offline-desk.webp';
import backup from './assets/icons/backup.svg';
import files from './assets/icons/files.svg';
import find from './assets/icons/find.svg';
import keyboard from './assets/icons/keyboard.svg';
import models from './assets/icons/models.svg';
import source from './assets/icons/source.svg';
import arrowDown from './assets/ui/arrow-down.svg?raw';
import check from './assets/ui/check.svg?raw';
import close from './assets/ui/close.svg?raw';
import menu from './assets/ui/menu.svg?raw';
import plus from './assets/ui/plus.svg?raw';
import { FAQ, FEATURES, LINKS, REQUEST_PARTS, STEPS } from './content';
import { SearchDemo } from './SearchDemo';
import './Site.css';

const ICONS = { backup, files, find, keyboard, models, source };

/** Our own SVG files, inlined so they take the colour of the text around them. */
const Icon = ({ svg }: { svg: string }) => (
  <span className="icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
);

const Download = () => (
  <a className="button" href={LINKS.download}>
    <Icon svg={arrowDown} />
    Download for Windows
  </a>
);

const NAV = [
  ['#try', 'Try it'],
  ['#approve', 'Privacy'],
  ['#features', 'Features'],
  ['#install', 'Install'],
  ['#questions', 'Questions'],
];

export default function Site() {
  const [open, setOpen] = useState(false);

  return (
    <div className="site">
      <a className="skip" href="#main">
        Skip to content
      </a>

      <header className="top ply-canary">
        <div className="wrap top-row">
          <a className="brand" href="#main">
            <img src={logo} alt="" width="36" height="36" />
            DocuSage
          </a>
          <button
            type="button"
            className="menu-button"
            aria-expanded={open}
            aria-controls="site-nav"
            onClick={() => setOpen(!open)}
          >
            <Icon svg={open ? close : menu} />
            {open ? 'Close' : 'Menu'}
          </button>
          <nav id="site-nav" className={open ? 'is-open' : ''} aria-label="Main">
            {NAV.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setOpen(false)}>
                {label}
              </a>
            ))}
            <a href={LINKS.source}>Source code</a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="hero ply-canary">
          <div className="wrap hero-row">
            <div className="hero-text">
              <h1>Ask your files. See the line the answer came from.</h1>
              <p className="lead">
                DocuSage is a free Windows app that reads your documents on your own computer, answers questions about
                them, and shows you the exact passage it used.
              </p>
              <Download />
              <p className="fine">
                Version {__APP_VERSION__} for Windows 10 and 11. <a href={LINKS.notes}>See what’s new</a>
              </p>
            </div>
            <img
              className="hero-art"
              src={heroStack}
              alt="A fan of coloured form sheets. One line on the front sheet is marked in blue ink."
              width="1600"
              height="1400"
              fetchPriority="high"
            />
          </div>
        </section>

        <section className="ply-white" id="try">
          <div className="wrap">
            <h2>Ask a question. Watch where it lands.</h2>
            <SearchDemo />
          </div>
        </section>

        <section className="ply-ink" aria-labelledby="app-heading">
          <div className="wrap">
            <h2 id="app-heading">In the app, the proof sits next to the answer</h2>
            <p className="lead">
              Each number in an answer opens the passage behind it, with its page or line. Read around it before you rely
              on it.
            </p>
            <img
              className="shot"
              src={appAnswer}
              alt="DocuSage answering a question about a supplier agreement, with three quoted passages in the Sources panel."
              width="1920"
              height="1200"
              loading="lazy"
            />
            <p className="fine">Shown with sample files.</p>
          </div>
        </section>

        <section className="ply-pink" id="approve">
          <div className="wrap split">
            <div>
              <h2>Choose where your questions go</h2>
              <p className="lead">
                Saving an online service gives DocuSage permission to send messages to that address.
                Chat shows the host. Messages go straight through unless you turn on review.
              </p>
              <h3>What a request can contain</h3>
              <ul className="ticks">
                {REQUEST_PARTS.map((part) => (
                  <li key={part}>
                    <Icon svg={check} />
                    {part}
                  </li>
                ))}
              </ul>
            </div>
            <img
              className="art"
              src={approveSlip}
              alt="A form with a half-torn stub, waiting beside an ink stamp."
              width="1400"
              height="1000"
              loading="lazy"
            />
          </div>
          <div className="wrap">
            <div className="shot-crop">
              <img
                src={appApprove}
                alt="The optional review window in DocuSage. It lists the question and the file text, with the buttons Don’t send and Send."
                width="1920"
                height="1200"
                loading="lazy"
              />
            </div>
            <p>Optional review shown with “Ask me before every online message” turned on in Settings.</p>
          </div>
        </section>

        <section className="ply-pale">
          <div className="wrap split split-flip">
            <div>
              <h2>Or pull the plug</h2>
              <p className="lead">
                Download a model once, from 229 MB, and work without a connection. Offline-only mode blocks online
                services, downloads, links and update checks with one switch.
              </p>
            </div>
            <img
              className="art"
              src={offlineDesk}
              alt="An unplugged cable lying beside a neat stack of paper."
              width="1400"
              height="1000"
              loading="lazy"
            />
          </div>
        </section>

        <section className="ply-white">
          <div className="wrap split">
            <div>
              <h2>Two versions, one question</h2>
              <p className="lead">
                Pick two files and a topic. DocuSage lines up the matching passages, so you can see what changed between
                last year’s contract and this one.
              </p>
            </div>
            <img
              className="art"
              src={compareSheets}
              alt="Two sheets side by side, with matching lines joined by a blue thread."
              width="1400"
              height="1000"
              loading="lazy"
            />
          </div>
        </section>

        <section className="ply-canary" id="features">
          <div className="wrap">
            <h2>What else is in the box</h2>
            <ul className="features">
              {FEATURES.map((f) => (
                <li key={f.title}>
                  <span className="chip">
                    <img src={ICONS[f.icon]} alt="" width="48" height="48" loading="lazy" />
                  </span>
                  <div>
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="ply-white" id="install">
          <div className="wrap">
            <h2>Three steps to your first answer</h2>
            <ol className="steps">
              {STEPS.map((s) => (
                <li key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="ply-pale" id="questions">
          <div className="wrap questions">
            <h2>Questions people ask first</h2>
            <div>
              {FAQ.map((f) => (
                <details key={f.q}>
                  <summary>
                    {f.q}
                    <Icon svg={plus} />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="ply-blue closing">
          <img className="closing-art" src={closingStack} alt="" width="1800" height="900" loading="lazy" />
          <div className="wrap">
            <h2>Your files already have the answer</h2>
            <Download />
            <p className="fine">Free. No account needed for offline use.</p>
          </div>
        </section>
      </main>

      <footer className="ply-ink">
        <div className="wrap foot">
          <span className="brand">
            <img src={logo} alt="" width="28" height="28" />
            DocuSage
          </span>
          <nav aria-label="Footer">
            <a href={LINKS.notes}>Release notes</a>
            <a href={LINKS.source}>Source code</a>
            <a href={LINKS.issues}>Report a problem</a>
          </nav>
          <span>
            Made by <a href={LINKS.author}>Waqar Ahmed</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
