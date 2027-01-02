import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import confetti from 'canvas-confetti';
import { Copy, Check, MapPin, CalendarDays, MessageSquareText } from 'lucide-react';
import { DateTime } from 'luxon';
import { TestPaymentNote } from '../common/PaymentNotes';
import { CHARGE_LABEL, formatPrice, SUPPORT } from '../../config';

export const SuccessScreen: React.FC = () => {
  const { lastCreatedOrder, setCurrentScreen, setTrackingOrderId } = useApp();

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!lastCreatedOrder) return;
    try {
      confetti({ disableForReducedMotion: true, particleCount: 100, spread: 80, origin: { y: 0.55 }, colors: ['#b01e33', '#f6e6df', '#3a221c', '#d9a441'] });
    } catch { /* ignore */ }
  }, []);

  if (!lastCreatedOrder) {
    return (
      <div className="panel max-w-xl mx-2.5 sm:mx-auto my-6 py-14 px-5 text-center space-y-6">
        <p className="text-xl font-bold">No recent order found</p>
        <button onClick={() => setCurrentScreen('home')} className="btn-primary">Back to home</button>
      </div>
    );
  }

  const pickupDate = DateTime.fromISO(new Date(lastCreatedOrder.pickupDate).toISOString().split('T')[0]).toFormat('cccc, d LLLL');

  const handleTrack = () => {
    setTrackingOrderId(lastCreatedOrder.orderId);
    setCurrentScreen('track');
  };

  const copyOrderId = () => {
    navigator.clipboard?.writeText(lastCreatedOrder.orderId).then(() => setCopied(true), () => undefined);
  };

  const isPaid = lastCreatedOrder.status === 'PAID_VERIFIED';

  return (
    <div className="max-w-xl mx-auto px-2.5 sm:px-5 pt-4 md:pt-8 pb-40 md:pb-12 space-y-4">
      <div className="panel tilt px-5 py-8 text-center">
        <span className="mx-auto w-16 h-16 rounded-full bg-emerald-700 text-white flex items-center justify-center"><Check className="w-9 h-9" strokeWidth={3} /></span>
        <h1 className="font-serif text-4xl md:text-5xl leading-tight mt-5">{isPaid ? 'Order confirmed' : 'Your order is in'}</h1>
        <p className="text-muted mt-2">{isPaid
          ? `Thank you, ${lastCreatedOrder.customer.name.split(' ')[0]}. We’ve received your payment.`
          : 'We’re checking your payment and will confirm your order soon.'}</p>
      </div>
      <TestPaymentNote show={Boolean(lastCreatedOrder.payment?.test)} />
      {lastCreatedOrder.payment?.late && <p className="p-4 rounded-2xl bg-amber-50 text-amber-950"><strong>Your payment reached us after the 6 PM cutoff.</strong> Call us on <a href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`} className="font-semibold underline underline-offset-4">{SUPPORT.phone}</a> to check your pickup day.</p>}

      <section className="panel tilt p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p><span className="block text-sm text-cocoa">Order ID</span><span className="font-serif text-3xl">{lastCreatedOrder.orderId}</span></p>
          <button onClick={copyOrderId} className="min-h-11 px-4 rounded-full glass font-semibold inline-flex items-center gap-2">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className="flex gap-3"><CalendarDays className="w-5 h-5 shrink-0 mt-0.5" /><span>{pickupDate}<span className="block text-sm text-cocoa">{SUPPORT.pickupHours}</span></span></p>
        <p className="flex gap-3"><MapPin className="w-5 h-5 shrink-0 mt-0.5" /><span>{lastCreatedOrder.pickupPoint || 'CakeCampus Point'}<span className="block text-sm text-cocoa">{lastCreatedOrder.college}</span></span></p>
        {lastCreatedOrder.cakeMessage && <p className="flex gap-3"><MessageSquareText className="w-5 h-5 shrink-0 mt-0.5" /><span className="min-w-0 wrap-anywhere">{lastCreatedOrder.cakeMessage}<span className="block text-sm text-cocoa">Your message on the cake</span></span></p>}
        <p className="border-t border-berry/15 pt-3 text-sm text-cocoa">Bring your order ID or roll number ({lastCreatedOrder.customer.rollNumber}) to the counter.</p>
      </section>

      <section className="panel p-6">
        <h2 className="font-serif text-2xl">What you ordered</h2>
        <ul className="divide-y divide-line">
          {lastCreatedOrder.items.map((item, idx) => (
            <li key={idx} className="py-3 flex justify-between gap-4">
              <div>
                <p className="font-semibold">{item.qty} × {item.cakeNameSnapshot}</p>
                <p className="text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</p>
              </div>
              <span className="font-semibold">{formatPrice(item.lineTotal)}</span>
            </li>
          ))}
          <li className="py-3 flex justify-between text-muted"><span>{CHARGE_LABEL}</span><span>{formatPrice(lastCreatedOrder.deliveryCharge)}</span></li>
          <li className="pt-3 flex justify-between text-lg font-bold"><span>Total</span><span>{formatPrice(lastCreatedOrder.totalAmount)}</span></li>
        </ul>
      </section>

      <div className="grid sm:grid-cols-2 gap-3">
        <button onClick={handleTrack} className="btn-primary">Track this order</button>
        <button onClick={() => setCurrentScreen('catalog')} className="btn-line">Back to the menu</button>
      </div>
    </div>
  );
};
