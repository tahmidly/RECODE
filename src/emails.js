// The emails RECODE sends, in the landing page's look: the dark green hero, a two-part headline
// (white, then green), one quiet line, the green button with its dark arrow, a small note under it.
// Built for email programs: tables, inline styles, no SVG. Geist loads where the program allows it, else a close system font.
// Each function gives back { subject, html, text }. Sending is mail.js's work.

const SITE = 'https://recode.meer.men';
// A design opens in its owner's studio, or alone as the copied site. Both ask for sign-in first if needed.
const studio = name => `${SITE}/studio?open=${encodeURIComponent(name)}`;
const preview = name => `${SITE}/preview/${encodeURIComponent(name)}`;
const C = { page: '#000000', hero: '#04140c', ink: '#ffffff', soft: '#a9b3ae', faint: '#6d6f72', line: '#16231c', green: '#2ef58e', night: '#03140a' };
const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'Geist Mono',SFMono-Regular,Menlo,Consolas,'Courier New',monospace";
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// The landing page's button: green, the words, then a dark square with an arrow.
const button = (label, href) => `
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:34px auto 0"><tr>
    <td bgcolor="${C.green}" style="border-radius:13px;background:${C.green}">
      <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:7px 7px 7px 22px;font:500 16px/36px ${FONT};color:${C.night};text-decoration:none;white-space:nowrap;border-radius:13px">${label}<span style="display:inline-block;margin-left:14px;width:36px;height:36px;border-radius:9px;background:${C.night};color:${C.green};font:400 18px/36px ${FONT};text-align:center;vertical-align:top">&rarr;</span></a>
    </td></tr></table>`;

// The landing page's pair: the green button, and a dark one beside it.
const pair = (main, other) => `
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:34px auto 0"><tr>
    <td>${button(...main).replace('margin:34px auto 0', 'margin:0')}</td><td style="width:10px"></td>
    <td bgcolor="#13241b" style="border:1px solid #2a4236;border-radius:13px;background:#13241b">
      <a href="${esc(other[1])}" target="_blank" style="display:inline-block;padding:7px 20px;font:500 16px/36px ${FONT};color:${C.ink};text-decoration:none;white-space:nowrap;border-radius:13px">${other[0]}</a></td></tr></table>`;

function layout({ preheader, title: [white, green], lead, body = '', cta, two, note, after = '', why }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(`${white} ${green}`)}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500&family=Geist+Mono&display=swap');</style></head>
<body style="margin:0;padding:0;background:${C.page}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:28px 14px 44px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
      <tr><td bgcolor="${C.hero}" align="center" style="border:1px solid ${C.line};border-radius:22px;background:${C.hero};background-image:radial-gradient(420px 260px at 50% 0,#0b3a22 0%,${C.hero} 75%);padding:34px 30px 44px">
        <a href="${SITE}" target="_blank" style="text-decoration:none"><img src="${SITE}/brand/recode-icon.png" width="28" height="28" alt="RECODE" style="vertical-align:middle;border:0;border-radius:7px"><span style="vertical-align:middle;margin-left:8px;font:500 17px/1 ${FONT};letter-spacing:-.2px;color:${C.ink}">RECODE</span></a>
        <h1 style="margin:40px 0 0;font:500 34px/1.2 ${FONT};letter-spacing:-1px;color:${C.ink}">${white}<br><span style="color:${C.green}">${green}</span></h1>
        <p style="margin:16px auto 0;max-width:400px;font:400 16px/1.6 ${FONT};color:${C.soft}">${lead}</p>
        ${body}
        ${two ? pair(...two) : cta ? button(cta[0], cta[1]) : ''}
        ${note ? `<p style="margin:16px 0 0;font:400 13px/1.5 ${FONT};color:${C.faint}">${note}</p>` : ''}
      </td></tr>
      ${after}
      <tr><td align="center" style="padding:26px 10px 0;font:400 12px/1.6 ${FONT};color:${C.faint}">${why}<br><a href="${SITE}" style="color:${C.faint}">recode.meer.men</a></td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}
const plain = lines => `${lines.filter(Boolean).join('\n\n')}\n\nRECODE, ${SITE}\n`;

