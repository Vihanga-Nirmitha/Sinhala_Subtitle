// Reads subdl.mjs search JSON from stdin, prints one compact line per result.
let s = '';
process.stdin.on('data', (d) => (s += d));
process.stdin.on('end', () => {
  let j;
  try { j = JSON.parse(s); } catch { console.log('RAW:', s.slice(0, 400)); return; }
  if (!j.ok) { console.log('ERR', JSON.stringify(j).slice(0, 300)); return; }
  console.log(`total ${j.total}`);
  for (const r of j.results || []) {
    const ai = /machine|AI /i.test(r.comment || '') || /SUBDL AI/i.test(r.author || '');
    console.log([r.imdb_id, r.year, `S${r.season}E${r.episode ?? '-'}`, r.full_season ? 'PACK' : '', r.hearing_impaired ? 'HI' : '', ai ? 'AI' : '', r.file_name, r.url].join(' | '));
  }
});
