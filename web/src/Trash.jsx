import { useEffect, useState } from 'react';
import { Globe, Undo2 } from 'lucide-react';
import { api, host } from '@/lib/api';
import { box, button, Confirm, day, Waiting } from './ui.jsx';

// Deleted designs. They can be put back until they are removed for good.
export default function Trash({ onChange }) {
  const [bin, setBin] = useState(null), [busy, setBusy] = useState(''), [erase, setErase] = useState(null), [error, setError] = useState('');
  const load = async () => setBin(await (await api('/api/trash')).json());
  useEffect(() => { load().catch(e => setError(e.message)); }, []);
  async function act(item, what) {
    setBusy(item.key); setError('');
    try { await api(`/api/trash/${item.key}/${what}`, { method: 'POST' }); await Promise.all([load(), onChange()]); } catch (e) { setError(e.message); }
    setBusy(''); setErase(null);
  }
  if (!bin) return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <Waiting text="Loading the trash" />;
  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <p className="mb-4 text-sm text-muted">{bin.list.length ? `Removed for good ${bin.days} days after deleting.` : 'The trash is empty.'}</p>
      {bin.list.length > 0 && (
        <ul className={`${box} divide-y divide-line`}>
          {bin.list.map(d => (
            <li key={d.key} className="flex items-center gap-3.5 px-5 py-3.5 text-sm max-sm:flex-wrap">
              <span className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white/5 text-muted opacity-60">{d.picture ? <img src={`${d.picture.base}report/rebuilt-1440.png?${d.picture.checked}`} alt="" loading="lazy" className="size-full object-cover object-top" /> : <Globe className="size-4" aria-hidden="true" />}</span>
              <span className="min-w-0 flex-1"><span translate="no" className="block truncate font-medium">{d.title}</span><span translate="no" className="block truncate text-xs text-muted">{d.url && host(d.url)}</span></span>
              <span className="text-muted max-md:hidden">{day(d.deleted)}</span>
              <span className="flex gap-2">
                <button disabled={!!busy} onClick={() => act(d, 'restore')} className={button}><Undo2 aria-hidden="true" />Restore</button>
                <button disabled={!!busy} onClick={() => setErase(d)} className={`${button} text-destructive`}>Delete for good</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Confirm open={!!erase} title="Delete for good?" name={erase?.title} text="The HTML, CSS and images are removed. This cannot be undone." action="Delete for good" busy={!!busy} onYes={() => act(erase, 'erase')} onClose={() => setErase(null)} />
    </>
  );
}
