import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Check, ChevronDown, MapPin, RefreshCw } from 'lucide-react';
import { DateTime } from 'luxon';
import { PageHead } from '../common/PageHead';
import { TestPaymentNote } from '../common/PaymentNotes';
import { CanonicalOrderStatus, OrderData } from '../../types';
import { CHARGE_LABEL, formatPrice, orderDeadline, SUPPORT } from '../../config';

const STATUS_STEPS: { key: CanonicalOrderStatus; label: string; desc: string }[] = [
  { key: 'PAYMENT_PENDING', label: 'Order placed', desc: 'Pay online to confirm your order.' },
  { key: 'PAYMENT_SUBMITTED', label: 'Checking your payment', desc: 'We’re checking the payment you sent. Please don’t pay again.' },
  { key: 'PAID_VERIFIED', label: 'Payment confirmed', desc: 'Your order is booked with the baker.' },
  { key: 'PREPARING', label: 'Being made', desc: 'The baker is preparing your order.' },
  { key: 'READY_FOR_PICKUP', label: 'Ready to collect', desc: 'Your order is waiting at the pickup point.' },
  { key: 'COMPLETED', label: 'Collected', desc: 'Enjoy!' },
];

export const STATUS_LABELS = {
  ...Object.fromEntries(STATUS_STEPS.map(s => [s.key, s.label])),
  PAYMENT_PENDING: 'Payment needed', PAYMENT_REJECTED: 'Payment problem', CANCELLED: 'Cancelled'
} as Record<CanonicalOrderStatus, string>;

const missingOrder = 'Missing an older order? Sign out and continue with Google using the same email, or contact us.';

