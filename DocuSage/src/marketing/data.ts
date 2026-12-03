/**
 * Content for the public website. Every product fact here is taken from the
 * app's own source code, and the page cites it (see SOURCES) so readers can
 * check it — the same way DocuSage cites its answers.
 */

export const VERSION = '2.0.6';

const REPO = 'https://github.com/Waqar-743/DocuSage';
const code = (path: string) => `${REPO}/blob/main/DocuSage/${path}`;

export const LINKS = {
  release: `${REPO}/releases/latest`,
  source: REPO,
  releaseNotes: code('docs/releases/v2.0.6.md'),
  docs: `${REPO}/blob/main/README.md`,
  issues: `${REPO}/issues`,
  portfolio: 'https://waqarahmed.live',
} as const;

const media = (name: string) => `${import.meta.env.BASE_URL}media/${name}`;

export const IMAGES = {
  logo: media('docusage-logo.png'),
  dashboardDark: media('desktop-dark.webp'),
  dashboardLight: media('desktop-light.webp'),
  modelCatalog: media('desktop-models.webp'),
  providerSettings: media('desktop-providers.webp'),
  appearanceSettings: media('desktop-appearance.webp'),
  shortcutSettings: media('desktop-shortcuts.webp'),
  privacyMascot: media('privacy-guide.webp'),
  teachingMascot: media('teaching.webp'),
  researchMascot: media('research-guide.webp'),
} as const;

/* ───────────────────────── Sources (footnotes) ───────────────────────── */

export type Source = { id: string; claim: string; file: string; href: string };

/** Listed in the order they are first cited on the page. */
export const SOURCES: Source[] = [
  {
    id: 'formats',
    claim: '36 supported file types, up to 50 MB each.',
    file: 'src-tauri/src/services/document_pipeline.rs',
    href: code('src-tauri/src/services/document_pipeline.rs'),
  },
  {
    id: 'models',
    claim: 'Offline model catalog — the smallest download is 229 MB.',
    file: 'src/lib/catalog.ts',
    href: code('src/lib/catalog.ts'),
  },
  {
    id: 'compare',
    claim: 'Compare mode sends one question to up to four models at once.',
    file: 'src/stores/useChatStore.ts',
    href: code('src/stores/useChatStore.ts'),
  },
  {
    id: 'routing',
    claim: 'Text up to 12,000 characters is read in full; anything larger goes through smart search.',
    file: 'src-tauri/src/services/context_engine.rs',
    href: code('src-tauri/src/services/context_engine.rs'),
  },
  {
    id: 'rrf',
    claim: 'Keyword (SQLite FTS5) and meaning (vector) rankings merge with Reciprocal Rank Fusion, k = 60.',
    file: 'src-tauri/src/services/vector_store.rs',
    href: code('src-tauri/src/services/vector_store.rs'),
  },
  {
    id: 'topk',
    claim: 'Default retrieval: 500-token passages with 80 tokens of overlap, best 8 sent to the model.',
    file: 'src-tauri/src/state.rs',
    href: code('src-tauri/src/state.rs'),
  },
  {
    id: 'worker',
    claim: 'Offline models run in a separate llama.cpp worker process, so a crash cannot close the app.',
    file: 'src-tauri/src/services/local_worker.rs',
    href: code('src-tauri/src/services/local_worker.rs'),
  },
  {
    id: 'keyring',
    claim: 'Cloud API keys are stored only in the operating system keyring.',
    file: 'src-tauri/src/providers.rs',
    href: code('src-tauri/src/providers.rs'),
  },
  {
    id: 'themes',
    claim: 'Eight built-in themes.',
    file: 'src/lib/themes.ts',
    href: code('src/lib/themes.ts'),
  },
  {
    id: 'opacity',
    claim: 'Window opacity can be set anywhere from 35% to 100%.',
    file: 'src/lib/migration.ts',
    href: code('src/lib/migration.ts'),
  },
];

export const sourceNumber = (id: string) => SOURCES.findIndex((s) => s.id === id) + 1;

/* ───────────────────────── Hero desk demo ───────────────────────── */

export type DeskLine = { text: string; cited?: boolean };

export type DeskDoc = {
  id: string;
  name: string;
  kind: 'PDF' | 'RS' | 'MD';
  meta: string;
  /** Characters of extracted text — decides how DocuSage reads it. */
  chars: number;
  question: string;
  answer: string;
  where: string;
  lines: DeskLine[];
  /** What a cloud provider would receive for this file. */
  cloudPayload: string;
};

export const FULL_READ_LIMIT = 12_000;

