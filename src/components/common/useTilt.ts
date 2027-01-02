import { useEffect } from 'react';

/** Turns every `.tilt` block towards the mouse. It does nothing for people who ask for less motion. */
export const useTilt = () => {
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let tilted: HTMLElement | null = null;
    const turn = (rx: number, ry: number) => { tilted?.style.setProperty('--rx', `${rx}deg`); tilted?.style.setProperty('--ry', `${ry}deg`); };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || still.matches) return;
      const block = (e.target as Element).closest?.<HTMLElement>('dialog, .tilt');
      const next = block?.matches('.tilt') ? block : null;
      if (next !== tilted) { turn(0, 0); tilted = next; }
      if (!next) return;
      const box = next.getBoundingClientRect();
      const most = box.width > 700 ? 4 : 9; // degrees: a wide block moves a lot at its edges
      turn(((e.clientY - box.top) / box.height - .5) * -most, ((e.clientX - box.left) / box.width - .5) * most);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);
};
