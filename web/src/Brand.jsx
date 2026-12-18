// The logo. Inside the app it leads to the dashboard, on other pages to the landing page.
export default function Brand({ to = '/', onClick }) {
  return (
    <a href={to} onClick={onClick} translate="no" className="flex items-center gap-2.5 text-lg font-bold tracking-[-0.03em]">
      <img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE
    </a>
  );
}