export const DESK_DOCS: DeskDoc[] = [
  {
    id: 'lease',
    name: 'lease_agreement.pdf',
    kind: 'PDF',
    meta: '38 pages',
    chars: 104_000,
    question: 'How much notice do I need to give before I move out?',
    answer:
      'Sixty days, in writing, delivered to the address in section 14. If you leave before the term ends, the early-exit fee is one month’s rent.',
    where: 'lease_agreement.pdf · page 21',
    lines: [
      { text: '12.1  The Tenant may renew this lease for a further twelve (12) months by written request.' },
      { text: '12.2  Either party may end this lease by giving sixty (60) days’ written notice to the address in section 14.', cited: true },
      { text: '12.3  Ending the lease before the term expires carries a fee equal to one (1) month’s rent.', cited: true },
      { text: '12.4  Keys and access cards must be returned on the final day of the tenancy.' },
    ],
    cloudPayload: 'Your question + the 8 best-matching passages',
  },
  {
    id: 'search',
    name: 'hybrid_search.rs',
    kind: 'RS',
    meta: '8.4 KB',
    chars: 8_400,
    question: 'How does search combine keywords and meaning?',
    answer:
      'It runs a keyword search and a meaning search side by side, then merges the two rankings with Reciprocal Rank Fusion (k = 60). Passages that rank well in both rise to the top.',
    where: 'hybrid_search.rs · lines 42–45',
    lines: [
      { text: '// Merge keyword (BM25) and vector rankings.' },
      { text: 'const RRF_K: f32 = 60.0;', cited: true },
      { text: 'score += 1.0 / (RRF_K + rank as f32 + 1.0);', cited: true },
      { text: 'results.sort_by(|a, b| b.score.total_cmp(&a.score));' },
    ],
    cloudPayload: 'Your question + this file’s text (8.4 KB)',
  },
  {
    id: 'notes',
    name: 'thesis_notes.md',
    kind: 'MD',
    meta: '31 KB',
    chars: 31_000,
    question: 'Which trial had the strongest result?',
    answer:
      'Trial C. Recall improved by 23% when study sessions were spaced two days apart, compared with 9% for back-to-back sessions.',
    where: 'thesis_notes.md · section 4.2',
    lines: [
      { text: '## 4.2 Results' },
      { text: 'Trial A (single session): +4% recall after one week.' },
      { text: 'Trial C (sessions two days apart): +23% recall, the largest gain observed.', cited: true },
      { text: 'Trial B (back-to-back sessions): +9% recall.' },
    ],
    cloudPayload: 'Your question + the 8 best-matching passages',
  },
];

/* ───────────────────────── How it works ───────────────────────── */

export const HOW_STEPS = [
  {
    id: 'add',
    n: '01',
    title: 'Drop in your files',
    body: 'Drag PDFs, notes, spreadsheets or code into the window. DocuSage reads them on your computer — nothing is uploaded to do it.',
  },
  {
    id: 'ask',
    n: '02',
    title: 'Ask in plain words',
    body: 'No keywords, no special syntax. Type the question the way you’d ask a colleague — or press Alt+Space from any app.',
  },
  {
    id: 'check',
    n: '03',
    title: 'Get answers you can check',
    body: 'Each answer is numbered against the passages it came from. Open a source to see the exact lines, highlighted.',
  },
] as const;

export const FORMAT_GROUPS = [
  { label: 'Documents', items: ['pdf', 'txt', 'md', 'rst', 'html', 'htm', 'log'] },
  {
    label: 'Code',
    items: ['py', 'js', 'ts', 'tsx', 'jsx', 'rs', 'java', 'cpp', 'c', 'h', 'hpp', 'go', 'rb', 'php', 'swift', 'kt', 'cs', 'sh', 'ps1', 'sql'],
  },
  { label: 'Data & config', items: ['json', 'yaml', 'yml', 'toml', 'xml', 'csv', 'conf', 'ini', 'env'] },
] as const;

/* ───────────────────────── Smart search ───────────────────────── */

/** Characters of text, from a short memo to a long book. */
export const SIZE_STEPS = [2_000, 6_000, 12_000, 30_000, 90_000, 240_000, 620_000];

/* ───────────────────────── Features ───────────────────────── */

export const OFFLINE_MODELS = [
  { name: 'LFM 2 350M', maker: 'Liquid AI', mb: 229 },
  { name: 'Gemma 3 270M', maker: 'Google', mb: 253 },
  { name: 'Qwen 3 0.6B', maker: 'Alibaba', mb: 397 },
  { name: 'Qwen 3.5 2B', maker: 'Alibaba', mb: 1_281 },
  { name: 'Qwen 3.5 4B', maker: 'Alibaba', mb: 2_741 },
  { name: 'Gemma 4 E4B', maker: 'Google', mb: 5_155 },
];

export const PROVIDERS = ['Gemini', 'ChatGPT', 'Claude', 'OpenRouter', 'Ollama', 'LM Studio', 'Any OpenAI-compatible API'];

