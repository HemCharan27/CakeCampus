import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import confetti from 'canvas-confetti';
import { Copy, Check } from 'lucide-react';
import { DateTime } from 'luxon';
import { SUPPORT } from '../../config';

export const SuccessScreen: React.FC = () => {
  const { lastCreatedOrder, setCurrentScreen, setTrackingOrderId, setTrackingPhoneOrEmail } = useApp();

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      confetti({ particleCount: 100, spread: 80, origin: { y: 0.55 }, colors: ['#b01e33', '#f6e6df', '#3a221c', '#d9a441'] });
    } catch { /* ignore */ }
  }, []);

  if (!lastCreatedOrder) {
    return (
      <div className="page text-center space-y-6">
        <p className="font-serif text-3xl">No recent order found</p>
        <button onClick={() => setCurrentScreen('home')} className="btn-primary">Back to home</button>
      </div>
    );
  }

  const pickupDate = DateTime.fromISO(new Date(lastCreatedOrder.pickupDate).toISOString().split('T')[0]).toFormat('cccc, d LLLL');

  const handleTrack = () => {
    setTrackingOrderId(lastCreatedOrder.orderId);
    setTrackingPhoneOrEmail(lastCreatedOrder.customer.phone || lastCreatedOrder.customer.email);
    setCurrentScreen('track');
  };

  const copyOrderId = () => {
    navigator.clipboard.writeText(lastCreatedOrder.orderId);
    setCopied(true);
  };

  return (
    <div className="page max-w-3xl! space-y-10">
      <div className="space-y-4">
        <h1 className="page-title">Your order is in, {lastCreatedOrder.customer.name.split(' ')[0]}</h1>
        <p className="text-lg text-muted">{lastCreatedOrder.status === 'PAID_VERIFIED'
          ? 'We’ve received your payment and your order is confirmed. You can follow it in My orders.'
          : 'We’re checking your payment and will confirm your order soon. You can follow it in My orders.'}</p>
      </div>

      <div className="bg-ink text-white rounded-2xl p-6 sm:p-9 grid sm:grid-cols-2 gap-8">
        <div>
          <p className="text-white/70">Order ID</p>
          <p className="font-serif text-4xl mt-1">{lastCreatedOrder.orderId}</p>
          <button onClick={copyOrderId} className="mt-3 inline-flex items-center gap-2 min-h-11 underline underline-offset-4">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div>
          <p className="text-white/70">Collect on</p>
          <p className="font-serif text-2xl mt-1">{pickupDate}</p>
          <p className="mt-2 text-white/80">{SUPPORT.pickupHours}<br />{lastCreatedOrder.pickupPoint || 'CakeCampus Point'}{lastCreatedOrder.college && `, ${lastCreatedOrder.college}`}</p>
        </div>
        <p className="sm:col-span-2 border-t border-white/20 pt-5 text-white/80">Bring your order ID or roll number ({lastCreatedOrder.customer.rollNumber}) to the counter.</p>
      </div>

      <div>
        <h2 className="font-serif text-2xl mb-3">What you ordered</h2>
        <ul className="divide-y divide-line border-y border-line">
          {lastCreatedOrder.items.map((item, idx) => (
            <li key={idx} className="py-4 flex justify-between gap-4">
              <div>
                <p className="font-semibold">{item.qty} × {item.cakeNameSnapshot}</p>
                <p className="text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</p>
              </div>
              <span className="font-semibold">₹{item.lineTotal}</span>
            </li>
          ))}
          <li className="py-4 flex justify-between text-muted"><span>Campus delivery</span><span>₹{lastCreatedOrder.deliveryCharge}</span></li>
          <li className="py-4 flex justify-between text-xl font-semibold"><span>Total</span><span>₹{lastCreatedOrder.totalAmount}</span></li>
        </ul>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button onClick={handleTrack} className="btn-primary">Track this order</button>
        <button onClick={() => setCurrentScreen('catalog')} className="btn-line">Order another cake</button>
      </div>
    </div>
  );
};
