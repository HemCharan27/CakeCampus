import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { CakeItem, CartItem, OrderData, ScreenType, AdminUser, CustomerUser, CollegeItem } from '../types';
import { onAuthStateChanged, signOut as firebaseSignOut } from 'firebase/auth';
import { auth as firebaseAuth } from '../firebase';
import { API_BASE, COLLEGE, MAX_QTY, api, formatPrice } from '../config';
import { addLine, checkLine } from '../cart';

interface AppContextType {
  // Navigation
  currentScreen: ScreenType;
  setCurrentScreen: (screen: ScreenType) => void;
  selectedCake: CakeItem | null; // the cake in the address /cake/<id>; null while the menu loads, or if it isn't on the menu
  openCake: (cake: CakeItem) => void;
  paymentOrderId: string | null; // the order in the address /checkout?order=<id>
  openPayment: (orderId: string, justOrdered?: { shownTotal: number; payment: any }) => void; // justOrdered: start paying at once

  // Catalog
  cakes: CakeItem[];
  isLoadingCakes: boolean;
  cakesError: boolean; // the last try to load the menu failed
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  catalogSection: 'cakes' | 'biscuits';
  setCatalogSection: (section: 'cakes' | 'biscuits') => void;
  fetchCakes: (includeHidden?: boolean) => Promise<void>;

  // Cart
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, 'id' | 'lineTotal'>) => { success: boolean; message?: string };
  updateCartQty: (id: string, newQty: number) => void;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  restoreCart: (items: CartItem[]) => void; // puts back what was just removed
  itemsTotal: number;
  orderCharge: number; // the charge for one order, also while the cart is empty
  deliveryCharge: number;
  grandTotal: number;

  // Order & Tracking
  lastCreatedOrder: OrderData | null;
  setLastCreatedOrder: (order: OrderData | null) => void;
  trackingOrderId: string;
  setTrackingOrderId: (id: string) => void;

  // Admin Auth
  adminToken: string | null;
  adminUser: AdminUser | null;
  adminMustChangePassword: boolean;
  loginAdmin: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  logoutAdmin: () => Promise<void>;
  checkAdminAuth: () => Promise<boolean>;

  // Customer Auth
  customerToken: string | null;
  customerUser: CustomerUser | null;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalMode: 'login' | 'register' | 'google';
  setAuthModalMode: (mode: 'login' | 'register' | 'google') => void;
  loginCustomer: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginWithGoogle: (idToken: string) => Promise<{ success: boolean; error?: string }>;
  registerCustomer: (data: { name: string; email: string; password: string; phone?: string; rollNumber?: string }) => Promise<{ success: boolean; error?: string }>;
  logoutCustomer: () => Promise<void>;
  updateCustomerProfile: (updates: { name?: string; phone?: string; rollNumber?: string; password?: string; currentPassword?: string }) => Promise<{ success: boolean; error?: string }>;
  customerOrders: OrderData[];
  ordersError: boolean; // the last try to load the orders failed
  fetchCustomerOrders: () => Promise<OrderData[] | null>; // null if they couldn't be loaded

  // The one college we serve, with its current pickup point
  selectedCollege: CollegeItem;
  whatsappOn: boolean; // orders are confirmed on WhatsApp
  payments?: 'off' | 'test' | 'live'; // 'off' pauses ordering, 'test' takes practice payments; unknown until the server answers
  fetchConfig: () => Promise<void>; // the order charge, and whether payment works

  // Helpers
  formatPrice: (amount: number) => string;
}

const AppContext = createContext<AppContextType | undefined>(undefined);


