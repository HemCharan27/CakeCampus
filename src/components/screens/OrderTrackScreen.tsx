import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { 
  Clock, 
  MapPin, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  ChefHat, 
  PackageCheck, 
  PartyPopper,
  XCircle,
  CreditCard,
  Cake,
  ArrowLeft,
  ArrowRight,
  User,
  ShoppingBag,
  RefreshCw,
  ChevronRight
} from 'lucide-react';
import { CanonicalOrderStatus, OrderData } from '../../types';
import { API_BASE } from '../../config';

const STATUS_STEPS: { key: CanonicalOrderStatus; label: string; desc: string; icon: any }[] = [
  { key: 'PAYMENT_PENDING', label: 'Payment Pending', desc: 'Waiting for UPI payment & UTR submission', icon: CreditCard },
  { key: 'PAYMENT_SUBMITTED', label: 'Payment Submitted', desc: 'UTR submitted — awaiting admin verification', icon: Clock },
  { key: 'PAID_VERIFIED', label: 'Payment Verified', desc: 'Payment confirmed — order scheduled with baker', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing Fresh', desc: 'Artisanal cake is being baked & frosted', icon: ChefHat },
  { key: 'READY_FOR_PICKUP', label: 'Ready for Pickup', desc: 'Waiting at your pickup point', icon: PackageCheck },
  { key: 'COMPLETED', label: 'Completed', desc: 'Cake picked up by student', icon: PartyPopper },
];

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

  const getStepIndex = (status: CanonicalOrderStatus): number => {
    if (status === 'CANCELLED') return -1;
    return STATUS_STEPS.findIndex(s => s.key === status);
  };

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

  // Selected Order Object
  const activeOrder: OrderData | undefined = customerOrders.find(o => o.orderId === selectedOrderId) || customerOrders[0];
  const currentStepIdx = activeOrder ? getStepIndex(activeOrder.status) : 0;

  // 1. Not Logged In State
  if (!customerUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-blush border border-berry/30 text-berry flex items-center justify-center mx-auto shadow-md">
          <User className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="page-title">Sign In to View Orders</h1>
          <p className="text-base text-muted max-w-sm mx-auto">
            Please sign in with your student account to view your past and active cake pre-orders history.
          </p>
        </div>
        <button
          onClick={() => {
            setAuthModalMode('login');
            setIsAuthModalOpen(true);
          }}
          className="btn-primary"
        >
          <User className="w-4 h-4" />
          <span>Sign In / Register</span>
        </button>
      </div>
    );
  }

  // 2. Logged In But No Orders State
  if (!isLoading && customerOrders.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-blush border border-berry/30 text-berry flex items-center justify-center mx-auto shadow-md">
          <PackageCheck className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="page-title">No Pre-Orders Yet</h1>
          <p className="text-base text-muted max-w-sm mx-auto">
            You haven't placed any cake pre-orders yet with your account ({customerUser.email}).
          </p>
        </div>
        <button
          onClick={() => setCurrentScreen('catalog')}
          className="btn-primary"
        >
          <Cake className="w-4 h-4" />
          <span>Browse Bakery Menu</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="page space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="page-title">
            My orders
          </h1>
          <p className="text-base text-muted">
            Account: <strong>{customerUser.name}</strong> ({customerUser.email}) • {customerOrders.length} order{customerOrders.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => {
            setIsLoading(true);
            fetchCustomerOrders().finally(() => setIsLoading(false));
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-ink text-sm font-bold text-white hover:text-white hover:border-amber-400 transition-all cursor-pointer self-start sm:self-auto shadow-md"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh History</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: List of All Customer Orders */}
        <div className="lg:col-span-1 space-y-3">
          <h2 className="text-sm font-bold text-ink flex items-center justify-between">
            <span>All Account Orders</span>
            <span className="text-sm text-muted font-semibold">{customerOrders.length}</span>
          </h2>

          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {customerOrders.map((order) => {
              const isSelected = activeOrder?.orderId === order.orderId;
              const pickupDateStr = typeof order.pickupDate === 'string'
                ? order.pickupDate.split('T')[0]
                : new Date(order.pickupDate).toISOString().split('T')[0];

              return (
                <div
                  key={order.orderId}
                  onClick={() => setSelectedOrderId(order.orderId)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-white border-berry ring-2 ring-berry/20 shadow-md'
                      : 'bg-white/60 hover:bg-white border-line hover:border-berry/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-berry">
                      {order.orderId}
                    </span>
                    <span className="text-sm bg-cocoa text-white font-bold px-2.5 py-0.5 rounded-full">
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="text-sm space-y-0.5">
                    <div className="text-ink font-bold">
                      {order.items.map((i, idx) => (
                        <div key={idx}>{i.qty}x {i.cakeNameSnapshot}</div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-sm text-muted pt-1">
                      <span>Pickup: {pickupDateStr}</span>
                      <span className="font-bold text-ink">₹{order.totalAmount}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Detailed View of Selected Order */}
        {activeOrder ? (
          <div className="lg:col-span-2 space-y-6 animate-fade-in">
            {/* Header Card */}
            <div className="bg-white p-6 rounded-2xl border border-line space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-4">
                <div>
                  <span className="text-sm text-muted font-bold block">Order Reference</span>
                  <span className="text-xl font-semibold text-berry">
                    {activeOrder.orderId}
                  </span>
                </div>
                <div className="text-left sm:text-right">
                  <span className="text-sm text-muted font-bold block">Student Details</span>
                  <span className="text-sm font-bold text-ink">
                    {activeOrder.customer.name} ({activeOrder.customer.rollNumber})
                  </span>
                </div>
              </div>

              {/* Status Timeline */}
              {activeOrder.status === 'CANCELLED' || activeOrder.status === 'PAYMENT_REJECTED' ? (
                <div className="bg-berry/10 border border-line p-4 rounded-2xl flex items-center gap-3 text-ink">
                  <XCircle className="w-6 h-6 text-berry shrink-0" />
                  <div>
                    <h3 className="font-bold text-base">{activeOrder.status === 'CANCELLED' ? 'Order Cancelled' : 'Payment Rejected'}</h3>
                    <p className="text-sm text-muted">
                      {activeOrder.status === 'CANCELLED'
                        ? 'This pre-order was cancelled by administration.'
                        : `${activeOrder.payment?.rejectionReason || 'Payment could not be verified.'} You can submit corrected payment details below.`}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="py-2 space-y-4">
                  <div className="relative flex items-start justify-between">
                    {/* Progress Line */}
                    <div className="absolute top-3.5 left-4 right-4 h-1 bg-berry/15 -z-0">
                      <div 
                        className="h-full bg-berry transition-all duration-500"
                        style={{ width: `${Math.max(0, (currentStepIdx / (STATUS_STEPS.length - 1)) * 100)}%` }}
                      />
                    </div>

                    {STATUS_STEPS.map((step, idx) => {
                      const isDone = currentStepIdx >= idx;
                      const isCurrent = currentStepIdx === idx;
                      const Icon = step.icon;

                      return (
                        <div key={step.key} className="relative z-10 flex flex-col items-center group">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                            isDone 
                              ? 'bg-berry text-white shadow-md' 
                              : 'bg-white border-2 border-line text-muted'
                          } ${isCurrent ? 'ring-4 ring-berry/20 scale-110' : ''}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <span className={`text-sm mt-1.5 font-bold text-center hidden sm:block ${
                            isCurrent ? 'text-berry' : isDone ? 'text-ink' : 'text-muted'
                          }`}>
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="bg-blush p-3.5 rounded-xl border border-line text-sm text-muted text-center">
                    Current Status: <strong className="text-berry">{STATUS_STEPS[currentStepIdx]?.label || activeOrder.status}</strong>
                    <p className="text-sm text-muted mt-0.5">{STATUS_STEPS[currentStepIdx]?.desc}</p>
                  </div>
                </div>
              )}

              {(activeOrder.status === 'PAYMENT_PENDING' || activeOrder.status === 'PAYMENT_REJECTED') && (
                <div className="space-y-2">
                  <button
                    onClick={() => handlePay(activeOrder)}
                    disabled={isOpeningPayment}
                    className="btn-primary w-full min-h-14!"
                  >
                    {isOpeningPayment ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                    <span>{activeOrder.status === 'PAYMENT_PENDING' ? 'Complete Payment' : 'Resubmit Payment'}</span>
                  </button>
                  {payError?.orderId === activeOrder.orderId && (
                    <p role="alert" className="text-sm font-semibold text-red-700 text-center">{payError.message}</p>
                  )}
                </div>
              )}
            </div>

            {/* Pickup Details & Payment */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-line space-y-2.5">
                <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-berry" />
                  <span>Pickup Details</span>
                </h3>
                <div className="text-sm space-y-1.5 text-muted">
                  <p><strong>Point:</strong> <span className="text-ink font-bold">{activeOrder.pickupPoint}</span></p>
                  <p><strong>Scheduled Date:</strong> <span className="text-ink font-bold">{typeof activeOrder.pickupDate === 'string' ? activeOrder.pickupDate.split('T')[0] : ''}</span></p>
                  {activeOrder.cakeMessage && (
                    <p><strong>Cake Message:</strong> <em>"{activeOrder.cakeMessage}"</em></p>
                  )}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-line space-y-2.5">
                <h3 className="text-sm font-bold text-ink">
                  Payment Summary
                </h3>
                <div className="text-sm space-y-1 text-muted">
                  <div className="flex justify-between">
                    <span>Items Total:</span>
                    <span>₹{activeOrder.itemsTotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Campus Delivery Charge:</span>
                    <span>₹{activeOrder.deliveryCharge}</span>
                  </div>
                  <div className="flex justify-between font-bold text-base text-ink pt-1.5 border-t border-line">
                    <span>Grand Total:</span>
                    <span className="text-berry font-semibold">₹{activeOrder.totalAmount}</span>
                  </div>
                  {activeOrder.payment?.utr && (
                    <p className="text-sm text-muted pt-1">
                      UTR: {activeOrder.payment.utr}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Items Breakdown */}
            <div className="bg-white p-5 rounded-2xl border border-line space-y-3">
              <h3 className="text-sm font-bold text-ink">
                Items Included in Order
              </h3>
              <div className="divide-y divide-line text-sm">
                {activeOrder.items.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex justify-between items-start">
                    <div className="space-y-0.5">
                      <p className="font-bold text-ink">{item.qty}x {item.cakeNameSnapshot}</p>
                      <p className="text-sm text-muted">
                        {item.weightKey} • {item.flavourKey}
                        {item.toppingKeys?.length ? ` • Toppings: ${item.toppingKeys.join(', ')}` : ''}
                        {item.addOnKeys?.length ? ` • Add-ons: ${item.addOnKeys.join(', ')}` : ''}
                      </p>
                    </div>
                    <span className="font-bold text-ink">₹{item.lineTotal}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
