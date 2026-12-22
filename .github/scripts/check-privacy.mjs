import { readFileSync } from 'node:fs';

// A Full send can contain the complete extracted document and prior turns.
for (const path of ['index.html', 'src/marketing/data.ts', 'src/marketing/PrivacyVault.tsx']) {
  const file = new URL('../../DocuSage/' + path, import.meta.url);
  const copy = readFileSync(file, 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  if (/excerpts? only|only receive[^.]{0,150}excerpts?/i.test(copy) ||
      !/\b(?:whole|full|entire) (?:extracted )?(?:document|text|file)/i.test(copy) ||
      !/\b(?:review|preview)\b/i.test(copy)) {
    console.error(path + ' must explain review and possible whole-document sends.');
    process.exitCode = 1;
  }
}
