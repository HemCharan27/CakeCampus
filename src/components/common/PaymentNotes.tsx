import React from 'react';
import { useApp } from '../../context/AppContext';

const amber = 'p-4 rounded-2xl bg-amber-50 text-amber-950';

/** Shown while Razorpay's test keys are in use, or on an order that was paid with them */
export const TestPaymentNote: React.FC<{ show?: boolean }> = ({ show }) => {
  const { payments } = useApp();
  return (show ?? payments === 'test') ? <p className={amber}><strong>Test payment.</strong> No real money is taken and no cake will be made.</p> : null;
};

/** Shown in place of the Checkout and Pay buttons until Razorpay is connected */
export const OrderingPaused: React.FC = () =>
  <p role="status" className={amber}><strong>Online payment is being set up.</strong> You can order here soon. Your cart is saved on this device.</p>;