/** Real swatches from src/lib/themes.ts: [background, surface, accent]. */
export const APP_THEMES = [
  { id: 'dark', label: 'Obsidian Dark', swatch: ['#10131a', '#212736', '#10b981'], dark: true },
  { id: 'light', label: 'Studio Light', swatch: ['#f8f9fb', '#ffffff', '#059669'], dark: false },
  { id: 'cream', label: 'Cream', swatch: ['#faf4e8', '#f1e7d3', '#9a4f1b'], dark: false },
  { id: 'navy', label: 'Navy Blue', swatch: ['#091428', '#1a3059', '#3b82f6'], dark: true },
  { id: 'glass', label: 'Graphite Dark', swatch: ['#121318', '#252934', '#2dd4bf'], dark: true },
  { id: 'paper', label: 'Warm Paper', swatch: ['#f6f3eb', '#ece6d8', '#b45309'], dark: false },
  { id: 'rose', label: 'Rose Quartz', swatch: ['#fdf7f8', '#f6e6ea', '#e11d48'], dark: false },
  { id: 'ocean', label: 'Deep Ocean', swatch: ['#0b1320', '#1a2e4a', '#38bdf8'], dark: true },
] as const;

export type Shortcut = { id: string; keys: string[]; action: string };

export const SHORTCUTS: Shortcut[] = [
  { id: 'spotlight', keys: ['Alt', 'Space'], action: 'Show or hide DocuSage, anywhere' },
  { id: 'palette', keys: ['Ctrl', 'K'], action: 'Command palette' },
  { id: 'new', keys: ['Ctrl', 'N'], action: 'New chat' },
  { id: 'quote', keys: ['Ctrl', 'Shift', 'V'], action: 'Quote the clipboard' },
  { id: 'fade', keys: ['Shift', '−'], action: 'More see-through' },
  { id: 'help', keys: ['Ctrl', '/'], action: 'All shortcuts' },
];

/* ───────────────────────── Tour ───────────────────────── */

export type TourTab = {
  id: string;
  label: string;
  caption: string;
  image?: string;
  alt: string;
  hasThemeSwitch?: boolean;
};

export const TOUR_TABS: TourTab[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    caption: 'Chats and folders on the left. Answers, with their sources one click away, on the right.',
    alt: 'DocuSage desktop workspace answering a question about an attached document',
    hasThemeSwitch: true,
  },
  {
    id: 'models',
    label: 'Offline models',
    caption: 'Pick a model, click Download & Run, and you’re offline-ready. DocuSage recommends one that fits your PC.',
    image: IMAGES.modelCatalog,
    alt: 'DocuSage offline model store with a model recommended for the device',
  },
  {
    id: 'providers',
    label: 'Providers',
    caption: 'Paste a Gemini, ChatGPT or Claude key — or point DocuSage at Ollama or LM Studio on your own machine.',
    image: IMAGES.providerSettings,
    alt: 'DocuSage AI provider settings panel',
  },
  {
    id: 'appearance',
    label: 'Themes',
    caption: 'Eight themes and a see-through window, so you can read what’s underneath while you type.',
    image: IMAGES.appearanceSettings,
    alt: 'DocuSage appearance settings with themes and window transparency',
  },
  {
    id: 'shortcuts',
    label: 'Shortcuts',
    caption: 'Change the Alt+Space shortcut, start with Windows, and choose how the window behaves.',
    image: IMAGES.shortcutSettings,
    alt: 'DocuSage keyboard shortcut and tray settings',
  },
];

/* ───────────────────────── Install & FAQ ───────────────────────── */

export const INSTALL_STEPS = [
  { title: 'Download', line: 'Get the Windows installer (.exe or .msi) from GitHub Releases.' },
  { title: 'Choose a brain', line: 'Download a free offline model in one click, or paste a cloud AI key.' },
  { title: 'Drop a file, ask', line: 'Get a numbered, checkable answer in seconds.' },
];

/** Kept word-for-word in sync with the FAQPage structured data in index.html. */
export const FAQ_ITEMS = [
  {
    q: 'Is DocuSage really free?',
    a: 'Yes. DocuSage is free and open source. If you connect a cloud AI such as Gemini, ChatGPT or Claude, that provider may charge you for their API; offline models cost nothing.',
  },
  {
    q: 'What do I need to use it fully offline?',
    a: 'Open Settings → Offline models and click Download & Run on any model (the smallest is 229 MB). The engine is built in, so after that one download everything works with no internet connection.',
  },
  {
    q: 'Which documents can I import?',
    a: '36 text, document and code formats, up to 50 MB each — including text-based PDFs, Markdown, CSV, JSON, Python, TypeScript and Rust. Image-only scans need OCR before import.',
  },
  {
    q: 'What does a cloud AI actually see?',
    a: 'Your question, the recent conversation, and the text needed to answer: the full text of a small file, or the best-matching passages of a large one. With Gemini or ChatGPT, passages may also be sent to build the search index — pick “FTS5 Offline Only” under Settings → RAG & Context to keep indexing local. Your files and your search index stay on your computer.',
  },
  {
    q: 'Can I trust the answers?',
    a: 'No AI is perfect, so DocuSage shows its work. Every answer lists the passages it used, and you can open each one to check it against your file.',
  },
  {
    q: 'How do I open, hide or quit it?',
    a: 'Press Alt+Space anywhere to show or hide DocuSage next to your cursor. Esc hides it without losing anything. To quit completely, use the tray icon.',
  },
  {
    q: 'Which platforms are supported?',
    a: 'Ready-made installers are published for Windows 10 and 11 (x64). The README explains how to build it yourself on Linux and macOS.',
  },
];