const getUserCartStorageKey = (user?: CustomerUser | null): string => {
  const identifier = user?.email || user?.id;
  return identifier ? `cakecampus_cart_${identifier.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : 'cakecampus_cart_guest';
};

// Holds what's added in the moment before we know whose cart to open
const GUEST_CART_KEY = 'cakecampus_cart_guest_v2';
const LAST_ORDER_KEY = 'cakecampus_last_order_v2';
const ADMIN_TOKEN_KEY = 'cakecampus_admin_token_v2';
const CUSTOMER_TOKEN_KEY = 'cakecampus_customer_token_v2';
const CUSTOMER_USER_KEY = 'cakecampus_customer_v2';
export const CHECKOUT_KEY = 'cakecampus_checkout_v1'; // the order being placed, see CheckoutScreen

/** Reads saved data; null if there is none, it is damaged, or the browser blocks storage */
export const readStored = (key: string): any => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};

/** Saves data, or removes it when there is none */
export const writeStored = (key: string, value: unknown) => {
  try {
    if (value) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch (err) {
    console.warn('Could not save on this device:', err);
  }
};

const readToken = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const PATH_SCREENS: ScreenType[] = ['admin', 'catalog', 'cart', 'checkout', 'success', 'track', 'about', 'contact', 'policies'];

/** The address decides what is shown, so refresh, back and shared links all work */
const readAddress = (): { screen: ScreenType; cakeId: string | null; orderId: string | null } => {
  const { pathname, hash, search } = window.location;
  const cakeId = /^\/cake\/([^/]+)/i.exec(pathname)?.[1] || null;
  const name = pathname.toLowerCase();
  // /cake-detail is the old address of every cake, so it can't say which one
  const screen = cakeId ? 'cake-detail' : name === '/cake-detail' ? 'catalog'
    : PATH_SCREENS.find(s => name === `/${s}` || hash.toLowerCase() === `#${s}`) || 'home';
  return { screen, cakeId, orderId: screen === 'checkout' ? new URLSearchParams(search).get('order') : null };
};

