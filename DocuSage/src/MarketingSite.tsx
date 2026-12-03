import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, Download, Github, Menu, Moon, Sparkles, Sun, X } from 'lucide-react';
import '@fontsource-variable/newsreader/wght.css';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import { FAQ_ITEMS, IMAGES, INSTALL_STEPS, LINKS, VERSION } from './marketing/data';
import { Features } from './marketing/Features';
import { Ref, SourcesList } from './marketing/Footnotes';
import { HeroDesk } from './marketing/HeroDesk';
import { HowItWorks } from './marketing/HowItWorks';
import { PrivacyBoundary } from './marketing/PrivacyBoundary';
import { SmartSearch } from './marketing/SmartSearch';
import { SpotlightModal } from './marketing/SpotlightModal';
import { Tour } from './marketing/Tour';
import { useScrollReveal, useSiteTheme } from './marketing/hooks';
import './MarketingSite.css';

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#privacy', label: 'Privacy' },
  { href: '#tour', label: 'Tour' },
  { href: '#faq', label: 'FAQ' },
];

const external = { target: '_blank', rel: 'noopener noreferrer' } as const;

function Brand() {
  return (
    <a className="brand" href="#top" aria-label="DocuSage — back to top">
      <img src={IMAGES.logo} alt="" width="30" height="30" />
      <span>DocuSage</span>
    </a>
  );
}

function SectionHead({
  n,
  label,
  id,
  lead,
  children,
}: {
  n: number;
  label: string;
  id: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header className="sec-head" data-reveal>
      <p className="sec-label">
        <span className="sec-n">§ {n}</span>
        {label}
      </p>
      <h2 id={id}>{children}</h2>
      {lead && <p className="sec-lead">{lead}</p>}
    </header>
  );
}

