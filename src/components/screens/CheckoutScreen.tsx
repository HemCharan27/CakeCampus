import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { storage } from '../../firebase';
import { DateTime } from 'luxon';
import { 
  ArrowLeft, 
  MapPin, 
  Clock, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  Loader2,
  Calendar,
  QrCode,
  Copy,
  Check,
  Sparkles,
  Upload,
  Image as ImageIcon,
  X
} from 'lucide-react';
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
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-base text-muted">Your cart is empty</p>
        <button
          onClick={() => setCurrentScreen('catalog')}
          className="px-5 py-2.5 rounded-xl bg-berry text-white text-sm font-bold cursor-pointer shadow-md"
        >
          Browse Bakery Menu
        </button>
      </div>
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
      setErrorMessage('Invalid file type. Only JPEG, PNG, and WebP are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('File size exceeds 5MB limit.');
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
      return 'Delivery/Pickup Date is mandatory before proceeding.';
    }

    // Check cutoff rule in IST
    try {
      const selectedDateIST = DateTime.fromISO(pickupDate.trim(), { zone: IST_ZONE }).startOf('day');
      const cutoffIST = selectedDateIST.minus({ days: 1 }).set({ hour: 18, minute: 0, second: 0, millisecond: 0 });
      const nowIST = DateTime.now().setZone(IST_ZONE);

      if (nowIST > cutoffIST) {
        return 'Orders for this date close at 6:00 PM the previous day. Please choose a future pickup date.';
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
      setErrorMessage('Please enter a valid 12-digit UPI UTR / Transaction Reference number (minimum 8 characters).');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!screenshotBase64) {
      setErrorMessage('Payment screenshot is strictly required to verify and confirm your order.');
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

  return (
    <div className="page space-y-6">
      {/* Back button */}
      <button
        onClick={() => isResuming ? setCurrentScreen('track') : step === 'payment' ? setStep('details') : setCurrentScreen('cart')}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-ink transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{isResuming ? 'Back to My Orders' : step === 'payment' ? 'Back to Order Details' : 'Back to Cart'}</span>
      </button>

      <div className="border-b border-line pb-3">
        <h1 className="page-title">
          {step === 'details' ? 'Checkout' : 'Payment'}
        </h1>
        <p className="text-sm text-muted">
          {step === 'details' 
            ? 'Enter student details and choose scheduled pickup date'
            : payOnline
            ? 'Pay with any UPI app and your order is confirmed automatically'
            : 'Scan QR to pay and submit transaction details for verification'
          }
        </p>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-berry/10 border border-line text-ink text-sm font-semibold flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-berry shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold">Notice</p>
            <p className="font-normal text-muted mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {step === 'details' && (
        <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Left 2 Cols: Details & Date */}
          <div className="lg:col-span-2 space-y-6">
            {/* Pickup Point Notice */}
            <div className="bg-white p-5 rounded-2xl border border-line space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-berry" />
                  <span>Pickup Location</span>
                </h2>
                <span className="text-sm bg-berry/10 text-berry-deep font-bold px-2.5 py-0.5 rounded-full border border-line">
                  Fixed Point
                </span>
              </div>
              <div className="bg-blush p-3.5 rounded-xl border border-line">
                <p className="text-base font-bold text-ink">{selectedCollege?.pickupPoint || 'CakeCampus Point'}</p>
                <p className="text-sm text-muted mt-0.5">
                  {selectedCollege?.name || customerUser?.college || 'Your campus'}
                </p>
              </div>
            </div>

            {/* Pickup Date */}
            <div className="bg-white p-5 rounded-2xl border-2 border-berry/30 space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="pickup-date-input" className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-berry" />
                  <span>Delivery / Pickup Date </span>
                </label>
                <span className="text-sm bg-berry/15 text-muted font-bold px-2 py-0.5 rounded-md">
                  Order by 6 PM the day before
                </span>
              </div>

              <div className="space-y-2">
                <input
                  id="pickup-date-input"
                  type="date"
                  min={earliestDateStr}
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  required
                  className="field"
                />
                <div className="bg-berry/10 p-3 rounded-xl border border-line text-sm text-ink flex items-start gap-2">
                  <Clock className="w-4 h-4 text-berry shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Cutoff Policy:</p>
                    <p className="text-sm text-muted mt-0.5">
                      Orders for this date close at <strong>6:00 PM the previous day</strong>. Earliest available pickup date is <strong>{DateTime.fromISO(earliestDateStr).toFormat('dd LLL yyyy')}</strong>.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Customer Details */}
            <div className="bg-white p-5 rounded-2xl border border-line space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                <h2 className="text-sm font-bold text-ink">
                  Student / Customer Details
                </h2>
                {customerUser ? (
                  <span className="text-sm bg-emerald-50 text-emerald-800 font-bold px-2.5 py-1 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span>Auto-filled from {customerUser.name}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('google');
                      setIsAuthModalOpen(true);
                    }}
                    className="text-sm text-berry hover:text-muted font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-berry" />
                    <span>Sign in with Google to auto-fill</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-muted">
                    Full Name <span className="text-berry">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={100}
                    onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.replace(/[<>\{}]/g, '') }}
                    className="field"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-muted">
                    Mobile Phone Number <span className="text-berry">*</span>
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. 9848034567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    maxLength={10}
                    onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '') }}
                    className="field"
                  />
                  {serverConfig?.whatsapp && (
                    <p className="text-sm text-muted">We’ll send your order confirmation to this number on WhatsApp.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-muted">
                    Email Address <span className="text-berry">*</span>
                  </label>
                  <input
                    type="email"
                    placeholder="e.g. student@college.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    maxLength={254}
                    className="field"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-muted">
                    Student Roll Number <span className="text-berry">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 21VV1A0589"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    required
                    maxLength={30}
                    onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9\-\/]/g, '') }}
                    className="field uppercase"
                  />
                </div>
              </div>

              {/* Cake Message */}
              <div className="space-y-1.5 pt-2">
                <label className="text-sm font-semibold text-muted">
                  Message or Name on Cake (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Happy 20th Birthday Ananya!"
                  value={cakeMessage}
                  onChange={(e) => setCakeMessage(e.target.value)}
                  maxLength={45}
                  onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.replace(/[<>\{}]/g, '') }}
                  className="field"
                />
                <span className="text-sm text-muted block text-right">Max 45 chars</span>
              </div>
            </div>
          </div>

          {/* Right 1 Col: Summary & Place Order Button */}
          <div className="bg-white p-6 rounded-2xl border border-line space-y-5">
            <h2 className="text-base font-bold text-ink border-b border-line pb-3">
              Order Summary
            </h2>

            {/* Items Recap */}
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {cart.map(item => (
                <div key={item.id} className="flex justify-between text-sm text-muted pb-1.5 border-b border-line">
                  <div>
                    <span className="font-semibold text-ink">{item.qty}x {item.cakeName}</span>
                    <span className="block text-sm text-muted">{item.weightKey} • {item.flavourKey}</span>
                  </div>
                  <span className="font-bold text-ink">₹{item.lineTotal}</span>
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="space-y-2 text-sm text-muted pt-2 border-t border-line">
              <div className="flex justify-between">
                <span>Items Total</span>
                <span className="font-semibold text-ink">₹{itemsTotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Campus Delivery Charge</span>
                <span className="font-semibold text-ink">₹{localDeliveryCharge}</span>
              </div>
              <div className="pt-2 border-t border-line flex justify-between items-baseline font-bold text-base text-ink">
                <span>Total Payable</span>
                <span className="text-xl text-berry font-semibold">₹{localGrandTotal}</span>
              </div>
            </div>

            {/* Payment Trust Badges */}
            <div className="bg-blush p-3 rounded-xl border border-line space-y-1.5 text-sm text-muted">
              <div className="flex items-center gap-1.5 font-bold text-ink">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Campus Secure Pre-Order</span>
              </div>
              <p className="text-sm text-muted">
                Pickup date is locked and scheduled fresh for {selectedCollege?.pickupPoint || 'CakeCampus Point'}.
              </p>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="btn-primary w-full min-h-14!"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Preparing Payment...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Proceed to Payment</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {step === 'payment' && payOnline && (
        <div className="max-w-2xl mx-auto bg-white p-6 rounded-2xl border-2 border-berry/30 space-y-6 text-center">
          <p className="text-base text-muted font-medium">Order ID: <span className="font-bold text-ink">{finalOrderId}</span></p>
          <div className="space-y-1">
            <p className="text-base font-bold text-muted">Amount to Pay</p>
            <p className="text-3xl font-semibold text-berry font-serif">₹{finalTotalAmount}</p>
          </div>
          <button type="button" onClick={handlePayOnline} disabled={isLoading} className="btn-primary w-full min-h-14!">
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{isLoading ? 'Waiting for payment...' : `Pay ₹${finalTotalAmount}`}</span>
          </button>
          <p className="text-sm text-muted">
            Use GPay, PhonePe, Paytm or any UPI app. Payments are handled by Razorpay, and you don’t need to send a screenshot.
          </p>
        </div>
      )}

      {step === 'payment' && !payOnline && (
        <form onSubmit={handlePaymentSubmit} className="max-w-2xl mx-auto space-y-6">
          {createdOrder?.status === 'PAYMENT_REJECTED' && (
            <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-300 text-sm text-amber-950 leading-relaxed">
              <strong>Payment rejected:</strong> {createdOrder.order?.payment?.rejectionReason || 'Payment could not be verified.'}
              <p className="mt-1">If the money has already left your account, <strong>don't pay again</strong>. Just enter the correct reference number and screenshot below.</p>
            </div>
          )}
          <div className="bg-white p-6 rounded-2xl border-2 border-berry/30 space-y-6">
            <div className="text-center space-y-2">
              <h2 className="text-xl font-semibold text-ink flex items-center justify-center gap-2">
                <QrCode className="w-5 h-5 text-berry" />
                Scan to Pay
              </h2>
              <p className="text-base text-muted font-medium">Order ID: <span className="font-bold text-ink">{finalOrderId}</span></p>
            </div>

            <div className="bg-blush p-6 rounded-2xl border border-line space-y-6">
              <div className="flex flex-col items-center gap-4">
                <div className="relative bg-white p-3 rounded-2xl border-2 border-line">
                  <img
                    src={qrImageUrl}
                    alt="Campus UPI QR"
                    className="w-48 h-48 object-contain"
                  />
                </div>
                
                <div className="text-center space-y-1">
                  <p className="text-base font-bold text-muted">Amount to Pay</p>
                  <div className="flex items-center justify-center gap-2">
                    <p className="text-3xl font-semibold text-berry font-serif">₹{finalTotalAmount}</p>
                    <button
                      type="button"
                      onClick={() => handleCopy(finalTotalAmount.toString(), 'amount')}
                      className="p-1.5 rounded-lg bg-berry/15 hover:bg-berry/20 text-muted cursor-pointer transition-colors"
                      title="Copy Amount"
                    >
                      {copiedAmount ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="w-full space-y-3">
                  <div className="bg-white p-3 rounded-xl border border-line flex items-center justify-between gap-3">
                    <div className="truncate">
                      <span className="text-sm text-muted block font-semibold mb-0.5">UPI ID</span>
                      <span className="font-bold text-ink">{finalUpiId}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(finalUpiId, 'upi')}
                      className="px-3 py-1.5 rounded-lg bg-blush hover:bg-berry/15 text-muted font-bold text-sm flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                {/* Direct UPI App launcher */}
                <a
                  href={upiIntentUrl}
                  className="w-full py-3 px-4 rounded-xl border border-ink/25 hover:bg-white text-ink font-bold text-base flex items-center justify-center gap-2 transition-all"
                >
                  <span>Pay via UPI App (GPay / PhonePe / Paytm)</span>
                </a>
              </div>
            </div>

            <div className="space-y-5 pt-4 border-t border-line">
              <div className="space-y-2">
                <label className="text-base font-bold text-ink block">
                  UPI UTR / Transaction Reference Number <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. 312345678901 (12-digit number)"
                  value={upiUtr}
                  onChange={(e) => setUpiUtr(e.target.value)}
                  minLength={8}
                  maxLength={30}
                  onInput={(e: React.FormEvent<HTMLInputElement>) => { e.currentTarget.value = e.currentTarget.value.replace(/[^A-Za-z0-9]/g, '') }}
                  required
                  className="field"
                />
                <p className="text-sm text-muted">Enter the 12-digit reference number from your Google Pay, PhonePe, or Paytm receipt.</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-base font-bold text-ink block">
                    Payment Screenshot <span className="text-red-600">*</span>
                  </label>
                  <span className="text-sm font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md">
                    Required for Admin Verification
                  </span>
                </div>
                
                {!screenshotPreview ? (
                  <label className="border-2 border-dashed border-berry/35 hover:border-berry rounded-xl p-6 flex flex-col items-center justify-center gap-2 bg-blush hover:bg-berry/10 cursor-pointer transition-colors">
                    <div className="w-10 h-10 rounded-full bg-berry/15 flex items-center justify-center text-berry">
                      <Upload className="w-5 h-5" />
                    </div>
                    <span className="text-sm font-bold text-ink">Click to upload payment screenshot</span>
                    <span className="text-sm text-muted">JPEG, PNG, WebP up to 5MB (Screenshot with UTR & Amount)</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => e.target.files && processImageFile(e.target.files[0])}
                    />
                  </label>
                ) : (
                  <div className="relative inline-block bg-blush p-2 rounded-xl border border-line">
                    <img src={screenshotPreview} alt="Screenshot Preview" className="h-36 rounded-lg border border-line object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        setScreenshotPreview(null);
                        setScreenshotBase64(null);
                      }}
                      className="absolute -top-2 -right-2 bg-red-600 text-white p-1 rounded-full hover:bg-red-700 cursor-pointer shadow-md"
                      title="Remove Screenshot"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <p className="text-sm font-bold text-emerald-700 mt-1.5 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Screenshot Attached
                    </p>
                  </div>
                )}
              </div>

              <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-300 flex gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-950 font-medium leading-relaxed">
                  <strong>Verification Notice:</strong> Admin verifies both the UTR number and the payment screenshot against the bank statement before confirming your order.
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading || !upiUtr || upiUtr.length < 8 || !screenshotBase64}
                className="btn-primary w-full min-h-14!"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Payment Proof...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm Order &amp; Submit Payment Details</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};


