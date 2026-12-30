import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Check, ChevronDown, Loader2, MapPin, RefreshCw } from 'lucide-react';
import { DateTime } from 'luxon';
import { PageHead } from '../common/PageHead';
import { CanonicalOrderStatus, OrderData } from '../../types';
import { API_BASE } from '../../config';

const STATUS_STEPS: { key: CanonicalOrderStatus; label: string; desc: string }[] = [
  { key: 'PAYMENT_PENDING', label: 'Order placed', desc: 'Pay by UPI and send us the reference number and screenshot.' },
  { key: 'PAYMENT_SUBMITTED', label: 'Checking your payment', desc: 'We have your payment details and are checking them.' },
  { key: 'PAID_VERIFIED', label: 'Payment confirmed', desc: 'Your order is booked with the baker.' },
  { key: 'PREPARING', label: 'Being made', desc: 'The baker is preparing your order.' },
  { key: 'READY_FOR_PICKUP', label: 'Ready to collect', desc: 'Your order is waiting at the pickup point.' },
  { key: 'COMPLETED', label: 'Collected', desc: 'Enjoy!' },
];

export const STATUS_LABELS = {
  ...Object.fromEntries(STATUS_STEPS.map(s => [s.key, s.label])),
  PAYMENT_PENDING: 'Payment needed', PAYMENT_REJECTED: 'Payment problem', CANCELLED: 'Cancelled'
} as Record<CanonicalOrderStatus, string>;

const pickupDay = (date: string) => DateTime.fromISO(new Date(date).toISOString().split('T')[0]).toFormat('ccc, d LLL');

