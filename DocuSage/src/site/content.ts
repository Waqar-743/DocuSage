export const LINKS = {
  download: 'https://github.com/Waqar-743/DocuSage/releases/latest',
  source: 'https://github.com/Waqar-743/DocuSage',
  notes: `https://github.com/Waqar-743/DocuSage/blob/main/DocuSage/docs/releases/v${__APP_VERSION__}.md`,
  issues: 'https://github.com/Waqar-743/DocuSage/issues',
  author: 'https://waqarahmed.live',
};

export type Clause = { id: string; page: number; text: string };

/** An invented document for the search demo. */
export const SAMPLE: { title: string; clauses: Clause[] } = {
  title: 'Flat rental agreement',
  clauses: [
    { id: '2.1', page: 1, text: 'Rent is 840 a month, due on the first working day.' },
    { id: '2.4', page: 1, text: 'A late payment adds a fee of 25 after seven days.' },
    { id: '3.2', page: 2, text: 'The deposit is returned within 21 days of the last inspection.' },
    { id: '4.1', page: 2, text: 'One cat or small dog is allowed. Tell the landlord before any other pet moves in.' },
    { id: '5.3', page: 3, text: 'The landlord repairs heating and hot water within two working days.' },
    { id: '6.1', page: 3, text: 'Either side can end the agreement with two months of written notice.' },
  ],
};

export const SAMPLE_QUESTIONS = [
  'When is the deposit returned?',
  'How much notice ends the agreement?',
  'Is a dog allowed?',
];

export const REQUEST_PARTS = [
  'Your question, word for word',
  'Matching passages or the entire text of a file',
  'Earlier messages in the chat, which may include text from files',
];

export const FEATURES = [
  { icon: 'source', title: 'Sources beside every answer', text: 'Open a quote to read the page or lines around it.' },
  { icon: 'find', title: 'Find in files', text: 'Search everything you added and get passages, not just file names.' },
  { icon: 'files', title: '36 file types', text: 'PDF, Markdown, text, CSV, JSON, HTML and source code, up to 50 MB each.' },
  { icon: 'models', title: 'Your choice of model', text: 'Use a built-in offline model, Ollama, LM Studio, or your own online account.' },
  { icon: 'keyboard', title: 'Alt + Space from anywhere', text: 'DocuSage opens at your cursor and hides again with Escape.' },
  { icon: 'backup', title: 'Backups you control', text: 'Save your chats to a file. Quotes and file locations are left out unless you include them.' },
] as const;

export const STEPS = [
  { title: 'Install it', text: 'Download the setup file and run it. It installs for your Windows account only.' },
  { title: 'Get a model', text: 'Download an offline model from 229 MB, or add a key for an online service.' },
  { title: 'Add a file and ask', text: 'Drop a file into the window and type your question.' },
];

export const FAQ = [
  {
    q: 'Does it work without internet?',
    a: 'Yes. You need a connection once, to download a model. After that, search and answers from the offline model run on your computer. Turn on offline-only mode to block every connection.',
  },
  {
    q: 'Are my files uploaded?',
    a: 'With the built-in model, your files stay on your computer. Saving an online service lets DocuSage send your questions, earlier messages and text from attached files, sometimes the whole file, to that address. Messages go straight through by default. Turn on “Ask me before every online message” in Settings to review each request.',
  },
  {
    q: 'Can the answers be wrong?',
    a: 'Yes, any model can make mistakes. That is why DocuSage shows the passages it used, so you can check them against your file.',
  },
  {
    q: 'Does it read scanned pages or Word files?',
    a: 'Not yet. Scanned pages need a text layer, and DocuSage tells you which pages have little or no text. Save Word files as PDF first.',
  },
  {
    q: 'Why does Windows warn me about the installer?',
    a: 'The installer does not have a code-signing certificate yet, so SmartScreen may show a warning. Each release lists checksums you can compare with your download.',
  },
  {
    q: 'Which computers does it run on?',
    a: 'Windows 10 and 11, 64-bit. The smallest offline model needs about 2 GB of free memory. You can also build it from source on Linux and macOS.',
  },
];
