import { useState } from 'react';

// Animations play by default here. The button in the header stops them and the choice is remembered.
const isOn = () => localStorage.getItem('recode-motion') !== 'off';
const apply = on => { document.documentElement.classList.toggle('motion-on', on); document.documentElement.classList.toggle('motion-off', !on); };
apply(isOn());

export function useMotionChoice() {
  const [moving, setMoving] = useState(isOn);
  const toggle = () => { localStorage.setItem('recode-motion', moving ? 'off' : 'on'); apply(!moving); setMoving(!moving); };
  return { moving, toggle };
}
