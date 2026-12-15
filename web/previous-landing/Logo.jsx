import logos from '@/lib/logos.json';

// Drawn as an image, so gradient ids inside different logos can never clash.
export default function Logo({ name, className = 'size-6' }) {
  const l = logos[name];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${l.w} ${l.h}">${l.body}</svg>`;
  return <img src={`data:image/svg+xml,${encodeURIComponent(svg)}`} alt="" className={`${className} object-contain`} />;
}
