import React, { useState, useEffect, useRef } from 'react';
import { CHECKOUT_KEY, readStored, useApp, writeStored } from '../../context/AppContext';
import { DateTime } from 'luxon';
import { AlertCircle, Loader2, MapPin } from 'lucide-react';
import { PageHead } from '../common/PageHead';
import { OrderingPaused, TestPaymentNote } from '../common/PaymentNotes';
import { LineChange } from './CartScreen';
import { api, CHARGE_LABEL, formatPrice, normalizePhone, orderDeadline, SUPPORT } from '../../config';

export const MESSAGE_LENGTH = 45;
// Counted as people see them, like the server does, so a joined emoji is one character and is never cut in half
export const firstCharacters = (text: string) => Array.from(new Intl.Segmenter().segment(text), s => s.segment).slice(0, MESSAGE_LENGTH).join('');

/** An error that scrolls itself into view, so it is seen wherever the customer is on the page */
const ErrorNote: React.FC<{ children: string }> = ({ children }) => {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'center' }); }, [children]); // braces: newer browsers return a promise here
  return <p ref={ref} role="alert" className="notice-error flex gap-2.5"><AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />{children}</p>;
};

let razorpayScript: Promise<void> | null = null;
/** Loads Razorpay's payment window, once. After a failure the next call tries again. */
const loadRazorpay = () => razorpayScript ??= new Promise<void>((resolve, reject) => {
  const script = document.createElement('script');
  const fail = () => {
    script.remove();
    razorpayScript = null;
    reject(new Error('The payment window could not load. Check your connection and try again.'));
  };
  const timer = window.setTimeout(fail, 20_000);
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.onload = () => { window.clearTimeout(timer); resolve(); };
  script.onerror = () => { window.clearTimeout(timer); fail(); };
  document.body.append(script);
});

const warning = 'p-4 rounded-2xl bg-amber-50 text-amber-950';
const callUs = <a href={`tel:${SUPPORT.phone.replace(/\s/g, '')}`} className="font-semibold underline underline-offset-4 whitespace-nowrap">{SUPPORT.phone}</a>;
// Opens beside this page, so nothing typed here is lost
const refundLine = <p className="text-sm text-muted text-center mt-2">Cancel before 6 PM the day before pickup for a <a href="/policies" target="_blank" className="font-semibold text-berry underline underline-offset-4">full refund</a>.</p>;
// Large text makes these buttons grow instead of spilling
const payButton = 'btn-primary w-full min-h-14! px-[24px]! py-2 flex-wrap';

