import { useEffect, useState } from 'react';
import { orderDeadline } from '../../config';

/** The time left to order, kept moving while the page is open, and a heading that stays true after 6 PM */
export function useDeadline() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(n => n + 1), 15_000);
    return () => clearInterval(timer);
  }, []);
  const deadline = orderDeadline();
  const isTomorrow = deadline.pickupDay === 'tomorrow';
  return {
    ...deadline,
    onPickupDay: isTomorrow ? 'tomorrow' : `on ${deadline.pickupDay}`,
    headline: isTomorrow ? 'Order today, celebrate tomorrow' : `Order now, celebrate on ${deadline.pickupDay}`
  };
}