// The 6-digit code that confirms an email address when signing up with a password
// link: the sign-up page with this code filled in, so the button confirms in one tap.
export function verify({ code, email = '', minutes = 15, link = `${SITE}/sign-in?mode=register&email=${encodeURIComponent(email)}&code=${encodeURIComponent(code)}` }) {
  return {
    subject: `${code} is your RECODE code`,
    html: layout({
      preheader: `Your code is ${code}. It works for ${minutes} minutes.`,
      title: ['Confirm your', 'email'],
      lead: 'Enter this code on the sign-up page.',
      body: `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:30px auto 0"><tr>
        <td style="padding:16px 22px 16px 34px;border:1px solid #1f3a2b;border-radius:14px;background:#020a06"><span style="-webkit-user-select:all;user-select:all;font:400 38px/1 ${MONO};letter-spacing:12px;color:${C.ink}">${esc(code)}</span></td></tr></table>`,
      cta: ['Confirm my email', link],
      note: `It works for ${minutes} minutes.`,
      why: 'Not you? You can ignore this email.',
    }),
    text: plain([`Your RECODE code: ${code}`, `It works for ${minutes} minutes.`]),
  };
}

// Right after the account is made
export function welcome({ designs = 5 }) {
  return {
    subject: 'Welcome to RECODE',
    html: layout({
      preheader: `Paste any link, get code you can edit. ${designs} free designs a month.`,
      title: ['Welcome to', 'RECODE'],
      lead: 'Paste any link. Get clean HTML, CSS or Next.js you can edit.',
      cta: ['Start building', `${SITE}/account`],
      note: `${designs} free designs every month. No card needed.`,
      why: 'You made a RECODE account.',
    }),
    text: plain(['Welcome to RECODE.', `${designs} free designs every month.`, `Start: ${SITE}/account`]),
  };
}

// When the first design is ready, with the little brother's Speed under it
export function firstDesign({ name, site, bkash }) {
  const speed = bkash ? `<tr><td align="center" style="padding:30px 20px 0">
    <img src="${SITE}/brand/speed.png" width="58" height="49" alt="" style="display:block;border:0;margin:0 auto">
    <p style="margin:12px 0 0;font:400 15px/1.6 ${FONT};color:${C.soft}">Like it? Buy the little brother a Speed.<br><span style="color:${C.ink}">Tk 30</span> on bKash <span style="font-family:${MONO};color:${C.ink}">${esc(bkash)}</span></p>
  </td></tr>` : '';
  return {
    subject: 'Your first design is ready',
    html: layout({
      preheader: `Your copy of ${site} is ready.`,
      title: ['Your first design', 'is ready'],
      lead: `The copy of <span style="color:${C.ink}">${esc(site)}</span> is done. Compare it, then download the code.`,
      two: [['Open in studio', studio(name)], ['Preview', preview(name)]],
      after: speed,
      why: 'Your first design on RECODE.',
    }),
    text: plain([`Your copy of ${site} is ready.`, `Open it: ${studio(name)}`, `Preview: ${preview(name)}`, bkash && `Like it? Buy the little brother a Speed: Tk 30 on bKash ${bkash}.`]),
  };
}

// Invite friends: both sides get bonus designs that never run out
export function invite({ link, gift = 3, reward = 3 }) {
  return {
    subject: `Give ${gift} free designs, get ${reward}`,
    html: layout({
      preheader: `Friends who join with your link get ${gift} free designs. You get ${reward}.`,
      title: ['Invite a friend,', 'both build more'],
      lead: `They get ${gift} free designs. You get ${reward}.`,
      body: link ? `<p style="margin:24px 0 0;font:400 15px/1.5 ${MONO};color:${C.green};word-break:break-all">${esc(link)}</p>` : '',
      cta: ['Share my link', `${SITE}/account/invite`],
      note: 'Bonus designs never run out.',
      why: 'You have a RECODE account.',
    }),
    text: plain([`Give ${gift} free designs, get ${reward}.`, link && `Your link: ${link}`]),
  };
}

