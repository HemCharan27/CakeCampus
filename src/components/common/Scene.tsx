import React, { useEffect, useRef } from 'react';

// left %, top %, size in rem, colour, seconds for one float, how far it moves with the mouse and the scroll (nearer = more)
const PEARLS: [number, number, number, string, number, number][] = [
  [-3, 14, 11, 'berry', 11, 1], [88, 6, 8, 'cream', 9, .6], [93, 46, 13, 'choc', 13, 1.2], [4, 66, 7, 'cream', 8, .7],
  [48, 88, 9, 'pink', 12, .9], [70, 74, 4, 'berry', 7, .5], [27, 30, 3.5, 'choc', 8, .4], [60, 20, 5, 'pink', 10, .5], [16, 92, 5, 'berry', 9, .6]
];

/** The moving background the glass sits on, and the tilt of every `.tilt` block under the mouse. Both stand still for people who ask for less motion. */
export const Scene: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let tilted: HTMLElement | null = null;
    const turn = (rx: number, ry: number) => { tilted?.style.setProperty('--rx', `${rx}deg`); tilted?.style.setProperty('--ry', `${ry}deg`); };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || still.matches) return;
      ref.current?.style.setProperty('--x', String(e.clientX / window.innerWidth - .5));
      ref.current?.style.setProperty('--y', String(e.clientY / window.innerHeight - .5));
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
  return (
    <div ref={ref} aria-hidden className="scene">
      {PEARLS.map(([left, top, size, colour, seconds, depth], i) => (
        <span key={i} className={i > 4 ? 'max-md:hidden' : ''} style={{ left: `${left}%`, top: `${top}%`, '--depth': depth } as React.CSSProperties}>
          <i className={`pearl pearl-${colour}`} style={{ width: `${size}rem`, animationDuration: `${seconds}s`, animationDelay: `${-i * 1.7}s` }} />
        </span>
      ))}
    </div>
  );
};
