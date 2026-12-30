import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { storage } from '../../firebase';
import { DateTime } from 'luxon';
import { AlertCircle, Check, Copy, Loader2, MapPin, Upload, X } from 'lucide-react';
import { PageHead } from '../common/PageHead';
import { orderDeadline, API_BASE, formatApiError } from '../../config';

const IST_ZONE = 'Asia/Kolkata';

// Loaded only when someone pays
const loadRazorpay = () => new Promise<void>((resolve, reject) => {
  if ((window as any).Razorpay) return resolve();
  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.onload = () => resolve();
  script.onerror = () => {
    script.remove();
    reject(new Error('The payment page could not load. Check your connection and try again.'));
  };
  document.body.append(script);
});

export const CheckoutScreen: React.FC = () => {
  const { 
    cart, 
    itemsTotal, 
    setCurrentScreen, 
    setLastCreatedOrder, 
    clearCart,
    customerUser,
    customerToken,
    selectedCollege,
    setIsAuthModalOpen,
    setAuthModalMode,
    resumePayment,
    setResumePayment
  } = useApp();

  const [step, setStep] = useState<'details' | 'payment'>(resumePayment ? 'payment' : 'details');
  const [createdOrder, setCreatedOrder] = useState<any>(resumePayment);
  const [isResuming] = useState(!!resumePayment);

  // Used once: the next visit to checkout should start from the cart
  useEffect(() => setResumePayment(null), []);

  const earliestDateStr = orderDeadline().earliestPickup;

  const [name, setName] = useState(customerUser?.name || '');
  const [phone, setPhone] = useState(customerUser?.phone || '');
  const [email, setEmail] = useState(customerUser?.email || '');
  const [rollNumber, setRollNumber] = useState(customerUser?.rollNumber || '');
  const [cakeMessage, setCakeMessage] = useState('');
  const [pickupDate, setPickupDate] = useState(earliestDateStr);
  const [upiUtr, setUpiUtr] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [screenshotBase64, setScreenshotBase64] = useState<string | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [serverConfig, setServerConfig] = useState<any>(null);

  useEffect(() => {
    if (customerUser) {
      if (customerUser.name && !name) setName(customerUser.name);
      if (customerUser.email && !email) setEmail(customerUser.email);
      if (customerUser.phone && !phone) setPhone(customerUser.phone);
      if (customerUser.rollNumber && !rollNumber) setRollNumber(customerUser.rollNumber);
    }
  }, [customerUser]);

  useEffect(() => {
    fetch(`${API_BASE}/api/config`)
      .then(res => res.json())
      .then(data => setServerConfig(data))
      .catch(err => console.warn('Failed to load server config:', err));
  }, []);

  if (cart.length === 0 && step === 'details') {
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

  const localDeliveryCharge = serverConfig?.deliveryCharge ?? 50;
  const localGrandTotal = itemsTotal + localDeliveryCharge;

  const handleCopy = (text: string, type: 'upi' | 'amount') => {
    navigator.clipboard?.writeText(text);
    if (type === 'upi') {
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } else {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2000);
    }
  };

  const processImageFile = (file: File) => {
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setErrorMessage('That file can’t be used. Choose a JPG, PNG or WebP picture.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('That picture is larger than 5 MB. Choose a smaller one.');
      return;
    }
    
    setErrorMessage(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1200;
        let width = img.width;
        let height = img.height;

        if (width > MAX_WIDTH) {
          height = Math.round((height * MAX_WIDTH) / width);
          width = MAX_WIDTH;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, width, height);
        
        const base64 = canvas.toDataURL('image/jpeg', 0.8);
        setScreenshotBase64(base64);
        setScreenshotPreview(base64);
      };
      if (e.target?.result) {
        img.src = e.target.result as string;
      }
    };
    reader.readAsDataURL(file);
  };

  const validateForm = () => {
    if (!name || !name.trim()) return 'Please enter your full name.';
    
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!cleanPhone || cleanPhone.length < 10) {
      return 'Please enter a valid 10-digit mobile number.';
    }
    
    if (!email || !email.trim() || !email.includes('@')) {
      return 'Please enter a valid email address.';
    }
    
    if (!rollNumber || !rollNumber.trim()) {
      return 'Please enter your student roll number.';
    }
    
    // Delivery/Pickup Date is strictly mandatory
    if (!pickupDate || !pickupDate.trim()) {
      return 'Choose a pickup date.';
    }

    // Check cutoff rule in IST
    try {
      const selectedDateIST = DateTime.fromISO(pickupDate.trim(), { zone: IST_ZONE }).startOf('day');
      const cutoffIST = selectedDateIST.minus({ days: 1 }).set({ hour: 18, minute: 0, second: 0, millisecond: 0 });
      const nowIST = DateTime.now().setZone(IST_ZONE);

      if (nowIST > cutoffIST) {
        return 'Orders for that date have closed. Choose a later pickup date.';
      }
    } catch {
      // ignore
    }

    return null;
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = validateForm();
    if (error) {
      setErrorMessage(error);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);

    try {
      const orderPayload = {
        customer: {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          rollNumber: rollNumber.trim().toUpperCase(),
          college: selectedCollege?.name || customerUser?.college || ''
        },
        college: selectedCollege?.name || customerUser?.college || '',
        pickupPoint: selectedCollege?.pickupPoint || 'CakeCampus Point',
        cakeMessage: cakeMessage.trim(),
        pickupDate: pickupDate.trim(),
        items: cart.map(item => ({
          cakeId: item.cakeId,
          weightKey: item.weightKey,
          flavourKey: item.flavourKey,
          toppingKeys: item.toppingKeys || [],
          addOnKeys: item.addOnKeys || [],
          qty: item.qty,
        }))
      };

      const createRes = await fetch(`${API_BASE}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(customerToken ? { 'Authorization': `Bearer ${customerToken}` } : {})
        },
        body: JSON.stringify(orderPayload)
      });

      const orderData = await createRes.json();
      if (!createRes.ok || !orderData.success) {
        throw new Error(orderData.error || 'Failed to place order.');
      }

      setCreatedOrder(orderData);
      setStep('payment');
      setIsLoading(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      console.error('Order creation error:', err);
      setErrorMessage(err.message || 'An error occurred while placing your order.');
      setIsLoading(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upiUtr || upiUtr.trim().length < 8) {
      setErrorMessage('Enter the UPI reference number from your payment receipt. It usually has 12 digits.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!screenshotBase64) {
      setErrorMessage('Add a screenshot of your payment so we can confirm your order.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);

    try {
      const orderId = createdOrder.orderId || createdOrder.order?.orderId;
      let screenshotUrl: string | undefined;
      if (screenshotBase64) {
        if (!storage) throw new Error('Cloud storage is not configured.');
        const { ref, uploadString, getDownloadURL } = await import('firebase/storage');
        const filename = `payment-proofs/${orderId}-${Date.now()}.jpg`;
        const storageRef = ref(storage, filename);
        await uploadString(storageRef, screenshotBase64, 'data_url');
        screenshotUrl = await getDownloadURL(storageRef);
      }

      if (!screenshotUrl) {
        throw new Error('Failed to upload payment screenshot. Please try again.');
      }

      const res = await fetch(`${API_BASE}/api/orders/${orderId}/payment-proof`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(customerToken ? { 'Authorization': `Bearer ${customerToken}` } : {})
        },
        body: JSON.stringify({
          utr: upiUtr.trim(),
          screenshotUrl
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit payment details.');
      }

      const finalOrder = data.order || createdOrder.order || { orderId, totalAmount: localGrandTotal, status: 'PAYMENT_SUBMITTED' };
      setLastCreatedOrder(finalOrder);
      if (!isResuming) clearCart(); // when resuming, the cart holds something else
      setIsLoading(false);
      setCurrentScreen('success');
    } catch (err: any) {
      console.error('Payment submit error:', err);
      setErrorMessage(err.message || 'An error occurred while submitting payment details.');
      setIsLoading(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Asks the server, which asks Razorpay; the browser's word is never enough to confirm an order
  const isPaid = async (tries: number): Promise<boolean> => {
    for (let i = 0; i < tries; i++) {
      if (i) await new Promise(r => setTimeout(r, 2000));
      const data = await fetch(`${API_BASE}/api/orders/${finalOrderId}/check-payment`, { method: 'POST' })
        .then(res => res.json()).catch(() => null);
      if (data?.paid) return true;
    }
    return false;
  };

  const showSuccess = (paid: boolean) => {
    setLastCreatedOrder({ ...createdOrder.order, status: paid ? 'PAID_VERIFIED' : 'PAYMENT_SUBMITTED' });
    if (!isResuming) clearCart(); // when resuming, the cart holds something else
    setCurrentScreen('success');
  };

  const handlePayOnline = async () => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      // Fetched on every click, so an order that is already paid or past its cutoff is stopped here
      const res = await fetch(`${API_BASE}/api/orders/${finalOrderId}/payment`);
      const data = await res.json();
      if (!res.ok || !data.razorpay) {
        if (await isPaid(1)) return showSuccess(true);
        throw new Error(data.error || 'Could not open payment. Please try again.');
      }
      await loadRazorpay();

      const { name, email, phone } = createdOrder.order.customer;
      let finished = false;
      new (window as any).Razorpay({
        key: data.razorpay.keyId,
        order_id: data.razorpay.orderId,
        name: 'CakeCampus',
        description: `Order ${finalOrderId}`,
        prefill: { name, email, contact: `+91${phone}` },
        theme: { color: '#b01e33' },
        timeout: 900, // seconds
        // The customer has paid here. If confirmation is slow, the webhook finishes the job.
        handler: async () => {
          finished = true;
          showSuccess(await isPaid(8));
        },
        modal: {
          // Closing the window doesn't mean they didn't pay: a UPI app may have finished it
          ondismiss: async () => {
            if (finished) return;
            if (await isPaid(1)) return showSuccess(true);
            setErrorMessage('Payment was not completed. If money has left your account, wait a minute and check My orders before paying again.');
            setIsLoading(false);
          }
        }
      }).open();
    } catch (err: any) {
      setErrorMessage(formatApiError(err));
      setIsLoading(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Payment data for step 2
  const payOnline = Boolean(createdOrder?.razorpay);
  const finalOrderId = createdOrder?.orderId || createdOrder?.order?.orderId || '';
  const finalUpiId = createdOrder?.upiId || serverConfig?.campusUpiId || 'cakecampus@okhdfcbank';
  const finalPayeeName = createdOrder?.payeeName || 'CakeCampus';
  const finalTotalAmount = createdOrder?.totalAmount || localGrandTotal;
  const upiNote = createdOrder?.upiNote || `CakeCampus ${finalOrderId}`;
  const upiIntentUrl = `upi://pay?pa=${finalUpiId}&pn=${encodeURIComponent(finalPayeeName)}&am=${finalTotalAmount}&cu=INR&tn=${encodeURIComponent(upiNote)}`;
  const customQr = createdOrder?.customUpiQrUrl || serverConfig?.customUpiQrUrl;
  const qrImageUrl = customQr || (createdOrder?.upiQrString?.startsWith('http') ? createdOrder.upiQrString : `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(upiIntentUrl)}`);

  const goBack = () => isResuming ? setCurrentScreen('track') : step === 'payment' ? setStep('details') : setCurrentScreen('cart');
  // The next seven days as one-tap choices; the date box below still takes any later day
  const days = Array.from({ length: 7 }, (_, i) => DateTime.fromISO(earliestDateStr).plus({ days: i }));

  return (
    <div className="min-h-dvh md:min-h-0">
      <PageHead title={step === 'details' ? 'Checkout' : 'Pay by UPI'} onBack={goBack} backLabel={isResuming ? 'Back to my orders' : step === 'payment' ? 'Back to order details' : 'Back to cart'}>
        {!isResuming && <span className="text-sm text-muted">Step {step === 'details' ? 1 : 2} of 2</span>}
      </PageHead>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-2 pb-36 md:py-10 space-y-5">
        {errorMessage && (
          <p role="alert" className="notice-error flex gap-2.5"><AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />{errorMessage}</p>
        )}

        {step === 'details' && (
          <form onSubmit={handlePlaceOrder} className="grid md:grid-cols-[1fr_20rem] lg:grid-cols-[1fr_24rem] gap-8 md:gap-14 items-start">
            <div className="space-y-9 min-w-0">
              <section>
                <h2 className="font-serif text-2xl md:text-3xl">When will you collect it?</h2>
                <p className="text-sm text-muted mb-3">Orders close at 6 PM the day before.</p>
                <div role="group" aria-label="Pickup day" className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-1 md:mx-0 md:px-0">
                  {days.map(day => {
                    const value = day.toFormat('yyyy-MM-dd');
                    const active = pickupDate === value;
                    return (
                      <button key={value} type="button" onClick={() => setPickupDate(value)} aria-pressed={active} aria-label={day.toFormat('cccc, d LLLL')}
                        className={`w-18 h-18 shrink-0 rounded-2xl border-2 ${active ? 'bg-berry border-berry text-white' : 'border-ink/20 hover:border-ink'}`}>
                        <span className="block text-sm">{day.toFormat('ccc')}</span><span className="block font-bold">{day.toFormat('d LLL')}</span>
                      </button>
                    );
                  })}
                </div>
                <label className="block mt-3"><span className="label text-sm">Or choose another date</span>
                  <input id="pickup-date-input" type="date" min={earliestDateStr} value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} required className="field" />
                </label>
                <p className="flex gap-3 border-t border-line mt-4 pt-3">
                  <MapPin className="w-5 h-5 text-berry shrink-0 mt-0.5" />
                  <span><span className="font-semibold">{selectedCollege?.pickupPoint || 'CakeCampus Point'}</span><span className="block text-sm text-muted">{selectedCollege?.name || customerUser?.college || 'Your campus'}</span></span>
                </p>
              </section>

              <section>
                <label><span className="font-serif text-2xl md:text-3xl block">Name or message on the cake</span>
                  <span className="text-sm text-muted block mb-2">Optional, up to 45 characters</span>
                  <input type="text" placeholder="Happy 20th birthday Ananya!" value={cakeMessage} onChange={(e) => setCakeMessage(e.target.value.replace(/[<>{}]/g, ''))} maxLength={45} className="field" />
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
                    <input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value.replace(/[<>{}]/g, ''))} required maxLength={100} className="field" />
                  </label>
                  <label><span className="label">Mobile number</span>
                    <input type="tel" autoComplete="tel-national" placeholder="10 digits" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} required maxLength={10} className="field" />
                    {serverConfig?.whatsapp && <span className="block text-sm text-muted mt-1.5">We’ll send your order confirmation to this number on WhatsApp.</span>}
                  </label>
                  <label><span className="label">Email</span>
                    <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} className="field" />
                  </label>
                  <label><span className="label">Roll number</span>
                    <input type="text" placeholder="21VV1A0589" value={rollNumber} onChange={(e) => setRollNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9\-/]/g, ''))} required maxLength={30} className="field" />
                  </label>
                </div>
              </section>
            </div>

            <div className="rounded-3xl bg-blush p-5 md:p-7 space-y-5 md:sticky md:top-28">
              <section>
                <h2 className="font-serif text-2xl mb-3">Your order</h2>
                <ul className="space-y-2.5">
                  {cart.map(item => (
                    <li key={item.id} className="flex justify-between gap-4">
                      <span>{item.qty} × {item.cakeName}<span className="block text-sm text-muted">{[item.weightKey, item.flavourKey, ...(item.toppingKeys || []), ...(item.addOnKeys || [])].join(', ')}</span></span>
                      <span>₹{item.lineTotal}</span>
                    </li>
                  ))}
                  <li className="flex justify-between text-muted border-t border-line pt-2.5"><span>Campus delivery</span><span>₹{localDeliveryCharge}</span></li>
                  <li className="flex justify-between font-bold text-lg"><span>Total</span><span>₹{localGrandTotal}</span></li>
                </ul>
              </section>
              <div className="action-bar">
                <button type="submit" disabled={isLoading} className="btn-primary w-full min-h-14! justify-between!">
                  <span>₹{localGrandTotal}</span>
                  <span className="inline-flex items-center gap-2">{isLoading && <Loader2 className="w-4 h-4 animate-spin" />}{isLoading ? 'Placing your order…' : 'Continue to payment'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {step === 'payment' && payOnline && (
          <div className="panel max-w-xl mx-auto p-6 space-y-5 text-center">
            <p className="text-muted">Order {finalOrderId}</p>
            <p className="text-4xl font-bold">₹{finalTotalAmount}</p>
            <button type="button" onClick={handlePayOnline} disabled={isLoading} className="btn-primary w-full min-h-14!">
              {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}{isLoading ? 'Waiting for payment…' : `Pay ₹${finalTotalAmount}`}
            </button>
            <p className="text-sm text-muted">Use GPay, PhonePe, Paytm or any UPI app. Payments are handled by Razorpay, and you don’t need to send a screenshot.</p>
          </div>
        )}

        {step === 'payment' && !payOnline && (
          <form onSubmit={handlePaymentSubmit} className="space-y-3 md:space-y-6">
            {createdOrder?.status === 'PAYMENT_REJECTED' && (
              <div className="p-4 rounded-xl bg-amber-50 text-amber-950">
                <strong>We couldn’t confirm your payment.</strong> {createdOrder.order?.payment?.rejectionReason}
                <p className="mt-1">If the money has already left your account, <strong>don’t pay again</strong>. Send the correct reference number and screenshot below.</p>
              </div>
            )}
            <div className="grid md:grid-cols-2 gap-8 md:gap-14 items-start">
              <section className="rounded-3xl bg-blush p-5 md:p-8 text-center">
                <h2 className="font-serif text-2xl md:text-3xl text-left">1. Pay <span className="font-sans font-bold">₹{finalTotalAmount}</span></h2>
                <p className="text-sm text-muted text-left">Order {finalOrderId}</p>
                <a href={upiIntentUrl} className="btn-primary w-full mt-4 md:hidden!">Open your UPI app</a>
                <p className="text-sm text-muted mt-4 md:hidden">or scan this code from another phone</p>
                <img src={qrImageUrl} alt={`UPI QR code to pay ₹${finalTotalAmount} to ${finalUpiId}`} className="w-48 h-48 md:w-56 md:h-56 object-contain mx-auto my-4 rounded-2xl bg-white p-2" />
                <dl className="border-t border-berry/15 divide-y divide-berry/15 text-left">
                  {([['UPI ID', finalUpiId, finalUpiId, 'upi', copiedUpi], ['Amount', `₹${finalTotalAmount}`, String(finalTotalAmount), 'amount', copiedAmount]] as const).map(([label, shown, value, type, copied]) => (
                    <div key={type} className="grid grid-cols-[1fr_auto] items-center gap-x-3 py-2">
                      <dt className="text-sm text-muted">{label}</dt>
                      <dd className="row-start-2 min-w-0 font-semibold wrap-anywhere">{shown}</dd>
                      <dd className="row-span-2"><button type="button" onClick={() => handleCopy(value, type)} aria-label={`Copy ${label}`} className="min-h-11 px-2 -mr-2 font-semibold text-berry inline-flex items-center gap-1.5">{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? 'Copied' : 'Copy'}</button></dd>
                    </div>
                  ))}
                </dl>
              </section>

              <section className="space-y-5 md:py-8">
                <div>
                  <h2 className="font-serif text-2xl md:text-3xl">2. Show us you paid</h2>
                  <p className="text-sm text-muted">We check both of these before we confirm your order.</p>
                </div>
                <label className="block"><span className="label">UPI reference number (UTR)</span>
                  <input type="text" inputMode="numeric" placeholder="312345678901" value={upiUtr} onChange={(e) => setUpiUtr(e.target.value.replace(/[^A-Za-z0-9]/g, ''))} minLength={8} maxLength={30} required className="field" />
                  <span className="block text-sm text-muted mt-1.5">The 12-digit number on your GPay, PhonePe or Paytm receipt.</span>
                </label>
                <div>
                  <p className="label">Payment screenshot</p>
                  {!screenshotPreview ? (
                    <label className="min-h-28 border-2 border-dashed border-ink/40 hover:border-berry rounded-3xl p-4 flex flex-col items-center justify-center text-center gap-1 cursor-pointer focus-within:outline-2 focus-within:outline-berry focus-within:outline-offset-2">
                      <Upload className="w-6 h-6 text-berry" />
                      <span className="font-semibold">Upload the screenshot</span>
                      <span className="text-sm text-muted">JPG, PNG or WebP, up to 5 MB</span>
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => e.target.files && processImageFile(e.target.files[0])} />
                    </label>
                  ) : (
                    <div className="flex items-center gap-4 p-3 rounded-xl bg-emerald-50 text-emerald-900">
                      <img src={screenshotPreview} alt="Your payment screenshot" className="w-16 h-20 rounded-lg object-cover" />
                      <span className="flex-1 font-semibold">Screenshot added</span>
                      <button type="button" onClick={() => { setScreenshotPreview(null); setScreenshotBase64(null); }} aria-label="Remove screenshot" className="icon-btn hover:bg-emerald-100!"><X className="w-5 h-5" /></button>
                    </div>
                  )}
                </div>
                <div className="action-bar">
                  <button type="submit" disabled={isLoading || !upiUtr || upiUtr.length < 8 || !screenshotBase64} className="btn-primary w-full min-h-14!">
                    {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}{isLoading ? 'Sending…' : 'Send payment details'}
                  </button>
                </div>
              </section>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
