// Usage: node .scan-tmp/scan.mjs "Title|year" ...  (or "imdb:tt123")
import { execFileSync } from 'node:child_process';
for (const arg of process.argv.slice(2)) {
  const args = arg.startsWith('imdb:')
    ? ['scripts/opensubtitles.mjs', 'search', '--imdb', arg.slice(5), '--type', 'movie']
    : ['scripts/opensubtitles.mjs', 'search', '--query', arg.split('|')[0], '--year', arg.split('|')[1], '--type', 'movie'];
  let out;
  try { out = JSON.parse(execFileSync('node', args, { encoding: 'utf8' })); }
  catch (e) { console.log(`== ${arg}: ERROR ${String(e.message).slice(0, 200)}`); continue; }
  const rs = out.results || [];
  console.log(`== ${arg}: ${rs.length} results`);
  for (const r of rs.slice(0, 8)) {
    const a = r.attributes || r;
    const f = (a.files && a.files[0]) || {};
    const fd = a.feature_details || {};
    console.log(`  ${fd.imdb_id ?? a.imdb_id ?? ''} ${fd.title ?? a.title ?? ''} (${fd.year ?? a.year ?? ''}) lang=${a.language ?? ''} file=${f.file_id ?? a.file_id ?? ''} rel=${a.release ?? a.file_name ?? f.file_name ?? ''} dl=${a.download_count ?? a.downloads ?? ''} mt=${a.machine_translated ?? ''} ai=${a.ai_translated ?? ''} hi=${a.hearing_impaired ?? ''}`);
  }
}
