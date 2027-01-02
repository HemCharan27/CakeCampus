import React from 'react';

// The sides, from the plate up: how far each layer reaches down, as a share of the cake's height
const LAYERS = [['#7c3a2a', 1], ['#fff3ea', .7], ['#c8324a', .6], ['#fff3ea', .36], ['#7c3a2a', .26]] as const;
// Chocolate running over the edge: the angle around the front of the cake, and the length
const DRIPS = [[8, 9], [24, 5], [40, 12], [57, 7], [74, 14], [92, 6], [108, 11], [125, 5], [141, 13], [158, 7], [172, 10]];

/** A cake seen from above and in front, with the customer's words iced on top. Only decoration: the field beside it says the same. */
export const Cake3D: React.FC<{ message: string }> = ({ message }) => (
  <div aria-hidden className="cake3d">
    <div className="cake3d-shadow" />
    <div className="cake3d-body">
      <div className="cake3d-plate" />
      {LAYERS.map(([colour, reach]) => <div key={reach} className="cake3d-side" style={{ background: colour, height: `calc(31cqw + 27cqw * ${reach})` }} />)}
      <div className="cake3d-side cake3d-shade" />
      {DRIPS.map(([angle, length]) => {
        const a = angle * Math.PI / 180;
        return <i key={angle} className="cake3d-drip" style={{ left: `${50 - 40.3 * Math.cos(a)}cqw`, top: `${27.5 + 26.6 * Math.sin(a)}cqw`, height: `${length + 4}cqw` }} />;
      })}
      <div className="cake3d-top"><p style={{ fontSize: message.length > 24 ? '7.4cqw' : message.length > 12 ? '10cqw' : '13cqw' }}>{message}</p></div>
      {Array.from({ length: 16 }, (_, i) => <i key={i} className={`cake3d-pearl pearl ${i % 2 ? 'pearl-cream' : 'pearl-berry'}`} style={{ '--at': `${i * 6.25}%` } as React.CSSProperties} />)}
    </div>
  </div>
);