function MarketingSite() {
  const [theme, toggleTheme] = useSiteTheme();
  const [navOpen, setNavOpen] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);

  useScrollReveal();

  useEffect(() => {
    document.body.classList.add('site-body');
    return () => document.body.classList.remove('site-body');
  }, []);

  // Alt+Space opens the Spotlight demo, just like the desktop app. Escape closes overlays.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && (event.code === 'Space' || event.key === ' ')) {
        event.preventDefault();
        setSpotlightOpen((v) => !v);
      } else if (event.key === 'Escape') {
        setSpotlightOpen(false);
        setNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(window.scrollY > 8);
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const closeNav = () => setNavOpen(false);
  const openSpotlight = () => setSpotlightOpen(true);
  const showTop = progress > 0.08;

  return (
    <div className="site" id="top">
      <a className="skip" href="#main">
        Skip to content
      </a>

      <header className={`nav ${scrolled ? 'is-scrolled' : ''} ${navOpen ? 'is-open' : ''}`}>
        <div className="nav-progress" aria-hidden="true" style={{ transform: `scaleX(${progress})` }} />
        <nav className="wrap nav-row" aria-label="Primary navigation">
          <Brand />

          <div id="nav-links" className="nav-links">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} onClick={closeNav}>
                {item.label}
              </a>
            ))}
          </div>

          <div className="nav-actions">
            <a className="icon-btn" href={LINKS.source} {...external} aria-label="DocuSage on GitHub">
              <Github size={17} aria-hidden="true" />
            </a>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            </button>
            <a className="btn btn-ink btn-sm nav-cta" href={LINKS.release} {...external}>
              <Download size={15} aria-hidden="true" /> Download
            </a>
            <button
              type="button"
              className="icon-btn nav-burger"
              aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={navOpen}
              aria-controls="nav-links"
              onClick={() => setNavOpen((v) => !v)}
            >
              {navOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </nav>
      </header>

      <main id="main">
        {/* ── Hero ── */}
        <section className="hero" aria-labelledby="hero-title">
          <div className="wrap">
            <a className="kicker" href={LINKS.releaseNotes} {...external}>
              <span className="kicker-tag">v{VERSION}</span>
              Cleaner start-up, instant model switching
              <ArrowRight size={14} aria-hidden="true" />
            </a>

            <h1 id="hero-title" className="hero-title">
              <span className="hero-line">Ask your files.</span>
              <span className="hero-line">
                <em>
                  Keep them{' '}
                  <span className="scribble">
                    yours.
                    <svg viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                      <path d="M4 16 C 60 6, 120 4, 180 10 S 270 18, 296 8" pathLength={1} />
                    </svg>
                  </span>
                </em>
              </span>
            </h1>

            <div className="hero-row">
              <p className="hero-lede">
                DocuSage is a free desktop app that reads your PDFs, notes and code, answers your questions in plain
                language, and shows you the exact lines every answer came from. It runs on your own computer — even
                with the Wi-Fi off.
              </p>

              <div className="hero-actions">
                <div className="ctas">
                  <a className="btn btn-accent btn-lg" href={LINKS.release} {...external}>
                    <Download size={18} aria-hidden="true" />
                    Download for Windows
                  </a>
                  <button type="button" className="btn btn-ghost btn-lg" onClick={openSpotlight}>
                    <Sparkles size={17} aria-hidden="true" />
                    Try the live demo
                    <span className="keys keys-inline" aria-hidden="true">
                      <kbd>Alt</kbd>
                      <kbd>Space</kbd>
                    </span>
                  </button>
                </div>
                <ul className="hero-facts" aria-label="At a glance">
                  <li>Free &amp; open source</li>
                  <li>No account</li>
                  <li>No tracking</li>
                  <li>Windows 10 &amp; 11</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="wrap hero-desk" data-reveal>
            <p className="desk-caption">
              <span aria-hidden="true">↓</span> This is a working demo. Pick a file, then flip between offline and cloud.
            </p>
            <HeroDesk />
          </div>
        </section>

        {/* ── Ledger ── */}
        <section className="ledger" aria-label="DocuSage in numbers">
          <ul className="wrap ledger-row">
            <li data-reveal>
              <strong>36</strong>
              <span>
                file formats, up to 50 MB each
                <Ref id="formats" />
              </span>
            </li>
            <li data-reveal>
              <strong>229 MB</strong>
              <span>
                smallest offline model
                <Ref id="models" />
              </span>
            </li>
            <li data-reveal>
              <strong>0 bytes</strong>
              <span>sent anywhere in offline mode</span>
            </li>
            <li data-reveal>
              <strong>4</strong>
              <span>
                models answering side by side
                <Ref id="compare" />
              </span>
            </li>
          </ul>
        </section>

        {/* ── § 1 How it works ── */}
        <section className="section" id="how" aria-labelledby="how-title">
          <div className="wrap">
            <SectionHead n={1} label="How it works" id="how-title">
              Three steps. <em>Nothing to learn.</em>
            </SectionHead>
            <div data-reveal>
              <HowItWorks />
            </div>
          </div>
        </section>

        {/* ── § 2 Under the hood ── */}
        <section className="section section-alt" id="search" aria-labelledby="search-title">
          <div className="wrap">
            <SectionHead
              n={2}
              label="Under the hood"
              id="search-title"
              lead={
                <>
                  Up to 12,000 characters
                  <Ref id="routing" />, DocuSage hands the model every word. Past that, it searches for the passages
                  that matter — by keyword and by meaning — so even a long thesis gets a focused answer. Drag the slider
                  to watch it decide.
                </>
              }
            >
              Short files are read whole. <em>Long ones are searched.</em>
            </SectionHead>
            <div data-reveal>
              <SmartSearch />
            </div>
          </div>
        </section>

        {/* ── § 3 Features ── */}
        <section className="section" id="features" aria-labelledby="features-title">
          <div className="wrap">
            <SectionHead n={3} label="Features" id="features-title">
              Quick enough for a question. <em>Deep enough for a thesis.</em>
            </SectionHead>
            <Features onOpenSpotlight={openSpotlight} />
          </div>
        </section>

        {/* ── § 4 Privacy ── */}
        <section className="section section-night" id="privacy" aria-labelledby="privacy-title">
          <div className="wrap privacy">
            <div className="privacy-intro">
              <SectionHead
                n={4}
                label="Privacy"
                id="privacy-title"
                lead="Flip the switch to see exactly what stays on your computer, and what doesn’t."
              >
                Private by default. <em>Honest about the rest.</em>
              </SectionHead>
              <figure className="sticker" data-reveal>
                <img src={IMAGES.privacyMascot} alt="" width="200" height="200" loading="lazy" decoding="async" />
              </figure>
            </div>
            <div data-reveal>
              <PrivacyBoundary />
            </div>
          </div>
        </section>

        {/* ── § 5 Tour ── */}
        <section className="section" id="tour" aria-labelledby="tour-title">
          <div className="wrap">
            <SectionHead n={5} label="Take a look" id="tour-title">
              A calm place to think. <em>Nothing extra.</em>
            </SectionHead>
            <div data-reveal>
              <Tour />
            </div>
          </div>
        </section>

        {/* ── § 6 FAQ ── */}
        <section className="section section-alt" id="faq" aria-labelledby="faq-title">
          <div className="wrap faq">
            <div className="faq-intro">
              <SectionHead
                n={6}
                label="Questions"
                id="faq-title"
                lead={
                  <>
                    Still curious?{' '}
                    <a href={LINKS.issues} {...external}>
                      Ask on GitHub
                    </a>
                    .
                  </>
                }
              >
                Short answers. <em>No fine print.</em>
              </SectionHead>
              <img
                className="faq-art"
                src={IMAGES.researchMascot}
                alt=""
                width="220"
                height="220"
                loading="lazy"
                decoding="async"
                data-reveal
              />
            </div>
            <div className="faq-list" data-reveal>
              {FAQ_ITEMS.map((item) => (
                <details key={item.q}>
                  <summary>
                    {item.q}
                    <span className="faq-icon" aria-hidden="true" />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── Download ── */}
        <section className="section cta" id="download" aria-labelledby="cta-title">
          <div className="wrap">
            <div className="cta-panel" data-reveal>
              <div className="cta-copy">
                <h2 id="cta-title">
                  Ready in a minute. <em>Private for good.</em>
                </h2>
                <p>Free for Windows 10 and 11. No sign-up, no tracking, no catch.</p>
                <div className="ctas">
                  <a className="btn btn-accent btn-lg" href={LINKS.release} {...external}>
                    <Download size={18} aria-hidden="true" /> Get DocuSage {VERSION}
                  </a>
                  <a className="btn btn-ghost-night btn-lg" href={LINKS.source} {...external}>
                    <Github size={17} aria-hidden="true" /> View the source
                  </a>
                </div>
                <figure className="sticker sticker-sm cta-art">
                  <img src={IMAGES.teachingMascot} alt="" width="120" height="120" loading="lazy" decoding="async" />
                </figure>
              </div>
              <ol className="cta-steps">
                {INSTALL_STEPS.map((step, i) => (
                  <li key={step.title}>
                    <span className="cta-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <strong>{step.title}</strong>
                      <p>{step.line}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* ── Sources ── */}
        <section className="sources" id="sources" aria-labelledby="sources-title">
          <div className="wrap sources-grid">
            <div>
              <h2 id="sources-title">Sources</h2>
              <p>
                DocuSage cites its answers, so this page cites its claims. Every number above links to the code that
                makes it true.
              </p>
            </div>
            <SourcesList />
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap footer-row">
          <div className="footer-brand">
            <Brand />
            <p>Private answers from your own files.</p>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <a href={LINKS.release} {...external}>
              Download
            </a>
            <a href={LINKS.releaseNotes} {...external}>
              Release notes
            </a>
            <a href={LINKS.docs} {...external}>
              Documentation
            </a>
            <a href={LINKS.source} {...external}>
              Source code
            </a>
            <a href={LINKS.issues} {...external}>
              Report an issue
            </a>
          </nav>
        </div>
        <div className="wrap footer-base">
          <p>
            DocuSage {VERSION} · Made by{' '}
            <a href={LINKS.portfolio} {...external}>
              Waqar Ahmed
            </a>
          </p>
          <p>This page sets no cookies, runs no analytics and loads nothing from other sites.</p>
        </div>
      </footer>

      <a className={`to-top ${showTop ? 'is-shown' : ''}`} href="#top" aria-label="Back to top" tabIndex={showTop ? 0 : -1}>
        <ArrowUp size={18} aria-hidden="true" />
      </a>

      <SpotlightModal open={spotlightOpen} onClose={() => setSpotlightOpen(false)} />
    </div>
  );
}

export default MarketingSite;