const cakeId = (cake: CakeItem) => String(cake._id || cake.id);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [address, setAddress] = useState(readAddress);
  const currentScreen = address.screen;
  // Starts empty: showing built-in items here would bring back photos and prices the admin has replaced
  const [cakes, setCakes] = useState<CakeItem[]>([]);
  const [isLoadingCakes, setIsLoadingCakes] = useState(true);
  const [cakesError, setCakesError] = useState(false);
  const selectedCake = (address.cakeId && cakes.find(c => c._id === address.cakeId || c.id === address.cakeId)) || null;
  
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [catalogSection, setCatalogSection] = useState<'cakes' | 'biscuits'>('cakes');

  const [selectedCollege, setSelectedCollege] = useState<CollegeItem>(COLLEGE);

  const go = (path: string, state: object = {}) => {
    if (window.location.pathname + window.location.search !== path) window.history.pushState(state, '', path);
    setAddress(readAddress());
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const openCake = (cake: CakeItem) => go(`/cake/${cakeId(cake)}`);
  const setCurrentScreen = (screen: ScreenType) => go(screen === 'home' ? '/' : `/${screen}`);

  // My orders goes in the history first, so the phone's back button also leads there and not to an emptied cart
  const openPayment: AppContextType['openPayment'] = (orderId, state) => {
    setTrackingOrderId(orderId); // so coming back shows this order
    window.history.replaceState({}, '', '/track');
    go(`/checkout?order=${encodeURIComponent(orderId)}`, state);
  };

  useEffect(() => {
    const handlePopState = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      setAddress(readAddress());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Customer Auth State
  const [customerToken, setCustomerToken] = useState<string | null>(() => readToken(CUSTOMER_TOKEN_KEY));
  // Remembered on the device, so a lost connection doesn't hide the customer's cart and details
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(() => readToken(CUSTOMER_TOKEN_KEY) ? readStored(CUSTOMER_USER_KEY) : null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'google'>('login');
  const [customerOrders, setCustomerOrders] = useState<OrderData[]>([]);
  const [ordersError, setOrdersError] = useState(false);

  // Each account has its own cart. The saved copy is the real one: every change starts from it, so tabs can't undo each other.
  const cartKey = customerUser ? getUserCartStorageKey(customerUser) : GUEST_CART_KEY;
  const [savedCart, setSavedCart] = useState<CartItem[]>(() => readStored(cartKey) || []);
  const currentCart = useRef(savedCart); // stands in when the browser blocks storage

  const showCart = (items: CartItem[]) => {
    currentCart.current = items;
    setSavedCart(items);
  };
  const readCart = (key = cartKey): CartItem[] => {
    const items = readStored(key);
    return Array.isArray(items) ? items.map((l: CartItem) => l.qty > MAX_QTY ? { ...l, qty: MAX_QTY, lineTotal: l.unitPrice * MAX_QTY } : l) : [];
  };
  const latestCart = () => readStored(cartKey) ? readCart() : currentCart.current;
  const saveCart = (items: CartItem[], key = cartKey) => {
    writeStored(key, items);
    showCart(items);
  };

  useEffect(() => {
    const items = readCart();
    const early = cartKey === GUEST_CART_KEY ? [] : readCart(GUEST_CART_KEY);
    if (!early.length) return showCart(items);
    writeStored(GUEST_CART_KEY, null);
    saveCart(early.reduce((all, line) => {
      const added = addLine(all, line);
      return 'cart' in added ? added.cart : all;
    }, items));
  }, [cartKey]);

  // Keep several open tabs in step: what one tab saves, the others show. Showing never saves, so this can't loop.
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === cartKey || e.key === null) showCart(readCart());
      if (e.key === CUSTOMER_TOKEN_KEY || e.key === null) {
        const token = readToken(CUSTOMER_TOKEN_KEY);
        if (token === customerToken) return;
        const user: CustomerUser | null = token ? readStored(CUSTOMER_USER_KEY) : null;
        if (user?.id !== customerUser?.id) forgetCustomer();
        setCustomerUser(user);
        setCustomerToken(token);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [cartKey, customerToken, customerUser?.id]);

  const [lastCreatedOrder, setLastCreatedOrder] = useState<OrderData | null>(() => readStored(LAST_ORDER_KEY));

  const [trackingOrderId, setTrackingOrderId] = useState('');

  // Admin Auth State
  const [adminToken, setAdminToken] = useState<string | null>(() => readToken(ADMIN_TOKEN_KEY));
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminMustChangePassword, setAdminMustChangePassword] = useState(false);

  useEffect(() => writeStored(LAST_ORDER_KEY, lastCreatedOrder), [lastCreatedOrder]);
  useEffect(() => writeStored(ADMIN_TOKEN_KEY, adminToken), [adminToken]);
  useEffect(() => writeStored(CUSTOMER_USER_KEY, customerUser), [customerUser]); // before the token: other tabs read it when the token changes
  useEffect(() => writeStored(CUSTOMER_TOKEN_KEY, customerToken), [customerToken]);

  // Fetch cakes catalog from API
  const menuRequest = useRef(0); // only the newest request counts, whichever answers last
  const withHidden = useRef(false); // the admin page loads hidden items too
  const fetchCakes = async (includeHidden = false) => {
    withHidden.current = includeHidden;
    const request = ++menuRequest.current;
    setIsLoadingCakes(true);
    try {
      const data: CakeItem[] = await api(`/api/cakes${includeHidden ? '?all=true' : ''}`, { token: includeHidden ? adminToken : null });
      if (request !== menuRequest.current) return;
      // Uploaded photos have site-relative addresses; point them at the API
      for (const cake of data) cake.images = cake.images.map(u => u.startsWith('/') ? API_BASE + u : u);
      setCakes(data);
      setCakesError(false);
    } catch (err) {
      console.warn('Failed to fetch cakes from API:', err);
      if (request === menuRequest.current) setCakesError(true);
    } finally {
      if (request === menuRequest.current) setIsLoadingCakes(false);
    }
  };

  const fetchCollege = async () => {
    try {
      const data = await api('/api/colleges');
      const saved = data.colleges?.find((c: CollegeItem) => c.code === COLLEGE.code);
      if (saved) setSelectedCollege({ ...COLLEGE, pickupPoint: saved.pickupPoint });
    } catch (err) {
      console.warn('Failed to fetch the pickup point from API:', err);
    }
  };

  const [orderCharge, setOrderCharge] = useState(50);
  const [whatsappOn, setWhatsappOn] = useState(false);
  const [payments, setPayments] = useState<AppContextType['payments']>();
  const fetchConfig = async () => {
    try {
      const config = await api('/api/config');
      if (typeof config.deliveryCharge === 'number') setOrderCharge(config.deliveryCharge);
      setWhatsappOn(Boolean(config.whatsapp));
      setPayments(config.payments);
    } catch (err) {
      console.warn('Failed to fetch the order charge from API:', err);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const load = () => { fetchCakes(withHidden.current); fetchCollege(); fetchConfig(); };
    load();
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, []);

  // Check admin session on load
  const checkAdminAuth = async (): Promise<boolean> => {
    const token = adminToken || readToken(ADMIN_TOKEN_KEY);
    if (!token) {
      setAdminUser(null);
      return false;
    }
    try {
      const data = await api('/api/admin/me', { token });
      setAdminUser(data.admin);
      setAdminMustChangePassword(Boolean(data.mustChangePassword));
      return true;
    } catch (err: any) {
      // Only a rejected token ends the session; a server hiccup shouldn't sign anyone out
      if (err.status === 401) {
        setAdminToken(null);
        setAdminUser(null);
      }
      return false;
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    checkAdminAuth();
  }, [adminToken]);

  const loginAdmin = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const data = await api('/api/admin/login', { body: { email, password } });
      setAdminToken(data.token);
      setAdminUser(data.admin);
      setAdminMustChangePassword(Boolean(data.mustChangePassword));
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const changeAdminPassword = async (currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const data = await api('/api/admin/change-password', { token: adminToken, body: { currentPassword, newPassword } });
      setAdminToken(data.token); // the old session ended with the old password
      setAdminMustChangePassword(false);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const logoutAdmin = async () => {
    setAdminToken(null);
    setAdminUser(null);
    setAdminMustChangePassword(false);
    await api('/api/admin/logout', { method: 'POST', token: adminToken }).catch(err => console.warn('Logout network error:', err));
  };

  // Customer Auth Functions
  /** Removes what belongs to one customer from this device, all but their own cart */
  const forgetCustomer = () => {
    setCustomerToken(null);
    setCustomerUser(null);
    setCustomerOrders([]);
    setOrdersError(false);
    setLastCreatedOrder(null);
    setTrackingOrderId('');
    writeStored(CHECKOUT_KEY, null);
    writeStored(GUEST_CART_KEY, null);
  };

  /** Only an answer of 401 ends a session, and only if another tab hasn't signed in again since */
  const endSessionIf401 = (err: any, token: string) => {
    if (err.status === 401 && (readToken(CUSTOMER_TOKEN_KEY) || token) === token) forgetCustomer();
  };

  const latestToken = useRef(customerToken);
  latestToken.current = customerToken;

  const fetchCustomerOrders = async (): Promise<OrderData[] | null> => {
    const token = customerToken;
    if (!token) return null;
    try {
      const { orders = [] } = await api('/api/customer/orders', { token });
      if (latestToken.current !== token) return null; // signed out, or someone else signed in, while this loaded
      setCustomerOrders(orders);
      setOrdersError(false);
      return orders;
    } catch (err) {
      console.warn('Fetch customer orders error:', err);
      if (latestToken.current === token) setOrdersError(true);
      endSessionIf401(err, token);
      return null;
    }
  };

  // Check the saved sign-in, and keep trying while the server can't be reached
  useEffect(() => {
    if (!customerToken) return;
    let retry: number | undefined;
    let stopped = false;
    const check = async () => {
      window.clearTimeout(retry);
      try {
        const { user } = await api('/api/auth/me', { token: customerToken });
        if (!stopped) setCustomerUser(user);
      } catch (err: any) {
        if (stopped) return;
        endSessionIf401(err, customerToken);
        if (err.status !== 401) retry = window.setTimeout(check, 15_000);
      }
    };
    const start = () => { check(); fetchCustomerOrders(); };
    start();
    window.addEventListener('online', start);
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      window.removeEventListener('online', start);
    };
  }, [customerToken]);

  // Auto-restore Firebase Google session on reload
  useEffect(() => {
    if (!firebaseAuth) return;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (firebaseUser) => {
      if (firebaseUser && !customerToken) {
        // Firebase has a session but backend doesn't — sync it
        try {
          await loginWithGoogle(await firebaseUser.getIdToken());
        } catch (err) {
          console.warn('Could not restore Google session:', err);
        }
      }
    });
    return () => unsubscribe();
  }, [customerToken]);

  const startSession = async (path: string, body: object): Promise<{ success: boolean; error?: string }> => {
    try {
      const data = await api(path, { body });
      setCustomerToken(data.token);
      setCustomerUser(data.user);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const loginCustomer = (email: string, password: string) => startSession('/api/auth/login', { email, password });
  const loginWithGoogle = (idToken: string) => startSession('/api/auth/google', { idToken });
  const registerCustomer: AppContextType['registerCustomer'] = data => startSession('/api/auth/register', data);

  const logoutCustomer = async () => {
    // Firebase first: if it stays signed in, the session listener logs the user straight back in
    if (firebaseAuth) await firebaseSignOut(firebaseAuth).catch(err => console.warn('Google sign-out error:', err));
    const token = customerToken;
    forgetCustomer();
    go('/'); // the next person shouldn't start on this customer's page
    await api('/api/auth/logout', { method: 'POST', token }).catch(err => console.warn('Logout network error:', err));
  };

  const updateCustomerProfile: AppContextType['updateCustomerProfile'] = async updates => {
    if (!customerToken) return { success: false, error: 'Please sign in first.' };
    try {
      const data = await api('/api/auth/profile', { method: 'PATCH', token: customerToken, body: updates });
      setCustomerUser(data.user);
      if (data.token) setCustomerToken(data.token); // a new password ends the old session
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const addToCart = (newItem: Omit<CartItem, 'id' | 'lineTotal'>): { success: boolean; message?: string } => {
    const added = addLine(latestCart(), {
      ...newItem,
      id: `cart-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      lineTotal: newItem.unitPrice * newItem.qty,
    });
    if ('error' in added) return { success: false, message: added.error };
    saveCart(added.cart);
    return { success: true, message: added.qty > newItem.qty ? `Increased quantity to ${added.qty}` : undefined };
  };

  const updateCartQty = (id: string, newQty: number) => {
    const qty = Math.min(newQty, MAX_QTY);
    saveCart(latestCart().flatMap(l => l.id !== id ? l : qty > 0 ? { ...l, qty, lineTotal: l.unitPrice * qty } : []));
  };

  const removeFromCart = (id: string) => updateCartQty(id, 0);

  const clearCart = () => saveCart([]);

  // Shown at today's prices once the menu is here. Lines that can't be ordered are marked and not counted.
  const cart = cakes.length ? savedCart.map(line => checkLine(line, cakes)) : savedCart;
  const itemsTotal = cart.reduce((sum, item) => sum + (item.unavailable ? 0 : item.lineTotal), 0);
  const deliveryCharge = cart.length > 0 ? orderCharge : 0;
  const grandTotal = itemsTotal + deliveryCharge;

  return (
    <AppContext.Provider
      value={{
        currentScreen,
        setCurrentScreen,
        selectedCake,
        openCake,
        paymentOrderId: address.orderId,
        openPayment,
        cakes,
        isLoadingCakes,
        cakesError,
        searchQuery,
        setSearchQuery,
        selectedCategory,
        setSelectedCategory,
        catalogSection,
        setCatalogSection,
        fetchCakes,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        restoreCart: items => saveCart(items),
        itemsTotal,
        orderCharge,
        deliveryCharge,
        grandTotal,
        lastCreatedOrder,
        setLastCreatedOrder,
        trackingOrderId,
        setTrackingOrderId,
        adminToken,
        adminUser,
        adminMustChangePassword,
        loginAdmin,
        changeAdminPassword,
        logoutAdmin,
        checkAdminAuth,
        customerToken,
        customerUser,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authModalMode,
        setAuthModalMode,
        loginCustomer,
        loginWithGoogle,
        registerCustomer,
        logoutCustomer,
        updateCustomerProfile,
        customerOrders,
        ordersError,
        fetchCustomerOrders,
        selectedCollege,
        whatsappOn,
        payments,
        fetchConfig,
        formatPrice,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