const isoDay = (date: string) => new Date(date).toISOString().split('T')[0];
const callUs = <a href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`} className="font-semibold underline underline-offset-4 whitespace-nowrap">{SUPPORT.phone}</a>;
export const pickupDay = (date: string) => DateTime.fromISO(isoDay(date)).toFormat('ccc, d LLL');

export const OrderTrackScreen: React.FC = () => {
  const { 
    setCurrentScreen,
    customerToken,
    customerOrders,
    ordersError,
    fetchCustomerOrders,
    setIsAuthModalOpen,
    setAuthModalMode,
    trackingOrderId,
    openPayment
  } = useApp();

  const [isLoading, setIsLoading] = useState(Boolean(customerToken));
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(trackingOrderId || null);

  // Fetch fresh orders on component mount
  useEffect(() => {
    if (customerToken) refresh();
  }, [customerToken]);

  // Default to selecting trackingOrderId or the first order if none selected
  useEffect(() => {
    if (trackingOrderId) {
      setSelectedOrderId(trackingOrderId);
    } else if (!selectedOrderId && customerOrders.length > 0) {
      setSelectedOrderId(customerOrders[0].orderId);
    }
  }, [customerOrders, trackingOrderId]);

  const refresh = () => {
    setIsLoading(true);
    fetchCustomerOrders().finally(() => setIsLoading(false));
  };

  const head = <PageHead title="My orders" onBack={() => setCurrentScreen('home')} backLabel="Back to home">
    {customerToken && <button onClick={refresh} className="min-h-11 px-2 -mr-2 font-semibold text-berry inline-flex items-center gap-1.5"><RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />Refresh</button>}
  </PageHead>;
  const message = (title: string, text: string, button: string, onClick: () => void) => (
    <>
      {head}
      <div className="panel max-w-xl mx-2.5 sm:mx-auto mt-4 mb-40 md:mb-16 py-14 px-5 text-center space-y-4">
        <p className="font-serif text-3xl">{title}</p>
        <p className="text-muted">{text}</p>
        <button onClick={onClick} className="btn-primary">{button}</button>
      </div>
    </>
  );

  if (!customerToken) return message('Sign in to see your orders', 'Your orders are saved with your account.', 'Sign in', () => {
    setAuthModalMode('login');
    setIsAuthModalOpen(true);
  });
  if (customerOrders.length === 0 && isLoading) return <>{head}<p role="status" className="py-14 text-center text-muted">Loading your orders…</p></>;
  if (customerOrders.length === 0 && ordersError) return (
    <>
      {head}
      <div role="alert" className="panel max-w-xl mx-2.5 sm:mx-auto mt-4 py-14 px-5 text-center space-y-4">
        <p className="text-xl font-bold">We couldn’t load your orders</p>
        <p className="text-muted">Your orders are safe. Check your connection and try again.</p>
        <button onClick={refresh} className="btn-line">Try again</button>
      </div>
    </>
  );
  if (customerOrders.length === 0) return message('No orders yet', `When you place an order, you can follow it here. ${missingOrder}`, 'See the menu', () => setCurrentScreen('catalog'));

  const timeline = (order: OrderData) => {
    const current = STATUS_STEPS.findIndex(s => s.key === order.status);
    return (
      <ol>
        {STATUS_STEPS.map((step, i) => {
          const done = i < current || order.status === 'COMPLETED';
          const isCurrent = i === current;
          const last = i === STATUS_STEPS.length - 1;
          return (
            <li key={step.key} aria-current={isCurrent ? 'step' : undefined} className="flex gap-3">
              <span className="flex flex-col items-center">
                <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${done ? 'bg-emerald-700 border-emerald-700 text-white' : isCurrent ? 'border-berry' : 'border-ink/30'}`}>
                  {done ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : isCurrent && <span className="w-2.5 h-2.5 rounded-full bg-berry" />}
                </span>
                {!last && <span className={`w-0.5 grow min-h-4 ${done ? 'bg-emerald-700' : 'bg-line'}`} />}
              </span>
              <div className={last ? '' : 'pb-3'}>
                <p className={isCurrent ? 'font-bold' : done ? '' : 'text-muted'}>{step.label}{done && <span className="sr-only"> (done)</span>}</p>
                {isCurrent && <p className="text-sm text-muted">{step.desc}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    );
  };

  return (
    <div className="min-h-dvh md:min-h-0">
      {head}
      <div className="max-w-3xl md:max-w-7xl mx-auto px-2.5 sm:px-8 pt-2 pb-40 md:py-6 space-y-4">
        {ordersError && !isLoading && (
          <div role="alert" className="notice-error flex items-center justify-between gap-3">We couldn’t refresh your orders, so this may be out of date.<button onClick={refresh} className="min-h-11 font-bold underline underline-offset-4 whitespace-nowrap">Try again</button></div>
        )}
        {customerOrders.map(order => {
          const isOpen = selectedOrderId === order.orderId;
          const isProblem = order.status === 'CANCELLED' || order.status === 'PAYMENT_REJECTED';
          const needsPayment = order.status === 'PAYMENT_PENDING';
          // Payment closes at 6 PM the day before
          const isClosed = needsPayment && isoDay(order.pickupDate) < orderDeadline().earliestPickup;
          return (
            <section key={order.orderId} className="panel tilt">
              <button onClick={() => setSelectedOrderId(isOpen ? null : order.orderId)} aria-expanded={isOpen} className="w-full p-5 text-left flex items-start gap-3 rounded-3xl">
                <span className="flex-1 min-w-0">
                  <span className={`block font-serif text-2xl leading-tight ${isProblem || needsPayment ? 'text-berry' : order.status === 'COMPLETED' ? '' : 'text-emerald-800'}`}>{STATUS_LABELS[order.status]}</span>
                  <span className="block mt-1.5">{order.items.map(i => `${i.qty} × ${i.cakeNameSnapshot}`).join(', ')}</span>
                  <span className="block text-sm text-muted mt-0.5">Collect {pickupDay(order.pickupDate)}</span>
                </span>
                <span className="font-bold">{formatPrice(order.totalAmount)}</span>
                <ChevronDown className={`w-5 h-5 mt-0.5 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="px-5 pb-5 grid md:grid-cols-2 gap-5 md:gap-10">
                  <div className="space-y-4 border-t border-line pt-4">
                    <TestPaymentNote show={Boolean(order.payment?.test)} />
                    {isProblem ? (
                      order.status === 'CANCELLED'
                        ? <p className="notice-error">This order was cancelled. {order.payment?.verificationStatus === 'VERIFIED' ? <>You paid for it, so call us on {callUs} about your money.</> : 'Contact us if you have a question about it.'}</p>
                        : <p className="p-4 rounded-2xl bg-amber-50 text-amber-950"><strong>We couldn’t confirm your payment.</strong> {order.payment?.rejectionReason}<span className="block mt-1">If the money has left your account, don’t pay again. Call us on {callUs}.</span></p>
                    ) : !isClosed && timeline(order)}
                    {needsPayment && <>
                      {isClosed && <p className="p-4 rounded-2xl bg-amber-50 text-amber-950"><strong>Ordering for this day has closed, so you can’t pay for this order any more.</strong> If you already paid, check your payment or call us on {callUs}.</p>}
                      {!isClosed && order.payment?.upiId && <p className="p-4 rounded-2xl bg-amber-50 text-amber-950"><strong>Already paid by UPI?</strong> Don’t pay again. Call us on {callUs}.</p>}
                      <button onClick={() => openPayment(order.orderId)} className={`w-full ${isClosed ? 'btn-line' : 'btn-primary'}`}>{isClosed ? 'Check my payment' : `Pay ${formatPrice(order.totalAmount)}`}</button>
                    </>}
                  </div>

                  <div className="space-y-4 border-t border-line pt-4">
                    <p className="flex gap-3"><MapPin className="w-5 h-5 text-berry shrink-0 mt-0.5" /><span><span className="font-semibold">{order.pickupPoint}</span><span className="block text-sm text-muted">{[order.college, pickupDay(order.pickupDate)].filter(Boolean).join(', ')}</span></span></p>
                    <ul className="space-y-2.5">
                      {order.items.map((item, idx) => (
                        <li key={idx} className="flex justify-between gap-4">
                          <span>{item.qty} × {item.cakeNameSnapshot}<span className="block text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</span></span>
                          <span>{formatPrice(item.lineTotal)}</span>
                        </li>
                      ))}
                      <li className="flex justify-between text-muted"><span>{CHARGE_LABEL}</span><span>{formatPrice(order.deliveryCharge)}</span></li>
                      <li className="flex justify-between font-bold border-t border-line pt-2.5"><span>Total</span><span>{formatPrice(order.totalAmount)}</span></li>
                    </ul>
                    <dl className="text-sm text-muted space-y-1">
                      {([['Order ID', order.orderId], ['Name', `${order.customer.name} (${order.customer.rollNumber})`], ['Message on the cake', order.cakeMessage], ['Payment reference', order.payment?.utr]] as const).map(([term, text]) => text && (
                        <div key={term} className="flex gap-2"><dt className="shrink-0">{term}:</dt><dd className="text-ink font-medium wrap-anywhere">{text}</dd></div>
                      ))}
                    </dl>
                  </div>
                </div>
              )}
            </section>
          );
        })}
        <p className="panel px-5 py-3 text-sm text-muted">{missingOrder}</p>
      </div>
    </div>
  );
};
