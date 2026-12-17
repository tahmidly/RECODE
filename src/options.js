// What a visitor can leave out of a build. Every part that is left out makes the build shorter.
//  motion   animations and transitions
//  effects  hover styles, and what the header does while scrolling
//  sizes    reading the page on wide, tablet and phone screens
//  check    comparing with the original, and the corrections that follow from it
export const PARTS = ['motion', 'effects', 'sizes', 'check'];
// These are separate steps, so they can still be skipped while the build is running.
export const STEPS = ['effects', 'sizes', 'check'];

export const readOptions = given => Object.fromEntries(PARTS.map(p => [p, given?.[p] !== false]));

const MOVING = /^(-webkit-)?(animation|transition)/;

// Takes the parts nobody asked for out of what was read from the page.
export function leaveOut(data, keep) {
  if (keep.motion && keep.effects) return;
  for (const n of Object.values(data.nodes)) for (const props of Object.values(n.entries)) {
    if (!keep.motion) still(props, data.keyframes);
    // Focus styles stay: people who use a keyboard need them.
    if (!keep.effects) for (const p in props) { props[p] = props[p].filter(x => !x.state || /focus/.test(x.state)); if (!props[p].length) delete props[p]; }
  }
  if (!keep.motion) {
    for (const props of Object.values(data.base)) for (const p in props) if (MOVING.test(p)) delete props[p];
    data.keyframes = {}; data.reducedMotion = {};
  }
}

// Many pages start invisible and fade in. Without the animation such a part has to look the way it ends.
function still(props, keyframes) {
  const stays = (props['animation-fill-mode'] || []).some(x => /forwards|both/.test(x.value));
  if (stays) for (const { value, cond, state, anc } of props['animation-name'] || []) for (const name of value.split(/,\s*/))
    for (const frame of keyframes[name] || []) if (frame.key.split(/,\s*/).some(k => k === '100%' || k === 'to'))
      for (const d of frame.decls) if (!MOVING.test(d.prop) && d.value) (props[d.prop] ||= []).push({ cond, state, anc, value: d.value });
  for (const p in props) if (MOVING.test(p)) delete props[p];
}