const DetailsStep: React.FC = () => {
  const { cart, cakes, deliveryCharge, grandTotal, setCurrentScreen, clearCart, customerUser, customerToken, selectedCollege, whatsappOn, payments, fetchConfig, openPayment, fetchCakes, fetchCustomerOrders, setIsAuthModalOpen, setAuthModalMode } = useApp();
  const { earliestPickup, latestPickup } = orderDeadline();

  // Everything typed here is kept on this device until the order is placed or the customer signs out
  const [form, setForm] = useState(() => {
    const saved = readStored(CHECKOUT_KEY)?.form;
    return {
      name: '', phone: '', email: '', rollNumber: '', cakeMessage: '', ...saved,
      pickupDate: saved?.pickupDate >= earliestPickup ? saved.pickupDate : earliestPickup,
      closedDate: saved?.pickupDate < earliestPickup ? saved.pickupDate : ''
    } as Record<'name' | 'phone' | 'email' | 'rollNumber' | 'cakeMessage' | 'pickupDate' | 'closedDate', string>;
  });
  const { name, phone, email, rollNumber, cakeMessage, pickupDate, closedDate } = form;
  const change = (changes: Partial<typeof form>) => {
    const next = { ...form, ...changes };
    setForm(next);
    writeStored(CHECKOUT_KEY, { ...readStored(CHECKOUT_KEY), form: next });
  };
  const [isLoading, setIsLoading] = useState(false);
  const isSending = useRef(false); // a second tap can come before the button is switched off
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (customerUser) setForm(f => ({
      ...f,
      name: f.name || customerUser.name || '',
      email: f.email || customerUser.email || '',
      phone: f.phone || customerUser.phone || '',
      rollNumber: f.rollNumber || customerUser.rollNumber || ''
    }));
  }, [customerUser]);
  useEffect(() => { loadRazorpay().catch(() => undefined); }, []); // ready before they press Pay

  // The browser then shows this beside the box and doesn't send the form
  const phoneInput = useRef<HTMLInputElement>(null);
  useEffect(() => phoneInput.current?.setCustomValidity(!phone || normalizePhone(phone) ? '' : 'Enter a 10-digit Indian mobile number.'), [phone]);

  if (cart.length === 0) {
    return (
      <>
        <PageHead title="Checkout" onBack={() => setCurrentScreen('catalog')} backLabel="Back to the menu" />
        <div className="page py-20! text-center space-y-4">
          <p className="font-serif text-3xl">Your cart is empty</p>
          <button onClick={() => setCurrentScreen('catalog')} className="btn-primary">See the menu</button>
        </div>
      </>
    );
  }

  if (payments === 'off') {
    return (
      <>
        <PageHead title="Checkout" onBack={() => setCurrentScreen('cart')} backLabel="Back to cart" />
        <div className="page"><div className="max-w-xl mx-auto"><OrderingPaused /></div></div>
      </>
    );
  }

  const isBlocked = cart.some(item => item.unavailable);
  const cakeCount = cart.reduce((n, l) => n + (cakes.find(c => (c._id || c.id) === l.cakeId)?.itemType === 'biscuit' ? 0 : l.qty), 0);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending.current) return;
    setErrorMessage(null);
    if (pickupDate < orderDeadline().earliestPickup) return setErrorMessage('Orders for that date have closed. Choose a later pickup date.');
    isSending.current = true;
    setIsLoading(true);

    const order = {
      customer: {
        name: name.trim(),
        phone: normalizePhone(phone),
        email: email.trim(),
        rollNumber: rollNumber.trim().toUpperCase(),
        college: selectedCollege.name
      },
      college: selectedCollege.name,
      pickupPoint: selectedCollege.pickupPoint,
      cakeMessage: cakeMessage.trim(),
      pickupDate,
      items: cart.map(item => ({
        cakeId: item.cakeId,
        cakeName: item.cakeName,
        weightKey: item.weightKey,
        flavourKey: item.flavourKey,
        toppingKeys: item.toppingKeys || [],
        addOnKeys: item.addOnKeys || [],
        qty: item.qty,
      }))
    };
    // The same order keeps its id until the server says it exists, so trying again returns that order
    const last = readStored(CHECKOUT_KEY);
    const clientRequestId = last && JSON.stringify(last.order) === JSON.stringify(order) ? last.id : crypto.randomUUID();
    writeStored(CHECKOUT_KEY, { id: clientRequestId, order, form });

    try {
      await loadRazorpay(); // first: without the payment window there is no point in placing the order
      const placed = await api('/api/orders', { token: customerToken, body: { ...order, clientRequestId, expectedTotal: grandTotal }, timeout: 40_000 });
      writeStored(CHECKOUT_KEY, null);
      clearCart();
      openPayment(placed.orderId, { shownTotal: grandTotal, payment: { ...placed, order: undefined } });
    } catch (err: any) {
      if (err.code === 'ITEM_UNAVAILABLE' || err.code === 'PRICE_CHANGED') fetchCakes(); // shows it in the cart
      if (err.code === 'PRICE_CHANGED' || err.code === 'PAYMENT_NOT_CONFIGURED') fetchConfig();
      if (err.status === 401) fetchCustomerOrders(); // ends the session if it really is over
      setErrorMessage(err.message);
      setIsLoading(false);
      isSending.current = false;
    }
  };

  // The next seven days as one-tap choices; the date box below still takes any later day
  const days = Array.from({ length: 7 }, (_, i) => DateTime.fromISO(earliestPickup).plus({ days: i }));

  return (
    <div className="min-h-dvh md:min-h-0">
      <PageHead title="Checkout" onBack={() => setCurrentScreen('cart')} backLabel="Back to cart" />

      <div className="max-w-7xl mx-auto px-2.5 sm:px-8 pt-2 pb-48 md:py-6 space-y-5">
        <TestPaymentNote />
        {errorMessage && <ErrorNote>{errorMessage}</ErrorNote>}

        <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 md:grid-cols-[1fr_20rem] lg:grid-cols-[1fr_24rem] gap-4 md:gap-8 items-start">
          <div className="space-y-4 md:space-y-6 min-w-0 *:rounded-[1.75rem] *:glass *:p-5 md:*:p-7">
            <section>
              <h2 className="font-serif text-2xl md:text-3xl">When will you collect it?</h2>
              <p className="text-sm text-muted mb-3">Orders close at 6 PM the day before.</p>
              {closedDate && <p role="status" className={`${warning} mb-3`}><strong>Orders for {DateTime.fromISO(closedDate).toFormat('cccc, d LLLL')} have closed.</strong> Choose another day.</p>}
              <div role="group" aria-label="Pickup day" className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-1 md:mx-0 md:px-0">
                {days.map(day => {
                  const value = day.toFormat('yyyy-MM-dd');
                  const active = pickupDate === value;
                  return (
                    <button key={value} type="button" onClick={() => change({ pickupDate: value, closedDate: '' })} aria-pressed={active}
                      className={`w-18 h-18 shrink-0 rounded-2xl border-2 ${active ? 'bg-berry border-berry text-white' : 'border-ink/20 hover:border-ink'}`}>
                      <span className="block text-sm">{day.toFormat('ccc')}</span><span className="block font-bold">{day.toFormat('d LLL')}</span>
                    </button>
                  );
                })}
              </div>
              <label className="block mt-3"><span className="label text-sm">Or choose another date</span>
                <input id="pickup-date-input" type="date" min={earliestPickup} max={latestPickup} value={pickupDate} onChange={(e) => change({ pickupDate: e.target.value, closedDate: '' })} required className="field" />
              </label>
              <p className="flex gap-3 border-t border-line mt-4 pt-3">
                <MapPin className="w-5 h-5 text-berry shrink-0 mt-0.5" />
                <span><span className="font-semibold">{selectedCollege.pickupPoint}</span><span className="block text-sm text-muted">{selectedCollege.name}</span></span>
              </p>
            </section>

            <section>
              <label><span className="font-serif text-2xl md:text-3xl block">Name or message on the cake</span>
                <span className="text-sm text-muted block mb-2">Optional, up to {MESSAGE_LENGTH} characters.{cakeCount > 1 && ' There is one message for the whole order, so also write which cake it is for.'}</span>
                <input type="text" placeholder={cakeCount > 1 ? 'On Red Velvet: Happy birthday Ananya!' : 'Happy 20th birthday Ananya!'} value={cakeMessage} onChange={(e) => change({ cakeMessage: firstCharacters(e.target.value) })} className="field" />
              </label>
            </section>

            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="font-serif text-2xl md:text-3xl">Your details</h2>
                {!customerUser && (
                  <button type="button" onClick={() => { setAuthModalMode('google'); setIsAuthModalOpen(true); }} className="min-h-11 font-semibold text-berry">Sign in to fill these in</button>
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <label><span className="label">Full name</span>
                  <input type="text" autoComplete="name" value={name} onChange={(e) => change({ name: e.target.value.replace(/[<>{}]/g, '') })} required maxLength={100} className="field" />
                </label>
                <label><span className="label">Mobile number</span>
                  <input ref={phoneInput} type="tel" autoComplete="tel-national" placeholder="10 digits" value={phone} onChange={(e) => change({ phone: e.target.value })} onBlur={() => change({ phone: normalizePhone(phone) || phone })} required maxLength={20} className="field" />
                  {whatsappOn && <span className="block text-sm text-muted mt-1.5">We’ll send your order confirmation to this number on WhatsApp.</span>}
                </label>
                <label><span className="label">Email</span>
                  <input type="email" autoComplete="email" value={email} onChange={(e) => change({ email: e.target.value })} required maxLength={254} className="field" />
                </label>
                <label><span className="label">Roll number</span>
                  <input type="text" placeholder="21VV1A0589" value={rollNumber} onChange={(e) => change({ rollNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9\-/]/g, '') })} required maxLength={30} className="field" />
                </label>
              </div>
            </section>
          </div>

          <div className="panel p-5 md:p-7 space-y-5 md:sticky md:top-28">
            <section>
              <h2 className="font-serif text-2xl mb-3">Your order</h2>
              <ul className="space-y-2.5">
                {cart.map(item => (
                  <li key={item.id} className="flex justify-between gap-4">
                    <div>{item.qty} × {item.cakeName}<span className="block text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</span><LineChange item={item} /></div>
                    {!item.unavailable && <span>{formatPrice(item.lineTotal)}</span>}
                  </li>
                ))}
                <li className="flex justify-between text-muted border-t border-berry/15 pt-2.5"><span>{CHARGE_LABEL}</span><span>{formatPrice(deliveryCharge)}</span></li>
                <li className="flex justify-between font-bold text-lg"><span>Total</span><span>{formatPrice(grandTotal)}</span></li>
              </ul>
            </section>
            {isBlocked && <button type="button" onClick={() => setCurrentScreen('cart')} className="min-h-11 font-semibold text-berry">Change your cart</button>}
            <div className="action-bar">
              <button type="submit" disabled={isLoading || isBlocked} className={payButton}>
                {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}{isLoading ? 'Opening payment…' : `Pay ${formatPrice(grandTotal)}`}
              </button>
              {refundLine}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

/** What the server says about an order that isn't paid yet. `checking`: a payment may still arrive, so don't ask for another. */
type Payment = {
  totalAmount: number;
  customer: { name: string; phone: string; email: string };
  razorpay?: { keyId: string; orderId: string; secondsLeft: number };
  checking?: boolean;
  mayHavePaid?: boolean;
  test?: boolean;
};

const PaymentStep: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { customerToken, fetchCustomerOrders, setLastCreatedOrder, setCurrentScreen } = useApp();

  // Set when they have just pressed Pay on the details page: the total they saw there, and what opens Razorpay
  const [{ shownTotal, payment: placed }] = useState<{ shownTotal?: number; payment?: Payment }>(() => window.history.state || {});
  const [payment, setPayment] = useState<Payment | null>(placed || null);
  const [loadError, setLoadError] = useState<{ message: string; canRetry: boolean } | null>(null);
  const [isOpen, setIsOpen] = useState(false); // Razorpay's window is open, or about to be
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const razorpayWindow = useRef<any>(null);
  const hasPaid = useRef(false); // Razorpay told this page so. Only the server can confirm it, but never ask for money again.
  const hasStarted = useRef(false);

  const showSuccess = async (late?: boolean) => {
    const order = (await fetchCustomerOrders())?.find(o => o.orderId === orderId);
    if (order) setLastCreatedOrder({ ...order, status: 'PAID_VERIFIED', payment: { ...order.payment, late } });
    // Takes this page's place, so the back button doesn't return to a payment that is done
    window.history.replaceState({}, '', order ? '/success' : '/track');
    setCurrentScreen(order ? 'success' : 'track');
  };

  const load = async (): Promise<Payment | null> => {
    setLoadError(null);
    try {
      const data = await api(`/api/orders/${encodeURIComponent(orderId)}/payment`, { token: customerToken });
      setPayment(data);
      return data;
    } catch (err: any) {
      if (err.status === 401) fetchCustomerOrders(); // ends the session if it really is over
      if (err.data?.status === 'PAID_VERIFIED') {
        showSuccess(err.data.late);
      } else {
        setPayment(null);
        setLoadError(err.status === 404
          ? { message: 'We couldn’t find that order in your account.', canRetry: false }
          : { message: err.message, canRetry: err.status !== 400 });
      }
      return null;
    }
  };

  /** Opens Razorpay. Without `ready` the server is asked first, so an order that is paid or closed is stopped here. */
  const pay = async (ready?: Payment) => {
    setErrorMessage(null);
    setIsOpen(true);
    try {
      const data = ready?.razorpay ? ready : await load();
      if (!data?.razorpay) return setIsOpen(false); // the page now says why
      await loadRazorpay();
      const windowClosed = () => {
        setIsOpen(false);
        setPayment({ ...data, checking: true }); // closing it doesn't mean they didn't pay: a UPI app may have finished it
      };
      razorpayWindow.current = new (window as any).Razorpay({
        key: data.razorpay.keyId,
        order_id: data.razorpay.orderId,
        name: 'CakeCampus',
        description: `Order ${orderId}`,
        prefill: { name: data.customer.name, email: data.customer.email, contact: `+91${data.customer.phone}` },
        // UPI first: the phone's UPI apps, or a QR code on a computer. Cards and the rest stay below it.
        config: { display: { blocks: { upi: { name: 'Pay by UPI', instruments: [{ method: 'upi' }] } }, sequence: ['block.upi'], preferences: { show_default_blocks: true } } },
        theme: { color: '#b01e33' },
        timeout: Math.min(900, data.razorpay.secondsLeft), // seconds: the window closes at the cutoff
        handler: () => { hasPaid.current = true; windowClosed(); },
        modal: { ondismiss: () => { if (!hasPaid.current) windowClosed(); } }
      });
      razorpayWindow.current.open();
    } catch (err: any) {
      setErrorMessage(err.message);
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    window.history.replaceState({}, ''); // a refresh then asks the server instead of opening Razorpay again
    // This step replaces the form without a new page, so take keyboard and screen-reader users to its heading
    const heading = placed && document.querySelector<HTMLElement>('main h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
    if (placed && placed.totalAmount === shownTotal) pay(placed);
    else load();
  }, []);
  useEffect(() => () => razorpayWindow.current?.close?.(), []); // they went to another page
  useEffect(() => {
    if (!loadError?.canRetry) return;
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, [loadError]);

  // Asks the server, which asks Razorpay, until it knows. The browser's word is never enough to confirm an order.
  useEffect(() => {
    if (!payment?.checking) return;
    let stopped = false;
    let timer: number | undefined;
    const check = async (tries: number) => {
      const result = await api(`/api/orders/${encodeURIComponent(orderId)}/check-payment`, { method: 'POST', token: customerToken }).catch(() => null);
      if (stopped) return;
      if (result?.paid && result.status !== 'CANCELLED') return showSuccess(result.late);
      if (result && (result.status === 'CANCELLED' || (!result.checking && !hasPaid.current))) {
        if (result.status === 'PAYMENT_PENDING') setErrorMessage('Your payment didn’t go through. You can try again.');
        return load();
      }
      timer = window.setTimeout(() => check(tries + 1), Math.min(20_000, 2000 * tries));
    };
    check(1);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [payment?.checking]);

  const head = <PageHead title="Payment" onBack={() => setCurrentScreen('track')} backLabel="Back to my orders" />;
  const myOrders = <button onClick={() => setCurrentScreen('track')} className="btn-line">My orders</button>;

  if (!payment) {
    return (
      <>
        {head}
        {!loadError ? <p role="status" className="panel max-w-xl mx-2.5 sm:mx-auto mt-4 py-14 px-5 text-center text-muted">Opening the payment page for order {orderId}…</p> : (
          <div role="alert" className="panel max-w-xl mx-2.5 sm:mx-auto mt-4 py-14 px-5 text-center space-y-4">
            <p className="text-xl font-bold">Order {orderId}</p>
            <p>{loadError.message}</p>
            {!loadError.canRetry && <p>Call {callUs} if you need help.</p>}
            <div className="flex flex-wrap justify-center gap-3">
              {loadError.canRetry && <button onClick={load} className="btn-primary">Try again</button>}
              {myOrders}
            </div>
          </div>
        )}
      </>
    );
  }

  const { totalAmount, checking, mayHavePaid, test } = payment;
  return (
    <>
      {head}
      <div className="max-w-xl mx-auto px-2.5 sm:px-8 pt-2 pb-40 md:py-6 space-y-5">
        <TestPaymentNote show={test} />
        {shownTotal !== undefined && shownTotal !== totalAmount && (
          <p className={warning}><strong>The total is {formatPrice(totalAmount)}, not {formatPrice(shownTotal)}.</strong> A price changed while you were ordering.</p>
        )}
        {mayHavePaid && !checking && <p className={warning}><strong>Already paid by UPI?</strong> Don’t pay again. Call us on {callUs}.</p>}
        <div className="panel p-6 space-y-5 text-center">
          {checking ? (
            <div role="status" className="space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-berry mx-auto" />
              <h2 className="font-serif text-3xl">Checking your payment…</h2>
              <p>{formatPrice(totalAmount)} for order {orderId}</p>
              <p className="text-muted">Please don’t pay again. This page updates by itself, and you can also leave it and look in My orders later.</p>
            </div>
          ) : (
            <>
              <p className="text-muted">Order {orderId}</p>
              <p className="text-4xl font-bold">{formatPrice(totalAmount)}</p>
              {errorMessage && <ErrorNote>{errorMessage}</ErrorNote>}
              <div>
                <button type="button" onClick={() => pay()} disabled={isOpen} className={payButton}>
                  {isOpen && <Loader2 className="w-4 h-4 animate-spin" />}{isOpen ? 'Waiting for your payment…' : 'Pay now'}
                </button>
                {refundLine}
              </div>
            </>
          )}
          {!isOpen && myOrders}
        </div>
        {checking && <p className="text-sm text-muted text-center">Money left your account and nothing changes here? Call us on {callUs}.</p>}
      </div>
    </>
  );
};

/** /checkout takes the details; /checkout?order=CC-123456 takes the payment, and can be refreshed or reopened */
export const CheckoutScreen: React.FC = () => {
  const { paymentOrderId } = useApp();
  return paymentOrderId ? <PaymentStep key={paymentOrderId} orderId={paymentOrderId} /> : <DetailsStep />;
};
