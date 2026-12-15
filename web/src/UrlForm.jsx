import { useState } from 'react';
import { startConversion } from '@/lib/api';

export default function UrlForm({ id }) {
  const [error, setError] = useState('');
  function submit(e) {
    e.preventDefault();
    const value = new FormData(e.target).get('url').trim();
    try {
      const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
      if (!/^https?:$/.test(url.protocol) || !/\.|localhost/.test(url.hostname)) throw 0;
      startConversion(url.href);
    } catch { setError('Enter a full page address, for example example.com'); }
  }
  return (
    <form onSubmit={submit} noValidate className="mx-auto w-full max-w-xl">
      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-white/5 p-2 focus-within:border-green sm:flex-row">
        <label htmlFor={id} className="sr-only">Page URL</label>
        <input id={id} name="url" type="text" inputMode="url" autoComplete="off" spellCheck="false" placeholder="https://yourwebsite.com" onInput={() => setError('')}
          aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
          className="h-12 min-w-0 shrink-0 rounded-xl sm:flex-1 sm:shrink px-4 text-base outline-none placeholder:text-muted" />
        <button className="btn-green h-12 rounded-xl px-6 font-medium">Convert page</button>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </form>
  );
}