// A design first made in fast mode now has its full version in the person's dashboard
export function fullVersion({ name, site, score }) {
  return {
    subject: 'See your design without fast mode',
    html: layout({
      preheader: `The full version of ${site}, with every animation and detail.`,
      title: ['Your design,', 'in full'],
      lead: `The full version of <span style="color:${C.ink}">${esc(site)}</span>, without fast mode, is in your dashboard.`,
      two: [['Open in studio', studio(name)], ['Preview', preview(name)]],
      note: score ? `${score}% match with the original.` : '',
      why: 'About your RECODE design.',
    }),
    text: plain([`The full version of ${site} is in your dashboard.`, `Open it: ${studio(name)}`, `Preview: ${preview(name)}`]),
  };
}

// A friend from the person's link finished their first design, so the person got their reward.
// friends: how many invited friends have built so far. next: the next step, e.g. { at: 5, plan: 'Plus' }.
export function inviteDone({ reward = 3, friends = 1, next = { at: 5, plan: 'Plus' } }) {
  const left = next ? next.at - friends : 0;
  const dots = next ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:28px auto 0"><tr>${
    Array.from({ length: next.at }, (_, i) => `<td style="padding:0 4px"><div style="width:30px;height:6px;border-radius:3px;background:${i < friends ? C.green : '#1f3a2b'};font-size:1px;line-height:1px">&nbsp;</div></td>`).join('')}</tr></table>
    <p style="margin:12px 0 0;font:400 14px/1.5 ${FONT};color:${C.soft}">${friends} of ${next.at} friends. ${left} more unlocks ${esc(next.plan)}.</p>` : '';
  return {
    subject: `Mission complete: ${reward} more designs for you`,
    html: layout({
      preheader: `A friend you invited built their first design. You got ${reward} more designs.`,
      title: ['Mission complete,', `+${reward} designs`],
      lead: `A friend you invited built their first design. ${reward} more designs are in your account.`,
      body: dots,
      cta: ['Invite another friend', `${SITE}/account/invite`],
      why: 'A friend joined RECODE with your link.',
    }),
    text: plain([`Mission complete: +${reward} designs.`, 'A friend you invited built their first design.', next && `${friends} of ${next.at} friends. ${left} more unlocks ${next.plan}.`, `Invite another: ${SITE}/account/invite`]),
  };
}

// Builds that failed because of us (a busy server), one email per person.
// builds: [{ site, name }]: name is the design made when it was started again, or null if that failed too.
export function sorry({ builds }) {
  const done = builds.filter(b => b.name), one = builds.length === 1 ? builds[0] : null;
  const names = list => list.map(b => `<span style="color:${C.ink}">${esc(b.site)}</span>`).join(', ');
  const lead = done.length === builds.length
    ? `Our server was too busy earlier, so your copy of ${names(builds)} stopped. We fixed it and built ${one ? 'it' : 'them'} again for you.`
    : done.length
      ? `Our server was too busy earlier, so some of your copies stopped. We built ${names(done)} again for you. ${names(builds.filter(b => !b.name))} did not work on the second try either.`
      : `Our server was too busy earlier, so your copy of ${names(builds)} stopped. We tried again, and it did not work this time either.`;
  return {
    subject: done.length ? `Sorry about that: ${done.length === 1 ? done[0].site + ' is' : 'your designs are'} ready now` : `Sorry, ${builds[0].site} did not work`,
    html: layout({
      preheader: done.length ? 'Our server was too busy earlier. We built it again for you.' : 'Our server was too busy earlier, and the second try did not work either.',
      title: ['Sorry about', one ? 'your build' : 'your builds'],
      lead,
      two: done.length === 1 ? [['Open in studio', studio(done[0].name)], ['Preview', preview(done[0].name)]] : null,
      cta: done.length > 1 ? ['Open my designs', `${SITE}/account/designs`] : done.length ? null : ['Try another page', `${SITE}/account`],
      note: 'The failed tries did not use any of your designs.',
      why: 'About a build on RECODE.',
    }),
    text: plain([lead.replace(/<[^>]+>/g, ''), done.length ? `Open: ${done.length === 1 ? studio(done[0].name) : SITE + '/account/designs'}` : `Try another page: ${SITE}/account`]),
  };
}
