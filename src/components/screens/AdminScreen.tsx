import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowUp, Cake, ClipboardList, CreditCard, Eye, EyeOff, ImagePlus, Loader2, LogOut, Lock, Mail, MoreVertical, Plus, RefreshCw, Search, Store, Trash2, Upload, X } from 'lucide-react';
import { CanonicalOrderStatus, OrderData, CakeItem } from '../../types';
import { API_BASE, CHARGE_LABEL, api as callApi } from '../../config';
import { BrandLogo } from '../common/BrandLogo';
import { DietaryBadge } from '../common/DietaryBadge';
import { CakeCard } from '../common/CakeCard';
import { ChangePasswordDialog } from '../common/ChangePasswordDialog';
import { pickupDay } from './OrderTrackScreen';

const newItemSizes = (type: 'cake' | 'biscuit') =>
  (type === 'biscuit' ? ['250g Pack', '500g Pack', '1kg Box'] : ['0.5kg', '1kg', '2kg']).map(key => ({ key, price: 0 }));

// An empty id marks an item that isn't on the menu yet. Prices of 0 show as blank and must be filled in.
const blankItem = (type: 'cake' | 'biscuit'): CakeItem => ({
  id: '', name: '', description: '', images: [], isAvailable: true, category: '', itemType: type, // veg or non-veg is left out on purpose: it has to be chosen
  weights: newItemSizes(type), flavours: [{ key: 'Classic', extra: 0 }], toppings: [], addOns: []
});

// Helper to compress and convert device file into a crisp Base64 Data URL
const processImageFile = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 1200;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#fff'; // transparent areas would otherwise turn black in a JPEG
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } else {
          resolve(result);
        }
      };
      img.onerror = () => reject(new Error(`"${file.name}" can’t be opened here. Save it as a JPG or PNG and try again (iPhone HEIC photos often need this).`));
      img.src = result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};


