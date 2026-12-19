// What the Invite page shares. The posts are written for Bangladeshi Facebook groups, so they are plain spoken, short and end with the link.
const digits = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

// lang: 'bn' or 'en'. The same words as a person would write them, not a translation of the screen.
export function postText(lang, link, gift = 3) {
  if (lang === 'en') return [
    'A client shows you a website and says "make me one like this". Now you do not have to start from zero.',
    '',
    'Paste the link into RECODE and in about 2 minutes you get clean HTML and CSS, or Next.js with Tailwind. Edit the code, then download it as a ZIP.',
    '',
    `Join with my link and get ${gift} builds free:`,
    link,
  ].join('\n');
  return [
    'ক্লায়েন্ট একটা ওয়েবসাইট দেখিয়ে বলল, "ঠিক এরকম চাই"। এখন আর শুরু থেকে কোড লিখতে হয় না।',
    '',
    'RECODE-এ সাইটের লিংক পেস্ট করলে সাধারণত ২ মিনিটের মধ্যে গোছানো HTML ও CSS কোড পেয়ে যাবেন। চাইলে Tailwind সহ Next.js-ও নিতে পারেন। কোড এডিট করা যায়, ZIP করে ডাউনলোডও করা যায়।',
    '',
    `আমার লিংক দিয়ে জয়েন করলে ${digits(gift)}টা বিল্ড ফ্রি:`,
    link,
  ].join('\n');
}

// The post for one design. The link comes last so Facebook shows the before and after picture under it.
export function designPost(lang, domain, link) {
  return lang === 'en'
    ? `I turned ${domain} into clean HTML and CSS with RECODE. See the before and after 👇\n${link}`
    : `RECODE দিয়ে ${domain} সাইটটা clean HTML/CSS কোডে বানিয়ে ফেললাম। আগে আর পরের তফাতটা দেখুন 👇\n${link}`;
}

// Bangladeshi visitors start in Bangla, like the rest of the site. The dashboard stays English, so the choice made with the switch is read directly.
export function startLang() {
  let saved = null; try { saved = localStorage.getItem('recode-lang'); } catch { /* private window */ }
  if (saved === 'bn' || saved === 'en') return saved;
  return /^bn/i.test(navigator.language) || /Dhaka/.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'bn' : 'en';
}

export const facebookUrl = link => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`;
export const messengerUrl = link => `fb-messenger://share/?link=${encodeURIComponent(link)}`;
export const whatsappUrl = text => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* old browser or no permission: use the fallback below */ }
  const box = Object.assign(document.createElement('textarea'), { value: text });
  box.style.cssText = 'position:fixed;opacity:0'; document.body.append(box); box.select();
  try { return document.execCommand('copy'); } finally { box.remove(); }
}

// The thank-you strip after a design: shown once per visit, and not again for a week after it is closed.
const NUDGE = 'recode-invite-nudge', WEEK = 7 * 864e5;
export function nudgeOpen() {
  try { return !sessionStorage.getItem(NUDGE) && Date.now() - Number(localStorage.getItem(NUDGE) || 0) > WEEK; } catch { return false; }
}
export const nudgeShown = () => { try { sessionStorage.setItem(NUDGE, '1'); } catch { /* private window */ } };
export const nudgeClosed = () => { try { localStorage.setItem(NUDGE, String(Date.now())); } catch { /* private window */ } };
