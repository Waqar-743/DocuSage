import { readFileSync } from 'node:fs';

// A Full send can contain the complete extracted document and prior turns.
for (const path of ['index.html', 'src/site/content.ts']) {
  const file = new URL('../../DocuSage/' + path, import.meta.url);
  const copy = readFileSync(file, 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  if (/excerpts? only|only receive[^.]{0,150}excerpts?/i.test(copy) ||
      !/\b(?:whole|full|entire) (?:extracted )?(?:document|text|file)/i.test(copy) ||
      !/earlier messages/i.test(copy) ||
      !/straight through by default/i.test(copy) ||
      !/Ask me before every online message/i.test(copy) ||
      /You review anything sent online|Nothing is sent until you press Send/i.test(copy)) {
    console.error(path + ' must explain default sending, optional review, history and possible whole-file sends.');
    process.exitCode = 1;
  }
}