const ALL_STATUSES: { key: CanonicalOrderStatus; label: string; badgeClass: string }[] = [
  { key: 'PAYMENT_PENDING', label: 'Waiting for payment', badgeClass: 'bg-amber-50 text-amber-900 border-amber-300' },
  { key: 'PAYMENT_SUBMITTED', label: 'Payment to check', badgeClass: 'bg-berry text-white border-berry' },
  { key: 'PAID_VERIFIED', label: 'Paid', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { key: 'PAYMENT_REJECTED', label: 'Payment rejected', badgeClass: 'bg-red-50 text-red-800 border-red-200' },
  { key: 'PREPARING', label: 'Preparing', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  { key: 'READY_FOR_PICKUP', label: 'Ready for pickup', badgeClass: 'bg-purple-50 text-purple-800 border-purple-200' },
  { key: 'COMPLETED', label: 'Completed', badgeClass: 'bg-blush text-ink border-ink/30' },
  { key: 'CANCELLED', label: 'Cancelled', badgeClass: 'bg-blush text-muted border-ink/30' },
];

const statusLabel = (key: CanonicalOrderStatus) => ALL_STATUSES.find(s => s.key === key)?.label || key;

// The server refuses these until the payment is verified
const NEEDS_VERIFIED_PAYMENT: CanonicalOrderStatus[] = ['PAID_VERIFIED', 'PREPARING', 'READY_FOR_PICKUP', 'COMPLETED'];

type ShopSettings = Record<'deliveryCharge' | 'pickupPoint', string>;
type RazorpayState = { mode: 'off' | 'test' | 'live'; webhook: boolean; keysRefused: boolean };

const ORDERS_PAGE = 100;
const amber = 'p-4 rounded-2xl bg-amber-50 text-amber-950';

interface Question {
  title: string;
  text: string;
  yes: string; // what the button does, in its own words
  no?: string;
  isPermanent?: boolean;
  wantsReason?: boolean;
}

export const AdminScreen: React.FC = () => {
  const { 
    adminToken, 
    adminUser, 
    adminMustChangePassword,
    loginAdmin, 
    logoutAdmin, 
    checkAdminAuth,
    cakes, 
    cakesError,
    fetchCakes, 
    formatPrice,
    setCurrentScreen 
  } = useApp();

  const [activeTab, setActiveTab] = useState<'orders' | 'cakes' | 'payments'>('orders');

  // Payments tab. `settings` is what the server has saved (null until it answers); `typed` is what the owner has
  // changed but not saved, kept apart so that loading again never overwrites it.
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [typed, setTyped] = useState<Partial<ShopSettings>>({});
  const [savingForm, setSavingForm] = useState<string | null>(null); // the one form being saved
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [razorpay, setRazorpay] = useState<RazorpayState | null>(null);

  // Email dispatch states
  const [sentEmailOrdersMap, setSentEmailOrdersMap] = useState<Record<string, boolean>>({});

  // Login form states
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<OrderData[] | null>(null); // null: no answer yet for this search
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [waitingPayments, setWaitingPayments] = useState(0);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [busyOrders, setBusyOrders] = useState<Record<string, string>>({}); // order ID -> what is being saved
  const [orderErrors, setOrderErrors] = useState<Record<string, string>>({});
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [isDeletingOrders, setIsDeletingOrders] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterDate, setFilterDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Add/Edit Item Modal State
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'cake' | 'biscuit'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');

  // Editing state for Full Item Editor
  const [editingCake, setEditingCake] = useState<CakeItem | null>(null);
  const [newImageUrl, setNewImageUrl] = useState('');
  // One object per opening of the editor, so a slow upload or save can tell whether its item is still the one open
  const editSession = useRef<{ original: string } | null>(null);
  const [editorBusy, setEditorBusy] = useState<{ session: object | null; doing: 'PHOTO' | 'SAVE' } | null>(null);
  const [editorError, setEditorError] = useState<{ at: 'PHOTO' | 'SAVE'; message: string } | null>(null);
  const isUploadingImage = editorBusy?.doing === 'PHOTO';
  const isSavingItem = editorBusy?.doing === 'SAVE';

  // Changes made from the menu list itself
  const [busyItems, setBusyItems] = useState<Record<string, string>>({}); // item ID -> what is being saved
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});

  const editorRef = useRef<HTMLDialogElement | null>(null);
  const editFileInputRef = useRef<HTMLInputElement | null>(null);

  const [statusNotification, setStatusNotification] = useState<string | null>(null);
  const notificationTimer = useRef(0);
  const notify = (message: string, ms = 4000) => {
    setStatusNotification(message);
    window.clearTimeout(notificationTimer.current);
    notificationTimer.current = window.setTimeout(() => setStatusNotification(null), ms);
  };

  // Asks in a dialog. Gives null for no (or Esc), and for yes the reason typed, which is '' when none was asked for.
  const questionRef = useRef<HTMLDialogElement | null>(null);
  const [question, setQuestion] = useState<Question & { answer: (reason: string | null) => void } | null>(null);
  const ask = (q: Question) => new Promise<string | null>(resolve => setQuestion({ ...q, answer: resolve }));

  // Every admin request goes through here. It returns the answer or throws an ApiError, whose message is fit to show.
  const tokenRef = useRef(adminToken);
  tokenRef.current = adminToken;
  const api = async (path: string, method = 'GET', body?: object): Promise<any> => {
    const token = tokenRef.current;
    try {
      return await callApi(`/api/admin/${path}`, { token, method, body, timeout: 60_000 }); // long enough for a photo on a slow phone
    } catch (err: any) {
      // An answer to an old session must not end the new one
      if (err.status === 401 && token === tokenRef.current) {
        setLoginError('You’ve been signed out. Please sign in again.');
        logoutAdmin();
      }
      if (err.code === 'MUST_CHANGE_PASSWORD') checkAdminAuth();
      if (err.status === 0 && method !== 'GET') err.message = 'CakeCampus didn’t answer, so this may not have been saved. Check your connection, tap Refresh and look before you try again.';
      throw err;
    }
  };

  // Saves one photo in the site's own storage and returns its permanent address
  const uploadPhoto = async (file: File): Promise<string> => {
    const { url } = await api('images', 'POST', { imageData: await processImageFile(file) });
    return `${API_BASE}${url}`;
  };

  const handleDeviceUpload = async (input: HTMLInputElement) => {
    const files = Array.from(input.files || []);
    input.value = ''; // lets the same file be picked again
    if (!files.length) return;
    const session = editSession.current;
    setEditorError(null);
    setEditorBusy({ session, doing: 'PHOTO' });
    try {
      for (const file of files) {
        const url = await uploadPhoto(file);
        if (session !== editSession.current) return; // that item was closed; another may be open now
        setEditingCake(prev => prev ? { ...prev, images: [...prev.images, url] } : null);
      }
    } catch (err: any) {
      if (session === editSession.current) setEditorError({ at: 'PHOTO', message: err.message });
    } finally {
      setEditorBusy(prev => prev?.session === session ? null : prev);
    }
  };

  // Saves one change made from the menu list. A failure is shown on that item.
  const saveItem = async (id: string, doing: string, save: () => Promise<unknown>, done: string) => {
    setItemErrors(({ [id]: _, ...rest }) => rest);
    setBusyItems(prev => ({ ...prev, [id]: doing }));
    try {
      await save();
      notify(done);
      await fetchCakes(true);
      return true;
    } catch (err: any) {
      setItemErrors(prev => ({ ...prev, [id]: err.message }));
      return false;
    } finally {
      setBusyItems(({ [id]: _, ...rest }) => rest);
    }
  };

  // Swaps an item's main photo and saves it straight away
  const handleChangeCover = (cake: CakeItem, input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    const id = cake.id || cake._id;
    if (!file || !id) return;
    saveItem(id, 'PHOTO', async () => api(`cakes/${id}`, 'PATCH', { images: [await uploadPhoto(file), ...cake.images.slice(1)] }), `New photo saved for ${cake.name}.`);
  };

  // Loads the newest orders again, as many as are on the page. Only the answer to the latest request counts.
  const orderRequest = useRef(0);
  const wantedOrders = useRef(ORDERS_PAGE);
  const fetchOrders = async () => {
    const request = ++orderRequest.current;
    setIsLoadingOrders(true);
    try {
      const list = new Map<string, OrderData>();
      let page, before = '', sizeBefore;
      do {
        sizeBefore = list.size;
        const params = new URLSearchParams({ limit: String(Math.min(200, wantedOrders.current)) });
        if (filterStatus !== 'ALL') params.set('status', filterStatus);
        if (filterDate) params.set('pickupDate', filterDate);
        if (searchQuery.trim()) params.set('search', searchQuery.trim());
        if (before) params.set('before', before);
        page = await api(`orders?${params}`);
        if (request !== orderRequest.current) return;
        for (const order of page.orders as OrderData[]) { list.set(order.orderId, order); before = order.createdAt; }
      } while (page.hasMore && list.size < wantedOrders.current && list.size > sizeBefore);
      setOrders([...list.values()]);
      setHasMoreOrders(page.hasMore);
      setWaitingPayments(page.waitingPayments);
      setOrdersError(null);
    } catch (err: any) {
      if (request === orderRequest.current) setOrdersError(err.message);
    } finally {
      if (request === orderRequest.current) setIsLoadingOrders(false);
    }
  };

  // For use after a wait: the search or filter may have changed since
  const refreshOrders = useRef(fetchOrders);
  refreshOrders.current = fetchOrders;

  const settingsRequest = useRef(0);
  const fetchSettings = async () => {
    const request = ++settingsRequest.current;
    setSettingsError(null);
    try {
      const general = await api('settings');
      if (request !== settingsRequest.current) return;
      setSettings({
        deliveryCharge: String(general.settings.find((s: { key: string }) => s.key === 'DELIVERY_CHARGE')?.value ?? ''),
        pickupPoint: general.pickupPoint || ''
      });
      setRazorpay(general.payments);
    } catch (err: any) {
      if (request === settingsRequest.current) setSettingsError(err.message);
    }
  };

  // Saves one form on the Payments tab. `saved` is what the settings become; those boxes stop counting as typed.
  const saveSettings = async (form: string, save: () => Promise<unknown>, saved: Partial<ShopSettings>, done: string) => {
    setFormErrors(({ [form]: _, ...rest }) => rest);
    setSavingForm(form);
    try {
      await save();
      setSettings(prev => prev && { ...prev, ...saved });
      setTyped(prev => Object.fromEntries(Object.entries(prev).filter(([key]) => !(key in saved))));
      notify(done);
      fetchSettings();
      return true;
    } catch (err: any) {
      setFormErrors(prev => ({ ...prev, [form]: err.message }));
      return false;
    } finally {
      setSavingForm(null);
    }
  };

  // Saves one change to one order. A failure is shown on that order's card.
  const saveOrder = async (order: OrderData, doing: string, path: string, method: string, body: object | undefined, done: string) => {
    const id = order.orderId;
    const replaceOrder = (next: OrderData) => setOrders(prev => prev && prev.map(o => o.orderId === id ? next : o));
    // A list asked for before this change would bring back the old status
    orderRequest.current++;
    setIsLoadingOrders(false);
    setOrderErrors(({ [id]: _, ...rest }) => rest);
    setBusyOrders(prev => ({ ...prev, [id]: doing }));
    try {
      const data = await api(`orders/${id}/${path}`, method, body);
      if (data.order) replaceOrder(data.order);
      notify(done);
      refreshOrders.current();
      return true;
    } catch (err: any) {
      if (err.data?.order) replaceOrder(err.data.order); // someone else changed it first: show what it is now
      setOrderErrors(prev => ({ ...prev, [id]: err.message }));
      return false;
    } finally {
      setBusyOrders(({ [id]: _, ...rest }) => rest);
    }
  };

  const handleSendConfirmationEmail = async (order: OrderData) => {
    const sent = await saveOrder(order, 'EMAIL', 'send-confirmation-email', 'POST', undefined, `Order details emailed to ${order.customer.email}.`);
    if (sent) setSentEmailOrdersMap(prev => ({ ...prev, [order.orderId]: true }));
  };

  const signedIn = !!(adminToken && adminUser) && !adminMustChangePassword;

  useEffect(() => {
    if (!signedIn) return;
    fetchSettings();
    fetchCakes(true);
  }, [signedIn]);

  // A new search or filter starts a new list, with nothing ticked: Delete must never reach an order you can't see
  useEffect(() => {
    orderRequest.current++;
    wantedOrders.current = ORDERS_PAGE;
    setOrders(null);
    setHasMoreOrders(false);
    setOrdersError(null);
    setOrderErrors({});
    setDeleteError(null);
    setSelectedOrderIds([]);
    if (!signedIn) { setWaitingPayments(0); return; }
    setIsLoadingOrders(true);
    const timer = setTimeout(fetchOrders, searchQuery ? 300 : 0);
    return () => clearTimeout(timer);
  }, [signedIn, filterStatus, filterDate, searchQuery]);

  // New orders and payments appear by themselves: every minute, and when you come back to this tab
  const autoRefresh = useRef(() => {});
  autoRefresh.current = () => {
    if (document.visibilityState === 'visible' && !isLoadingOrders && !isDeletingOrders && !isChangingPassword && !Object.keys(busyOrders).length) fetchOrders();
  };
  useEffect(() => {
    if (!signedIn) return;
    const refresh = () => autoRefresh.current();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [signedIn]);

  useEffect(() => {
    const before = document.title;
    return () => { document.title = before; };
  }, []);
  useEffect(() => {
    document.title = `${waitingPayments ? `(${waitingPayments}) ` : ''}Admin | CakeCampus`;
  }, [waitingPayments]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);
    const res = await loginAdmin(emailInput.trim(), passwordInput);
    if (!res.success) {
      setLoginError(res.error || 'Invalid admin email or password.');
    }
    setIsLoggingIn(false);
  };

  const refundHow = ({ payment }: OrderData) => payment?.test ? 'It was a test payment, so there is nothing to refund.'
    : payment?.razorpayPaymentId ? `Refund it in the Razorpay dashboard: payment ${payment.razorpayPaymentId}.`
    : 'They paid you by UPI, so send it back from your UPI app.';
  const describe = (order: OrderData) => `${order.orderId} (${order.customer.name}, ${formatPrice(order.totalAmount)})`;

  const handleVerifyPayment = async (order: OrderData) => {
    const yes = await ask({
      title: 'Is the money in your account?',
      text: `Look for ${formatPrice(order.totalAmount)}${order.payment?.utr ? ` with payment reference ${order.payment.utr}` : ''}. Verifying marks ${order.orderId} (${order.customer.name}) as paid.`,
      yes: 'Verify', no: 'Not yet'
    });
    if (yes !== null) saveOrder(order, 'VERIFY', 'verify-payment', 'PATCH', { decision: 'VERIFY' }, `Payment for ${order.orderId} verified.`);
  };

  const handleRejectPayment = async (order: OrderData) => {
    const rejectionReason = await ask({ title: 'Reject this payment?', text: `${describe(order)}. The customer will see your reason.`, yes: 'Reject', no: 'Go back', wantsReason: true });
    if (rejectionReason !== null) saveOrder(order, 'REJECT', 'verify-payment', 'PATCH', { decision: 'REJECT', rejectionReason }, `Payment for ${order.orderId} rejected.`);
  };

  const handleStatusChange = async (order: OrderData, status: CanonicalOrderStatus) => {
    if (status === 'PAYMENT_REJECTED' && order.status === 'PAYMENT_SUBMITTED') return handleRejectPayment(order); // asks for the reason
    const paid = order.payment?.verificationStatus === 'VERIFIED';
    const question: Question | null =
      status === 'COMPLETED' ? { title: 'Mark as completed?', text: `${describe(order)}. Do this once the customer has collected it.`, yes: 'Completed' }
      : status === 'CANCELLED' ? { title: 'Cancel this order?', text: `${describe(order)}.${paid ? ` This customer has paid, and cancelling here does not send the money back. ${refundHow(order)}` : ''}`, yes: 'Cancel order', no: 'Keep order' }
      : !NEEDS_VERIFIED_PAYMENT.includes(status) ? { title: `Change to “${statusLabel(status)}”?`, text: `${describe(order)} is now “${statusLabel(order.status)}”.${paid ? ' Its payment was verified, and you would have to verify it again.' : ''}`, yes: 'Change' }
      : null;
    if (question && await ask(question) === null) return;
    saveOrder(order, 'STATUS', 'status', 'PATCH', { status, from: order.status }, `${order.orderId} is now: ${statusLabel(status)}`);
  };

  const handleDeleteSelectedOrders = async () => {
    const count = `${tickedOrders.length} ${tickedOrders.length === 1 ? 'order' : 'orders'}`;
    const names = tickedOrders.slice(0, 5).map(o => `${o.orderId} ${o.customer.name}`).join(', ');
    if (await ask({ title: `Delete ${count} for good?`, text: `${names}${tickedOrders.length > 5 ? ` and ${tickedOrders.length - 5} more` : ''}. This can’t be undone.`, yes: `Delete ${tickedOrders.length}`, no: 'Keep', isPermanent: true }) === null) return;
    orderRequest.current++;
    setIsLoadingOrders(false);
    setDeleteError(null);
    setIsDeletingOrders(true);
    try {
      await api('orders', 'DELETE', { orderIds: tickedOrders.map(o => o.orderId) });
      setSelectedOrderIds([]);
      notify(`${count} deleted.`);
      refreshOrders.current();
    } catch (err: any) {
      setDeleteError(err.message);
    } finally {
      setIsDeletingOrders(false);
    }
  };

  const handleToggleAvailability = (cake: CakeItem) => {
    const id = (cake.id || cake._id)!;
    saveItem(id, 'VISIBLE', () => api(`cakes/${id}`, 'PATCH', { isAvailable: !cake.isAvailable }), `${cake.name} is now ${cake.isAvailable ? 'hidden from customers' : 'on the menu'}.`);
  };

  const isNewItem = !!editingCake && !(editingCake.id || editingCake._id);
  const hasUnsavedItem = !!editingCake && (!!editorBusy || !!newImageUrl.trim() || JSON.stringify(editingCake) !== editSession.current?.original);

  const handleOpenEdit = (cake: CakeItem) => {
    const original = JSON.stringify(cake);
    editSession.current = { original };
    setEditingCake(JSON.parse(original)); // a copy, so edits don't touch the list until saved
    setNewImageUrl('');
    setEditorBusy(null);
    setEditorError(null);
  };

  const closeEditor = () => {
    editSession.current = null;
    editorRef.current?.close(); // puts the focus back on the button that opened it
    setEditingCake(null);
  };

  // Esc, X, Cancel and Back all come through here
  const leaveEditor = async () => {
    if (signedIn && hasUnsavedItem && await ask({ title: 'Leave without saving?', text: `Your changes to ${editingCake!.name || 'this item'} are not saved.`, yes: 'Leave', no: 'Keep editing' }) === null) return;
    closeEditor();
  };
  const leaveEditorRef = useRef(leaveEditor);
  leaveEditorRef.current = leaveEditor;

  // While the editor is open it has its own step in the browser's history, so Back closes it instead of leaving the page
  const isEditorOpen = !!editingCake;
  useEffect(() => {
    if (!isEditorOpen) return;
    const addStep = () => window.history.pushState({ screen: 'admin' }, '');
    const onBack = (e: PopStateEvent) => {
      e.stopImmediatePropagation(); // the rest of the site must not treat this as a page change
      addStep(); // stay until the owner has answered
      if (questionRef.current?.open) questionRef.current.close(); else leaveEditorRef.current();
    };
    addStep();
    window.addEventListener('popstate', onBack, true);
    return () => {
      window.removeEventListener('popstate', onBack, true);
      window.addEventListener('popstate', e => e.stopImmediatePropagation(), { capture: true, once: true });
      window.history.back();
    };
  }, [isEditorOpen]);

  useEffect(() => {
    if (!hasUnsavedItem) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault(); // refreshing or closing the tab
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedItem]);

  const handleSaveEditedCake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCake) return;

    const session = editSession.current;
    const id = editingCake.id || editingCake._id;
    const name = editingCake.name.trim();
    const link = newImageUrl.trim(); // pasted, but "Add link" wasn't tapped

    setEditorError(null);
    setEditorBusy({ session, doing: 'SAVE' });
    try {
      await api(`cakes${id ? `/${id}` : ''}`, id ? 'PATCH' : 'POST', {
        name,
        description: editingCake.description.trim(),
        category: editingCake.category,
        itemType: editingCake.itemType || 'cake',
        dietary: editingCake.dietary,
        images: link ? [...editingCake.images, link] : editingCake.images,
        weights: editingCake.weights,
        flavours: editingCake.flavours,
        toppings: editingCake.toppings,
        addOns: editingCake.addOns,
        isAvailable: editingCake.isAvailable
      });
      if (session === editSession.current) closeEditor();
      notify(id ? `Changes to ${name} saved.` : `${name} added${editingCake.isAvailable ? ' to the menu' : ', hidden from customers'}.`);
      fetchCakes(true);
    } catch (err: any) {
      if (session === editSession.current) setEditorError({ at: 'SAVE', message: err.message });
      else notify(`${name} was not saved. ${err.message}`, 10_000);
    } finally {
      setEditorBusy(prev => prev?.session === session ? null : prev);
    }
  };

  const handleDeleteItem = async (cake: CakeItem) => {
    const id = (cake.id || cake._id)!;
    if (await ask({ title: `Delete ${cake.name}?`, text: 'This can’t be undone. To take it off the menu for a while, hide it instead.', yes: 'Delete', no: 'Keep', isPermanent: true }) === null) return;
    const session = editSession.current;
    const deleted = await saveItem(id, 'DELETE', () => api(`cakes/${id}`, 'DELETE'), `${cake.name} deleted.`);
    if (deleted && session && session === editSession.current) closeEditor();
  };

  const passwordChanged = () => {
    setIsChangingPassword(false);
    notify('Password changed. Use the new one next time you sign in.', 6000);
  };

  // Signed in on this device, but the server hasn't confirmed it yet or can't be reached
  if (adminToken && !adminUser) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-4">
        <div className="panel w-full max-w-sm p-5 sm:p-7 space-y-4">
          <h1 className="font-serif text-3xl">Opening the admin page…</h1>
          <p className="text-muted">If this takes long, check your connection and try again.</p>
          <button onClick={checkAdminAuth} className="btn-primary w-full">Try again</button>
          <button onClick={logoutAdmin} className="w-full min-h-11 font-semibold text-muted hover:text-ink">Sign out</button>
        </div>
      </main>
    );
  }

  if (!adminUser || !adminToken) {
    return (
      <main className="min-h-dvh flex flex-col items-center justify-center p-4">
        <form onSubmit={handleLoginSubmit} className="panel w-full max-w-sm p-5 sm:p-7 space-y-4">
          <div>
            <BrandLogo />
            <h1 className="font-serif text-3xl mt-4">Admin sign in</h1>
          </div>
          {loginError && <p role="alert" className="notice-error">{loginError}</p>}
          <label className="block"><span className="label">Email</span>
            <input type="email" autoComplete="username" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} maxLength={254} className="field" required />
          </label>
          <label className="block"><span className="label">Password</span>
            <input type="password" autoComplete="current-password" value={passwordInput} onChange={(e) => setPasswordInput(e.target.value)} minLength={4} maxLength={128} className="field" required />
          </label>
          <button type="submit" disabled={isLoggingIn} className="btn-primary w-full">{isLoggingIn && <Loader2 className="w-4 h-4 animate-spin" />}Sign in</button>
          <button type="button" onClick={() => setCurrentScreen('home')} className="w-full min-h-11 font-semibold text-muted hover:text-ink">Go to the shop</button>
        </form>
      </main>
    );
  }

  if (adminMustChangePassword) return <ChangePasswordDialog onChanged={passwordChanged} />;

  // A ticked order that has left the list no longer counts
  const tickedOrders = (orders || []).filter(o => selectedOrderIds.includes(o.orderId));

  const tabs = [
    { key: 'orders', label: 'Orders', icon: ClipboardList },
    { key: 'cakes', label: 'Menu', icon: Cake },
    { key: 'payments', label: 'Payments', icon: CreditCard }
  ] as const;
  const actions = [
    { label: 'Open the shop', icon: Store, onClick: () => setCurrentScreen('home') },
    { label: 'Change password', icon: Lock, onClick: () => setIsChangingPassword(true) },
    { label: 'Sign out', icon: LogOut, onClick: logoutAdmin }
  ];

  const searchBox = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="relative block flex-1 min-w-0">
      <span className="sr-only">{label}</span>
      <Search className="w-5 h-5 text-muted absolute left-4 top-1/2 -translate-y-1/2" />
      <input type="search" placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} maxLength={200} className="field pl-12!" />
    </label>
  );
  const chip = (active: boolean) => `min-h-11 px-4 rounded-full border whitespace-nowrap font-semibold ${active ? 'berry border-transparent' : 'glass border-ink/25 hover:border-ink'}`;

  // Sizes, flavours, toppings and extras are all a name and an amount
  const optionRows = (field: 'weights' | 'flavours' | 'toppings' | 'addOns', title: string, addLabel: string, placeholder: string) => {
    const amountKey = field === 'weights' ? 'price' : 'extra';
    const rows = editingCake![field] as any[];
    const setRows = (next: any[]) => setEditingCake({ ...editingCake!, [field]: next });
    const setRow = (idx: number, change: object) => setRows(rows.map((r, i) => i === idx ? { ...r, ...change } : r));
    const canRemove = field === 'toppings' || field === 'addOns' || rows.length > 1;
    return (
      <fieldset className="border-t border-line pt-5">
        <legend className="sr-only">{title}</legend>
        <h3 aria-hidden className="font-serif text-xl mb-2">{title}</h3>
        <div className="space-y-2">
          {rows.map((row, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input type="text" aria-label={`${title}, name ${idx + 1}`} placeholder={placeholder} value={row.key} onChange={(e) => setRow(idx, { key: e.target.value })} required maxLength={50} className="field flex-1 min-w-0" />
              <span className="font-semibold text-muted">{field === 'weights' ? '₹' : '+₹'}</span>
              <input
                type="number"
                aria-label={field === 'weights' ? `Price for ${row.key || 'this size'}` : `Extra charge for ${row.key || 'this option'}`}
                placeholder={field === 'weights' ? 'Price' : undefined}
                value={field === 'weights' ? row.price || '' : row.extra}
                onChange={(e) => setRow(idx, { [amountKey]: Number(e.target.value) })}
                required min={0} max={100000} className="field w-24! px-3!"
              />
              {canRemove
                ? <button type="button" onClick={() => setRows(rows.filter((_, i) => i !== idx))} aria-label={`Remove ${row.key || 'this row'}`} className="icon-btn text-muted hover:text-berry"><Trash2 className="w-5 h-5" /></button>
                : <span className="w-11 shrink-0" />}
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setRows([...rows, { key: '', [amountKey]: 0 }])} className="min-h-11 mt-1 inline-flex items-center gap-1.5 font-semibold text-berry"><Plus className="w-5 h-5" />{addLabel}</button>
      </fieldset>
    );
  };

  const settingBox = (key: keyof ShopSettings) => ({
    value: typed[key] ?? settings?.[key] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTyped(prev => ({ ...prev, [key]: e.target.value }))
  });
  const oneSettingForm = (key: 'deliveryCharge' | 'pickupPoint', label: string, hint: string, input: React.ComponentProps<'input'>, save: (value: string) => Promise<unknown>, done: string) => {
    const box = settingBox(key);
    return (
      <form onSubmit={e => { e.preventDefault(); const value = box.value.trim(); saveSettings(key, () => save(value), { [key]: value }, done); }} className="panel p-4 sm:p-5">
        <fieldset disabled={!settings || !!savingForm}>
          <label className="label" htmlFor={`setting-${key}`}>{label}</label>
          <div className="flex gap-2">
            <input id={`setting-${key}`} aria-describedby={`hint-${key}`} {...input} {...box} required className="field" />
            <button type="submit" className="btn-line">{savingForm === key ? 'Saving…' : 'Save'}</button>
          </div>
          <p id={`hint-${key}`} className="text-sm text-muted mt-1.5">{hint}</p>
          {formErrors[key] && <p role="alert" className="notice-error mt-3">{formErrors[key]}</p>}
        </fieldset>
      </form>
    );
  };

  const orderCard = (order: OrderData) => {
    const status = ALL_STATUSES.find(s => s.key === order.status) || ALL_STATUSES[0];
    const isPaid = order.status === 'COMPLETED' || order.status === 'PAID_VERIFIED';
    const paymentVerified = order.payment?.verificationStatus === 'VERIFIED';
    const busy = busyOrders[order.orderId];
    const error = orderErrors[order.orderId];
    return (
      <li key={order.orderId} className={`panel p-4 flex flex-col gap-3 ${order.status === 'PAYMENT_SUBMITTED' ? 'border-berry!' : ''}`}>
        <div className="flex flex-wrap items-center gap-1">
          <label className="w-11 h-11 -ml-3 flex items-center justify-center">
            <input type="checkbox" aria-label={`Select order ${order.orderId}`} checked={selectedOrderIds.includes(order.orderId)} disabled={isDeletingOrders}
              onChange={(e) => setSelectedOrderIds(prev => e.target.checked ? [...prev, order.orderId] : prev.filter(id => id !== order.orderId))} className="w-5 h-5 accent-berry" />
          </label>
          <h3 className="flex-1 font-bold whitespace-nowrap">{order.orderId}</h3>
          {order.payment?.test && <span className="px-2 py-1 rounded-lg border text-sm font-semibold whitespace-nowrap bg-amber-50 text-amber-900 border-amber-300">Test</span>}
          <span className={`px-2 whitespace-nowrap py-1 rounded-lg border text-sm font-semibold ${status.badgeClass}`}>{status.label}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <p><span className="block font-semibold text-base">{order.customer.name}</span><span className="block text-muted">{order.customer.rollNumber}</span><a href={`tel:${order.customer.phone}`} className="inline-flex items-center min-h-11 text-berry font-semibold">{order.customer.phone}</a></p>
          <p><span className="block font-semibold text-base">{pickupDay(order.pickupDate)}</span><span className="block text-muted">{order.pickupPoint || 'CakeCampus Point'}{order.college && `, ${order.college}`}</span></p>
        </div>

        <ul className="border-t border-line pt-3">
          {order.items.map((i, idx) => (
            <li key={idx} className="mb-1.5"><span className="font-semibold">{i.qty} × {i.cakeNameSnapshot}</span><span className="block text-sm text-muted">{[i.weightKey, i.flavourKey, ...(i.toppingKeys || []), ...(i.addOnKeys || [])].join(', ')}</span></li>
          ))}
          {order.cakeMessage && <li className="mt-2 px-3 py-2 rounded-lg bg-cream text-sm">Write on cake: <strong>{order.cakeMessage}</strong></li>}
        </ul>

        <div className="mt-auto border-t border-line pt-3 flex items-center gap-3">
          <p className="flex-1 min-w-0"><span className="block text-xl font-bold">{formatPrice(order.totalAmount)}</span>
            <span className="block text-sm text-muted wrap-anywhere">{order.payment?.utr ? <>Payment reference <strong className="text-ink">{order.payment.utr}</strong></> : 'Not paid yet'}</span></p>
        </div>
        {order.payment?.late && !['COMPLETED', 'CANCELLED'].includes(order.status) && <p className="p-4 rounded-2xl bg-amber-50 text-amber-950"><strong>Payment came after the 6 PM cutoff.</strong> Check that you can still make it in time.</p>}
        {order.status === 'CANCELLED' && paymentVerified && <p className="p-4 rounded-2xl bg-amber-50 text-amber-950"><strong>This customer paid {formatPrice(order.totalAmount)}.</strong> {refundHow(order)}</p>}

        {error && <p role="alert" className="notice-error">{error}</p>}
        {order.status === 'PAYMENT_SUBMITTED' && (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => handleRejectPayment(order)} disabled={!!busy} className="btn-line">{busy === 'REJECT' && <Loader2 className="w-4 h-4 animate-spin" />}{busy === 'REJECT' ? 'Rejecting…' : 'Reject'}</button>
            <button onClick={() => handleVerifyPayment(order)} disabled={!!busy} className="btn-primary bg-emerald-700! hover:bg-emerald-800!">{busy === 'VERIFY' && <Loader2 className="w-4 h-4 animate-spin" />}{busy === 'VERIFY' ? 'Verifying…' : 'Verify'}</button>
          </div>
        )}

        <div className="flex gap-2">
          <label className="flex-1 min-w-0"><span className="sr-only">Status of order {order.orderId}</span>
            <select value={order.status} disabled={!!busy} onChange={(e) => handleStatusChange(order, e.target.value as CanonicalOrderStatus)} className="field px-3! font-semibold disabled:opacity-50">
              {ALL_STATUSES.map(s => <option key={s.key} value={s.key} disabled={!paymentVerified && NEEDS_VERIFIED_PAYMENT.includes(s.key)}>{s.label}</option>)}
            </select>
          </label>
          {isPaid && (
            <button onClick={() => handleSendConfirmationEmail(order)} disabled={!!busy} title={`Email the order details to ${order.customer.email}`} className="btn-line px-3!">
              {busy === 'EMAIL' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}{sentEmailOrdersMap[order.orderId] ? 'Sent' : 'Email'}
            </button>
          )}
        </div>
        {order.status === 'PAYMENT_PENDING' && order.payment?.upiId && (
          <p className="text-sm text-muted">This order is from before online payment. If you find the money in your UPI app, choose “Payment to check”, then tap Verify.</p>
        )}
      </li>
    );
  };

  const moreFailed = !!orders && orders.length >= ORDERS_PAGE && wantedOrders.current > orders.length; // then the message goes by the button
  const loadProblem = (title: string, detail: string, hasOldData: boolean, retry: () => void, isTrying = false) => hasOldData
    ? (
      <div role="alert" className="notice-error flex items-center justify-between gap-3">
        <p><strong>{title}.</strong> What you see may be out of date. {detail}</p>
        <button onClick={retry} disabled={isTrying} className="min-h-11 shrink-0 font-bold underline underline-offset-4">{isTrying ? 'Trying…' : 'Try again'}</button>
      </div>
    ) : (
      <div role="alert" className="py-14 text-center space-y-4">
        <p className="text-xl font-bold">{title}</p>
        <p className="text-muted">{detail}</p>
        <button onClick={retry} disabled={isTrying} className="btn-line">{isTrying ? 'Trying…' : 'Try again'}</button>
      </div>
    );
  const ordersProblem = ordersError && loadProblem('Couldn’t load orders', ordersError, !!orders, fetchOrders, isLoadingOrders);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      {/* Phones: a bar at the top and tabs at the bottom. Computers: everything in the sidebar. */}
      <header className="sticky top-0 lg:top-4 z-30 m-2.5 mb-0 lg:m-4 lg:mr-0 rounded-[1.75rem] glass max-lg:backdrop-filter-none! max-lg:bg-white/90! lg:h-[calc(100dvh-2rem)] flex lg:flex-col items-center lg:items-stretch px-4 lg:p-4 h-14 lg:gap-6">
        <p className="flex-1 lg:flex-none lg:px-3 lg:pt-2"><BrandLogo /> <span className="lg:block lg:text-sm lg:mt-1 text-muted">admin</span></p>
        <nav aria-label="Admin" className="fixed lg:static max-lg:glass-bar bottom-[calc(0.625rem+env(safe-area-inset-bottom))] inset-x-2.5 rounded-[2rem] grid grid-cols-3 lg:grid-cols-1 lg:gap-1">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => { setActiveTab(key); window.scrollTo(0, 0); }} aria-current={activeTab === key ? 'page' : undefined}
              className={`h-16 lg:h-12 lg:px-3 flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1 lg:gap-3 text-xs lg:text-base font-semibold lg:rounded-full lg:px-4! focus-visible:-outline-offset-2! ${activeTab === key ? 'text-berry lg:bg-cream' : 'text-muted hover:text-ink'}`}>
              <Icon className="w-5 h-5" />
              <span className="flex items-center gap-1.5">{label}{key === 'orders' && waitingPayments > 0 && <span className="bg-berry text-white text-xs font-bold min-w-5 h-5 px-1 rounded-full flex items-center justify-center">{waitingPayments}<span className="sr-only"> payments to check</span></span>}</span>
            </button>
          ))}
        </nav>
        <div className="hidden lg:block mt-auto">
          <p className="px-3 mb-2 text-sm text-muted truncate" title={adminUser.email}>{adminUser.email}</p>
          {actions.map(({ label, icon: Icon, onClick }) => <button key={label} onClick={onClick} className="w-full h-11 px-3 rounded-full flex items-center gap-3 text-muted hover:text-ink hover:bg-cream"><Icon className="w-5 h-5" />{label}</button>)}
        </div>
        <details className="lg:hidden relative" onClick={e => { if ((e.target as HTMLElement).closest('[data-close]')) e.currentTarget.open = false; }}>
          <summary aria-label="More" className="w-11 h-11 -mr-3 flex items-center justify-center list-none [&::-webkit-details-marker]:hidden"><MoreVertical className="w-5 h-5" /></summary>
          <div className="absolute right-0 top-full w-60 rounded-3xl bg-white/95 border border-line p-2 shadow-xl text-ink">
            <p className="px-3 py-2 text-sm text-muted truncate">{adminUser.email}</p>
            {actions.map(({ label, icon: Icon, onClick }) => <button key={label} data-close onClick={onClick} className="w-full h-11 px-3 rounded-xl flex items-center gap-3 hover:bg-blush"><Icon className="w-5 h-5 text-muted" />{label}</button>)}
          </div>
        </details>
      </header>

      <main className="w-full max-w-6xl p-4 sm:p-8 pb-28 lg:pb-10 space-y-4">
        <div className="flex items-center gap-2 min-h-12">
          <h1 className="title-glass mr-auto text-3xl md:text-4xl">{tabs.find(t => t.key === activeTab)!.label}</h1>
          <button onClick={() => { fetchOrders(); fetchCakes(true); fetchSettings(); }} disabled={isLoadingOrders} aria-label="Refresh" title="Refresh" className="icon-btn glass border border-ink/25"><RefreshCw className={`w-5 h-5 ${isLoadingOrders ? 'animate-spin' : ''}`} /></button>
          {activeTab === 'cakes' && <button onClick={() => handleOpenEdit(blankItem(catalogFilter === 'biscuit' ? 'biscuit' : 'cake'))} className="btn-primary px-4!"><Plus className="w-5 h-5" />Add new item</button>}
        </div>

        {razorpay?.mode === 'off' && <p className={amber}><strong>Ordering is paused because Razorpay isn’t connected.</strong> Customers can see the menu but can’t order. Add your Razorpay keys in Vercel to start.</p>}
        {razorpay?.keysRefused && <p role="alert" className="notice-error"><strong>Razorpay doesn’t accept your saved keys, so nobody can order.</strong> Check the Key ID and Key Secret in Vercel.</p>}
        {razorpay?.mode === 'test' && <p className={amber}><strong>Practice mode: these are Razorpay’s test keys.</strong> Orders marked “Test” look paid, but no money arrives. Change to your live keys for real sales.</p>}
        {razorpay && razorpay.mode !== 'off' && !razorpay.webhook && <p className={amber}><strong>The Razorpay webhook secret is missing.</strong> If a customer closes the page too early, their payment may not show here. Add the secret in Vercel.</p>}

        {isChangingPassword && (
          <ChangePasswordDialog
            onClose={() => setIsChangingPassword(false)}
            onChanged={passwordChanged}
          />
        )}

        {/* Fixed, so a message is seen however far down the page you are */}
        <div role="status" className="fixed z-40 inset-x-3 top-16 lg:top-auto lg:bottom-6 lg:left-auto lg:right-6 lg:w-96 pointer-events-none">
          {statusNotification && <p className="p-4 rounded-2xl bg-emerald-800 text-white font-semibold shadow-xl">{statusNotification}</p>}
        </div>

        {activeTab === 'orders' ? (
          <>
            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap py-1" role="group" aria-label="Order status">
              {[{ key: 'ALL', label: 'All' }, ...ALL_STATUSES].map(s => <button key={s.key} onClick={() => setFilterStatus(s.key)} aria-pressed={filterStatus === s.key} className={chip(filterStatus === s.key)}>{s.label}{s.key === 'PAYMENT_SUBMITTED' && waitingPayments > 0 && ` (${waitingPayments})`}</button>)}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {searchBox('Search order ID, name, roll number or phone', searchQuery, setSearchQuery)}
              <div className="flex gap-2">
                <label className="flex-1 sm:w-64 flex items-center gap-2"><span className="text-sm font-semibold whitespace-nowrap pl-1">Pickup</span><input type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} className="field px-3!" /></label>
                {filterDate && <button onClick={() => setFilterDate('')} className="btn-line px-3!">Clear date</button>}
              </div>
            </div>

            <div className="panel px-4 flex items-center justify-between gap-3 min-h-11">
              <label className="flex items-center gap-2.5 min-h-11 px-1">
                <input type="checkbox" className="w-5 h-5 accent-berry" disabled={!orders?.length || isDeletingOrders} checked={!!orders?.length && tickedOrders.length === orders.length} onChange={(e) => setSelectedOrderIds(e.target.checked ? orders!.map(o => o.orderId) : [])} />
                Select all {orders?.length || 0}{hasMoreOrders && ' shown'}
              </label>
              {tickedOrders.length > 0 && <button onClick={handleDeleteSelectedOrders} disabled={isDeletingOrders} className="btn-primary min-h-11! bg-red-700! hover:bg-red-800!"><Trash2 className="w-4 h-4" />{isDeletingOrders ? 'Deleting…' : `Delete ${tickedOrders.length}`}</button>}
            </div>

            {deleteError && <p role="alert" className="notice-error">{deleteError}</p>}

            {!moreFailed && ordersProblem}
            {orders?.length
              ? <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{orders.map(orderCard)}</ul>
              : !ordersError && <p role="status" className="panel py-16 px-4 text-center text-muted">{orders ? 'No orders here. Try another search, status or date.' : 'Loading orders…'}</p>}
            {hasMoreOrders && orders && (
              <button onClick={() => { wantedOrders.current = orders.length + ORDERS_PAGE; fetchOrders(); }} disabled={isLoadingOrders} className="btn-line w-full">{isLoadingOrders && <Loader2 className="w-4 h-4 animate-spin" />}{isLoadingOrders ? 'Loading…' : 'Load more orders'}</button>
            )}
            {moreFailed && ordersProblem}
          </>
        ) : activeTab === 'cakes' ? (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex gap-2" role="group" aria-label="Item type">
                {([['all', 'All', cakes.length], ['cake', 'Cakes', cakes.filter(c => (c.itemType || 'cake') === 'cake').length], ['biscuit', 'Biscuits', cakes.filter(c => c.itemType === 'biscuit').length]] as const).map(([key, label, count]) => (
                  <button key={key} onClick={() => setCatalogFilter(key)} aria-pressed={catalogFilter === key} className={`flex-1 sm:flex-none px-3! ${chip(catalogFilter === key)}`}>{label} ({count})</button>
                ))}
              </div>
              {searchBox('Search the menu', catalogSearch, setCatalogSearch)}
            </div>

            {cakesError && loadProblem('Couldn’t load the menu', 'Check your connection and try again.', cakes.length > 0, () => fetchCakes(true))}
            <ul className="panel divide-y divide-line">
              {cakes
                .filter(cake => {
                  const q = catalogSearch.trim().toLowerCase();
                  return (catalogFilter === 'all' || (cake.itemType || 'cake') === catalogFilter) &&
                    (!q || [cake.name, cake.description, cake.category].some(t => t?.toLowerCase().includes(q)));
                })
                .map(cake => {
                  const id = (cake.id || cake._id)!;
                  const busy = busyItems[id];
                  return (
                    <li key={id} className="p-3 sm:p-4 grid grid-cols-[6rem_1fr] sm:grid-cols-[6rem_1fr_auto] gap-x-3.5 gap-y-2 items-center">
                      <label className="relative w-24 h-24 rounded-2xl overflow-hidden bg-blush cursor-pointer focus-within:ring-2 focus-within:ring-berry" title="Change photo">
                        <img src={cake.images[0]} alt="" className={`w-full h-full object-cover ${cake.isAvailable ? '' : 'grayscale opacity-60'}`} />
                        <span className="absolute inset-x-0 bottom-0 bg-ink/85 text-white text-xs font-semibold py-1 flex items-center justify-center gap-1">
                          {busy === 'PHOTO' ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImagePlus className="w-3 h-3" />}{busy === 'PHOTO' ? 'Saving' : 'Change'}
                        </span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Change photo of ${cake.name}`} disabled={!!busy} onChange={(e) => handleChangeCover(cake, e.target)} className="sr-only" />
                      </label>
                      <div className="min-w-0">
                        <h3 className="font-serif text-xl leading-tight">{cake.name}</h3>
                        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted"><DietaryBadge dietary={cake.dietary} />{cake.itemType === 'biscuit' ? 'Biscuit' : 'Cake'}, {cake.category || 'no category'}</p>
                        <p className="text-sm mt-0.5">{cake.weights.map(w => `${w.key} ${formatPrice(w.price)}`).join(', ')}</p>
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                        <button onClick={() => handleToggleAvailability(cake)} disabled={!!busy} aria-pressed={cake.isAvailable} aria-label={`${cake.name} is ${cake.isAvailable ? 'on the menu. Hide it' : 'hidden. Show it'}`} className={`min-h-11 px-3 flex-1 sm:w-28 rounded-full border font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${cake.isAvailable ? 'bg-emerald-50 text-emerald-900 border-emerald-700/30' : 'bg-white text-muted border-ink/25'}`}>
                          {busy === 'VISIBLE' ? <Loader2 className="w-4 h-4 animate-spin" /> : cake.isAvailable ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}{busy === 'VISIBLE' ? 'Saving…' : cake.isAvailable ? 'Visible' : 'Hidden'}
                        </button>
                        <button onClick={() => handleOpenEdit(cake)} disabled={!!busy} aria-label={`Edit ${cake.name}`} className="btn-line min-h-11! flex-1 sm:flex-none">Edit</button>
                        <button onClick={() => handleDeleteItem(cake)} disabled={!!busy} aria-label={`Delete ${cake.name}`} className="icon-btn text-muted hover:text-berry disabled:opacity-50">{busy === 'DELETE' ? <Loader2 className="w-5 h-5 animate-spin" /> : <Trash2 className="w-5 h-5" />}</button>
                      </div>
                      {itemErrors[id] && <p role="alert" className="notice-error col-span-full">{itemErrors[id]}</p>}
                    </li>
                  );
                })}
            </ul>

            {editingCake && (
              <dialog ref={el => { editorRef.current = el; if (el && !el.open) el.showModal(); }} 
                onCancel={e => { if (e.target === e.currentTarget) { e.preventDefault(); leaveEditor(); } }}
                // Pressing Esc twice closes a dialog without asking first, so open it again and ask
                onClose={e => { if (editSession.current) { e.currentTarget.showModal(); leaveEditor(); } }}
                aria-labelledby="item-title" className="sheet sm:max-w-3xl! open:flex flex-col max-h-[96dvh]! p-0">
                <div className="px-4 sm:px-6 py-3 border-b border-line flex items-center justify-between gap-3">
                  <h2 id="item-title" className="font-serif text-2xl truncate">{isNewItem ? 'Add a new item' : `Edit ${editingCake.name}`}</h2>
                  <button type="button" aria-label="Close" onClick={leaveEditor} className="icon-btn -mr-2"><X className="w-5 h-5" /></button>
                </div>

                <form onSubmit={handleSaveEditedCake} className="flex-1 min-h-0 flex flex-col">
                  <div inert={isSavingItem} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="sm:col-span-2"><span className="label">Item name</span>
                        <input type="text" value={editingCake.name} onChange={(e) => setEditingCake({ ...editingCake, name: e.target.value.replace(/[<>{}]/g, '') })} required maxLength={100} className="field" />
                      </label>
                      <label><span className="label">Type</span>
                        <select
                          value={editingCake.itemType || 'cake'}
                          onChange={(e) => {
                            const itemType = e.target.value as 'cake' | 'biscuit';
                            const unpriced = isNewItem && editingCake.weights.every(w => !w.price);
                            setEditingCake({ ...editingCake, itemType, weights: unpriced ? newItemSizes(itemType) : editingCake.weights });
                          }}
                          className="field"
                        >
                          <option value="cake">Cake</option>
                          <option value="biscuit">Biscuit or cookie</option>
                        </select>
                      </label>
                      <label><span className="label">Veg or non-veg</span>
                        <select value={editingCake.dietary || ''} required onChange={(e) => setEditingCake({ ...editingCake, dietary: e.target.value as 'eggless' | 'egg' })} className="field">
                          <option value="" disabled>Choose veg or non-veg</option>
                          <option value="eggless">Veg (eggless)</option>
                          <option value="egg">Non-veg (egg)</option>
                        </select>
                      </label>
                      <label className="sm:col-span-2"><span className="label">Category</span>
                        <input type="text" value={editingCake.category || ''} onChange={(e) => setEditingCake({ ...editingCake, category: e.target.value })} placeholder="Chocolate" list="item-categories" required={isNewItem} maxLength={50} className="field" />
                        <datalist id="item-categories">
                          {[...new Set(cakes.filter(c => (c.itemType || 'cake') === (editingCake.itemType || 'cake')).map(c => c.category))].map(c => c && <option key={c} value={c} />)}
                        </datalist>
                      </label>
                      <label className="sm:col-span-2"><span className="label">Description</span>
                        <textarea rows={3} value={editingCake.description} onChange={(e) => setEditingCake({ ...editingCake, description: e.target.value })} maxLength={500} className="field py-3" />
                      </label>
                    </div>

                    <section className="border-t border-line pt-5">
                      <h3 className="font-serif text-xl">Photos</h3>
                      <p className="text-sm text-muted mb-3">The cover photo is the one customers see on the menu. {isNewItem ? 'Without a photo, a sample one is shown.' : 'Press Save changes when you’re done.'}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {editingCake.images.map((imgUrl, idx) => (
                          <div key={idx} className="rounded-xl overflow-hidden border border-line">
                            <img src={imgUrl} alt={`Photo ${idx + 1}`} className="w-full aspect-4/3 object-cover bg-blush" />
                            <div className="flex items-center justify-between pl-2.5">
                              {idx === 0
                                ? <span className="text-sm font-bold text-berry">Cover photo</span>
                                : <button type="button" onClick={() => setEditingCake({ ...editingCake, images: [imgUrl, ...editingCake.images.filter((_, i) => i !== idx)] })} className="min-h-11 text-sm font-semibold inline-flex items-center gap-1"><ArrowUp className="w-4 h-4" />Set as cover</button>}
                              <button
                                type="button"
                                aria-label={`Remove photo ${idx + 1}`}
                                onClick={() => {
                                  const updated = editingCake.images.filter((_, i) => i !== idx);
                                  setEditingCake({
                                    ...editingCake,
                                    images: updated.length || isNewItem ? updated : ['https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80']
                                  });
                                }}
                                className="icon-btn text-muted hover:text-berry"
                              ><Trash2 className="w-4 h-4" /></button>
                            </div>
                          </div>
                        ))}
                        <button type="button" onClick={() => editFileInputRef.current?.click()} disabled={!!editorBusy} className="min-h-32 rounded-xl border-2 border-dashed border-ink/40 hover:border-berry font-semibold flex flex-col items-center justify-center gap-1.5">
                          {isUploadingImage ? <Loader2 className="w-6 h-6 text-berry animate-spin" /> : <Upload className="w-6 h-6 text-berry" />}{isUploadingImage ? 'Uploading…' : 'Upload photo'}
                        </button>
                        <input type="file" ref={editFileInputRef} accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => handleDeviceUpload(e.target)} className="hidden" aria-label="Upload photos" />
                      </div>
                      <div className="flex gap-2 mt-3">
                        <input type="url" aria-label="Photo web address" placeholder="Or paste a photo link" value={newImageUrl} onChange={(e) => setNewImageUrl(e.target.value)} className="field flex-1 min-w-0" />
                        <button type="button" onClick={() => {
                          if (!newImageUrl.trim()) return;
                          setEditingCake({ ...editingCake, images: [...editingCake.images, newImageUrl.trim()] });
                          setNewImageUrl('');
                        }} className="btn-line">Add link</button>
                      </div>
                      {editorError?.at === 'PHOTO' && <p role="alert" className="notice-error mt-3">{editorError.message}</p>}
                    </section>

                    {optionRows('weights', 'Sizes and prices', 'Add a size', '1kg')}
                    {optionRows('flavours', 'Flavours', 'Add a flavour', 'Chocolate')}
                    {optionRows('toppings', 'Toppings', 'Add a topping', 'Choco chips')}
                    {optionRows('addOns', 'Candles and extras', 'Add an extra', 'Candles')}

                    <label className="border-t border-line pt-5 flex items-center gap-3">
                      <input type="checkbox" checked={editingCake.isAvailable} onChange={(e) => setEditingCake({ ...editingCake, isAvailable: e.target.checked })} className="w-6 h-6 accent-berry" />
                      <span><span className="block font-semibold">Show on the menu</span><span className="block text-sm text-muted">{editingCake.isAvailable ? 'Customers can order this item.' : 'Hidden from customers.'}</span></span>
                    </label>

                    <section className="border-t border-line pt-5">
                      <h3 className="font-serif text-xl mb-3">Preview: how customers will see it</h3>
                      {!editingCake.dietary ? <p className="text-muted">Choose veg or non-veg to see it.</p> : <div inert className="w-72 max-w-full">
                        <CakeCard item={{
                          ...editingCake,
                          name: editingCake.name || 'Item name',
                          weights: editingCake.weights.some(w => w.price) ? editingCake.weights.filter(w => w.price) : editingCake.weights
                        }} />
                      </div>}
                    </section>

                    {!isNewItem && <button type="button" onClick={() => handleDeleteItem(editingCake)} disabled={!!busyItems[editingCake.id || editingCake._id!]} className="min-h-11 inline-flex items-center gap-2 font-semibold text-red-800 disabled:opacity-50"><Trash2 className="w-5 h-5" />{busyItems[editingCake.id || editingCake._id!] ? 'Deleting…' : 'Delete this item'}</button>}
                    {!isNewItem && itemErrors[editingCake.id || editingCake._id!] && <p role="alert" className="notice-error">{itemErrors[editingCake.id || editingCake._id!]}</p>}
                  </div>

                  <div className="p-3 sm:px-6 border-t border-line pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                    {editorError?.at === 'SAVE' && <p role="alert" className="notice-error mb-3">{editorError.message}</p>}
                    <div className="flex sm:justify-end gap-3">
                      <button type="button" onClick={leaveEditor} className="btn-line flex-1 sm:flex-none">Cancel</button>
                      <button type="submit" disabled={!!editorBusy} className="btn-primary flex-1 sm:flex-none">{isSavingItem && <Loader2 className="w-4 h-4 animate-spin" />}{isSavingItem ? 'Saving…' : isNewItem ? 'Add to menu' : 'Save changes'}</button>
                    </div>
                  </div>
                </form>
              </dialog>
            )}
          </>
        ) : (
          <>
            {settingsError && loadProblem('Couldn’t load your settings', settingsError, !!settings, fetchSettings)}
            <div className="grid lg:grid-cols-2 gap-4 items-start">
              <section className="panel p-4 sm:p-5">
                <h2 className="font-serif text-2xl">Online payment</h2>
                <p className="text-muted mt-1">{!razorpay ? settingsError ? 'Not loaded.' : 'Loading…'
                  : razorpay.mode === 'off' ? 'Not connected.'
                  : razorpay.keysRefused ? 'Not working. See the message above.'
                  : razorpay.mode === 'test' ? 'Connected for practice. No real money is taken.'
                  : 'Connected. Customers pay online, orders confirm themselves, and Razorpay sends the money to your bank.'}</p>
              </section>

              <div className="space-y-4">
                {oneSettingForm('deliveryCharge', `${CHARGE_LABEL} (₹)`, 'Added once to every new order.', { type: 'number', min: 0, max: 100000 },
                  value => api('settings/delivery-charge', 'PATCH', { value: Number(value) }), 'Charge saved.')}
                {oneSettingForm('pickupPoint', 'Pickup point', 'Where customers collect new orders.', { type: 'text', maxLength: 150 },
                  pickupPoint => api('settings/pickup-point', 'PATCH', { pickupPoint }), 'Pickup point saved.')}
              </div>
            </div>
          </>
        )}
      </main>

      {question && (
        // A button's value becomes the dialog's answer; Esc leaves it empty
        <dialog key={question.title} ref={el => { questionRef.current = el; if (el && !el.open) el.showModal(); }} aria-labelledby="question-title" aria-describedby="question-text"
          onClose={e => { setQuestion(null); question.answer(e.currentTarget.returnValue === 'yes' ? e.currentTarget.querySelector('textarea')?.value.trim() ?? '' : null); }} className="sheet">
          <form method="dialog" className="p-5 sm:p-7 space-y-5">
            <h2 id="question-title" className="font-serif text-2xl">{question.title}</h2>
            <p id="question-text" className="wrap-anywhere">{question.text}</p>
            {question.wantsReason && <label className="block"><span className="label">Reason</span><textarea rows={3} maxLength={500} placeholder="The amount doesn’t match" className="field py-3" /></label>}
            <div className="grid grid-cols-2 gap-3">
              <button value="no" className="btn-line px-3!">{question.no || 'Go back'}</button>
              <button value="yes" className={`btn-primary px-3! ${question.isPermanent ? 'bg-red-700! hover:bg-red-800!' : ''}`}>{question.yes}</button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
};