export const OrderTrackScreen: React.FC = () => {
  const { 
    setCurrentScreen,
    customerUser,
    customerOrders,
    fetchCustomerOrders,
    setIsAuthModalOpen,
    setAuthModalMode,
    trackingOrderId,
    setTrackingOrderId,
    setResumePayment
  } = useApp();

  const [isLoading, setIsLoading] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(trackingOrderId || null);

  // Fetch fresh orders on component mount
  useEffect(() => {
    if (customerUser) {
      setIsLoading(true);
      fetchCustomerOrders().finally(() => setIsLoading(false));
    }
  }, [customerUser?.id]);

  // Default to selecting trackingOrderId or the first order if none selected
  useEffect(() => {
    if (trackingOrderId) {
      setSelectedOrderId(trackingOrderId);
    } else if (!selectedOrderId && customerOrders.length > 0) {
      setSelectedOrderId(customerOrders[0].orderId);
    }
  }, [customerOrders, trackingOrderId]);

  const [payError, setPayError] = useState<{ orderId: string; message: string } | null>(null);
  const [isOpeningPayment, setIsOpeningPayment] = useState(false);

  const handlePay = async (order: OrderData) => {
    setPayError(null);
    setIsOpeningPayment(true);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.orderId}/payment`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open payment. Please try again.');
      setTrackingOrderId(order.orderId); // so coming back shows this order
      setResumePayment({ ...data, order });
      setCurrentScreen('checkout');
    } catch (err: any) {
      setPayError({ orderId: order.orderId, message: err.message });
      setIsOpeningPayment(false);
    }
  };

  const refresh = () => {
    setIsLoading(true);
    fetchCustomerOrders().finally(() => setIsLoading(false));
  };

  const head = <PageHead title="My orders" onBack={() => setCurrentScreen('home')} backLabel="Back to home">
    {customerUser && <button onClick={refresh} className="min-h-11 px-2 -mr-2 font-semibold text-berry inline-flex items-center gap-1.5"><RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />Refresh</button>}
  </PageHead>;
  const message = (title: string, text: string, button: string, onClick: () => void) => (
    <>
      {head}
      <div className="page py-20! text-center space-y-4">
        <p className="font-serif text-3xl">{title}</p>
        <p className="text-muted">{text}</p>
        <button onClick={onClick} className="btn-primary">{button}</button>
      </div>
    </>
  );

  if (!customerUser) return message('Sign in to see your orders', 'Your orders are saved with your account.', 'Sign in', () => {
    setAuthModalMode('login');
    setIsAuthModalOpen(true);
  });
  if (!isLoading && customerOrders.length === 0) return message('No orders yet', 'When you place an order, you can follow it here.', 'See the menu', () => setCurrentScreen('catalog'));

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
      <div className="max-w-3xl md:max-w-7xl mx-auto px-5 sm:px-8 pt-2 pb-40 md:py-10 space-y-4">
        {customerOrders.map(order => {
          const isOpen = selectedOrderId === order.orderId;
          const isProblem = order.status === 'CANCELLED' || order.status === 'PAYMENT_REJECTED';
          const needsPayment = order.status === 'PAYMENT_PENDING' || order.status === 'PAYMENT_REJECTED';
          return (
            <section key={order.orderId} className="panel">
              <button onClick={() => setSelectedOrderId(isOpen ? null : order.orderId)} aria-expanded={isOpen} className="w-full p-5 text-left flex items-start gap-3 rounded-3xl">
                <span className="flex-1 min-w-0">
                  <span className={`block font-serif text-2xl leading-tight ${isProblem || needsPayment ? 'text-berry' : order.status === 'COMPLETED' ? '' : 'text-emerald-800'}`}>{STATUS_LABELS[order.status]}</span>
                  <span className="block mt-1.5">{order.items.map(i => `${i.qty} × ${i.cakeNameSnapshot}`).join(', ')}</span>
                  <span className="block text-sm text-muted mt-0.5">Collect {pickupDay(order.pickupDate)}</span>
                </span>
                <span className="font-bold">₹{order.totalAmount}</span>
                <ChevronDown className={`w-5 h-5 mt-0.5 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="px-5 pb-5 grid md:grid-cols-2 gap-5 md:gap-10">
                  <div className="space-y-4 border-t border-line pt-4">
                    {isProblem ? (
                      <div className="notice-error">{order.status === 'CANCELLED'
                        ? 'This order was cancelled. Contact us if you have a question about it.'
                        : <><p className="font-semibold">{order.payment?.rejectionReason || 'We could not match your payment.'}</p><p className="mt-1">Send the correct details below. If the money has already left your account, don’t pay again.</p></>}</div>
                    ) : timeline(order)}
                    {needsPayment && (
                      <div className="space-y-2">
                        <button onClick={() => handlePay(order)} disabled={isOpeningPayment} className="btn-primary w-full">
                          {isOpeningPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                          {order.status === 'PAYMENT_PENDING' ? `Pay ₹${order.totalAmount}` : 'Send payment details again'}
                        </button>
                        {payError?.orderId === order.orderId && <p role="alert" className="notice-error">{payError.message}</p>}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 border-t border-line pt-4">
                    <p className="flex gap-3"><MapPin className="w-5 h-5 text-berry shrink-0 mt-0.5" /><span><span className="font-semibold">{order.pickupPoint}</span><span className="block text-sm text-muted">{[order.college, pickupDay(order.pickupDate)].filter(Boolean).join(', ')}</span></span></p>
                    <ul className="space-y-2.5">
                      {order.items.map((item, idx) => (
                        <li key={idx} className="flex justify-between gap-4">
                          <span>{item.qty} × {item.cakeNameSnapshot}<span className="block text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</span></span>
                          <span>₹{item.lineTotal}</span>
                        </li>
                      ))}
                      <li className="flex justify-between text-muted"><span>Campus delivery</span><span>₹{order.deliveryCharge}</span></li>
                      <li className="flex justify-between font-bold border-t border-line pt-2.5"><span>Total</span><span>₹{order.totalAmount}</span></li>
                    </ul>
                    <dl className="text-sm text-muted space-y-1">
                      {([['Order ID', order.orderId], ['Name', `${order.customer.name} (${order.customer.rollNumber})`], ['Message', order.cakeMessage], ['UPI reference', order.payment?.utr]] as const).map(([term, text]) => text && (
                        <div key={term} className="flex gap-2"><dt>{term}:</dt><dd className="text-ink font-medium wrap-anywhere">{text}</dd></div>
                      ))}
                    </dl>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
