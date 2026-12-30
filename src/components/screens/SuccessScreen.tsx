import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import confetti from 'canvas-confetti';
import { Copy, Check, MapPin, CalendarDays } from 'lucide-react';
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
        <p className="text-xl font-bold">No recent order found</p>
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

  const isPaid = lastCreatedOrder.status === 'PAID_VERIFIED';

  return (
    <div className="max-w-xl mx-auto px-4 pt-8 pb-28 md:pb-12 space-y-5">
      <div className="text-center">
        <span className="mx-auto w-16 h-16 rounded-full bg-emerald-700 text-white flex items-center justify-center"><Check className="w-9 h-9" strokeWidth={3} /></span>
        <h1 className="font-serif text-3xl md:text-4xl mt-4">Your order is in, {lastCreatedOrder.customer.name.split(' ')[0]}</h1>
        <p className="text-muted mt-2">{isPaid
          ? 'We’ve received your payment and your order is confirmed.'
          : 'We’re checking your payment and will confirm your order soon.'}</p>
      </div>

      <section className="rounded-2xl bg-ink text-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p><span className="block text-sm text-white/80">Order ID</span><span className="text-2xl font-bold">{lastCreatedOrder.orderId}</span></p>
          <button onClick={copyOrderId} className="min-h-11 px-4 rounded-xl border border-white/40 font-semibold inline-flex items-center gap-2 hover:bg-white/10 focus-visible:outline-white!">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className="flex gap-3"><CalendarDays className="w-5 h-5 shrink-0 mt-0.5" /><span>{pickupDate}<span className="block text-sm text-white/80">{SUPPORT.pickupHours}</span></span></p>
        <p className="flex gap-3"><MapPin className="w-5 h-5 shrink-0 mt-0.5" /><span>{lastCreatedOrder.pickupPoint || 'CakeCampus Point'}<span className="block text-sm text-white/80">{lastCreatedOrder.college}</span></span></p>
        <p className="border-t border-white/20 pt-3 text-sm text-white/90">Bring your order ID or roll number ({lastCreatedOrder.customer.rollNumber}) to the counter.</p>
      </section>

      <section className="panel p-4">
        <h2 className="font-bold">What you ordered</h2>
        <ul className="divide-y divide-line">
          {lastCreatedOrder.items.map((item, idx) => (
            <li key={idx} className="py-3 flex justify-between gap-4">
              <div>
                <p className="font-semibold">{item.qty} × {item.cakeNameSnapshot}</p>
                <p className="text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</p>
              </div>
              <span className="font-semibold">₹{item.lineTotal}</span>
            </li>
          ))}
          <li className="py-3 flex justify-between text-muted"><span>Campus delivery</span><span>₹{lastCreatedOrder.deliveryCharge}</span></li>
          <li className="pt-3 flex justify-between text-lg font-bold"><span>Total</span><span>₹{lastCreatedOrder.totalAmount}</span></li>
        </ul>
      </section>

      <div className="grid sm:grid-cols-2 gap-3">
        <button onClick={handleTrack} className="btn-primary">Track this order</button>
        <button onClick={() => setCurrentScreen('catalog')} className="btn-line">Back to the menu</button>
      </div>
    </div>
  );
};
