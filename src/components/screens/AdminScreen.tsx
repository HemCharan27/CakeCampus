import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowUp, Building2, Cake, ClipboardList, ExternalLink, Eye, EyeOff, ImagePlus, Loader2, LogOut, Lock, Mail, MoreVertical, Plus, QrCode, RefreshCw, Search, Store, Trash2, Upload, X } from 'lucide-react';
import { CanonicalOrderStatus, OrderData, CakeItem } from '../../types';
import { API_BASE } from '../../config';
import { DietaryBadge } from '../common/DietaryBadge';
import { CakeCard } from '../common/CakeCard';
import { ChangePasswordDialog } from '../common/ChangePasswordDialog';

const newItemSizes = (type: 'cake' | 'biscuit') =>
  (type === 'biscuit' ? ['250g Pack', '500g Pack', '1kg Box'] : ['0.5kg', '1kg', '2kg']).map(key => ({ key, price: 0 }));

// An empty id marks an item that isn't on the menu yet. Prices of 0 show as blank and must be filled in.
const blankItem = (type: 'cake' | 'biscuit'): CakeItem => ({
  id: '', name: '', description: '', images: [], isAvailable: true, category: '', itemType: type, dietary: 'eggless',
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
      img.onerror = () => reject(new Error(`"${file.name}" can't be opened here. Save it as a JPG or PNG and try again (iPhone HEIC photos often need this).`));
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

export const AdminScreen: React.FC = () => {
  const { 
    adminToken, 
    adminUser, 
    loginAdmin, 
    logoutAdmin, 
    cakes, 
    fetchCakes, 
    colleges, 
    fetchColleges, 
    setCurrentScreen 
  } = useApp();

  const [activeTab, setActiveTab] = useState<'orders' | 'cakes' | 'colleges' | 'payments'>('orders');

  // Payments & QR configuration states
  const [campusUpiId, setCampusUpiId] = useState('cakecampus@okhdfcbank');
  const [campusUpiPayeeName, setCampusUpiPayeeName] = useState('CakeCampus');
  const [customUpiQrUrl, setCustomUpiQrUrl] = useState('');
  const [dynamicQrPreview, setDynamicQrPreview] = useState('');
  const [isUploadingQr, setIsUploadingQr] = useState(false);
  const [isSavingPaymentSettings, setIsSavingPaymentSettings] = useState(false);
  const qrUploadInputRef = useRef<HTMLInputElement | null>(null);

  // Email dispatch states
  const [sendingEmailOrderId, setSendingEmailOrderId] = useState<string | null>(null);
  const [sentEmailOrdersMap, setSentEmailOrdersMap] = useState<Record<string, boolean>>({});

  // College management states
  const [newCollegeName, setNewCollegeName] = useState('');
  const [newCollegeCode, setNewCollegeCode] = useState('');
  const [newCollegeLocation, setNewCollegeLocation] = useState('');
  const [newCollegePickupPoint, setNewCollegePickupPoint] = useState('');
  const [isAddingCollege, setIsAddingCollege] = useState(false);
  const [collegeSearch, setCollegeSearch] = useState('');

  // Login form states
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [isDeletingOrders, setIsDeletingOrders] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterDate, setFilterDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Settings state
  const [deliveryCharge, setDeliveryCharge] = useState<number>(50);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);

  // Add/Edit Item Modal State
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'cake' | 'biscuit'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');

  // Editing state for Full Item Editor
  const [editingCake, setEditingCake] = useState<CakeItem | null>(null);
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState<string | null>(null);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const editFileInputRef = useRef<HTMLInputElement | null>(null);

  // Saves one photo in the site's own storage and returns its permanent address
  const uploadPhoto = async (file: File): Promise<string> => {
    const imageData = await processImageFile(file);
    const res = await fetch(`${API_BASE}/api/admin/images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${adminToken}` },
      body: JSON.stringify({ imageData })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Photo upload failed (${res.status}).`);
    return `${API_BASE}${data.url}`;
  };

  const handleDeviceUpload = async (input: HTMLInputElement) => {
    const files = Array.from(input.files || []);
    input.value = ''; // lets the same file be picked again
    if (!files.length) return;
    setIsUploadingImage(true);
    try {
      for (const file of files) {
        const url = await uploadPhoto(file);
        setEditingCake(prev => prev ? { ...prev, images: [...prev.images, url] } : null);
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Swaps an item's main photo and saves it straight away
  const [photoSavingId, setPhotoSavingId] = useState<string | null>(null);
  const handleChangeCover = async (cake: CakeItem, input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    const id = cake.id || cake._id;
    if (!file || !id) return;
    setPhotoSavingId(id);
    try {
      const url = await uploadPhoto(file);
      const res = await fetch(`${API_BASE}/api/admin/cakes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${adminToken}` },
        body: JSON.stringify({ images: [url, ...cake.images.slice(1)] })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'The photo was uploaded but the item could not be updated.');
      await fetchCakes(true);
      setStatusNotification(`New photo saved for ${cake.name}.`);
      setTimeout(() => setStatusNotification(null), 3500);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setPhotoSavingId(null);
    }
  };

  const fetchOrders = async () => {
    if (!adminToken) return;
    setIsLoadingOrders(true);
    try {
      let url = `${API_BASE}/api/admin/orders?`;
      if (filterStatus && filterStatus !== 'ALL') url += `status=${filterStatus}&`;
      if (filterDate) url += `pickupDate=${filterDate}&`;

      const res = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${adminToken}`
        }
      });
      if (!res.ok) {
        if (res.status === 401) {
          logoutAdmin();
        }
        throw new Error('Failed to load orders.');
      }
      const data = await res.json();
      setOrders(data);
    } catch (err: any) {
      console.warn('Orders fetch error:', err);
    } finally {
      setIsLoadingOrders(false);
    }
  };

  const fetchSettings = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/settings`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        const settings = Array.isArray(data) ? data : data.settings || [];
        const deliverySetting = settings.find((s: { key: string }) => s.key === 'DELIVERY_CHARGE' || s.key === 'delivery_charge');
        if (deliverySetting) {
          setDeliveryCharge(Number(deliverySetting.value));
        }
      }
    } catch (err) {
      console.warn('Settings fetch error:', err);
    }
  };

  const fetchPaymentConfig = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/payments/config`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setCampusUpiId(data.campusUpiId || 'cakecampus@okhdfcbank');
        setCampusUpiPayeeName(data.campusUpiPayeeName || 'CakeCampus');
        setCustomUpiQrUrl(data.customUpiQrUrl || '');
        setDynamicQrPreview(data.dynamicQrPreview || '');
      }
    } catch (err) {
      console.warn('Payment config fetch error:', err);
    }
  };

  const handleQrDeviceUpload = async (file: File) => {
    if (!file || !adminToken) return;
    setIsUploadingQr(true);
    try {
      const base64 = await processImageFile(file);
      const res = await fetch(`${API_BASE}/api/admin/payments/qr-upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ imageData: base64 })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCustomUpiQrUrl(data.qrUrl);
        setStatusNotification('Custom UPI QR code uploaded & updated successfully.');
        setTimeout(() => setStatusNotification(null), 3500);
      } else {
        alert(data.error || 'Failed to upload QR code.');
      }
    } catch (err: any) {
      console.error('QR upload error:', err);
      alert('Error uploading QR code: ' + err.message);
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleResetCustomQr = async () => {
    if (!adminToken) return;
    if (!confirm('Are you sure you want to revert to the dynamically generated UPI QR code?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/payments/qr-custom`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      if (res.ok) {
        setCustomUpiQrUrl('');
        setStatusNotification('Reverted to dynamically generated UPI QR code.');
        setTimeout(() => setStatusNotification(null), 3000);
      }
    } catch (err: any) {
      console.error('Reset QR error:', err);
    }
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setIsSavingPaymentSettings(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/payments/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          campusUpiId: campusUpiId.trim(),
          campusUpiPayeeName: campusUpiPayeeName.trim(),
          customUpiQrUrl: customUpiQrUrl.trim()
        })
      });
      if (res.ok) {
        setStatusNotification('UPI payment details saved successfully!');
        setTimeout(() => setStatusNotification(null), 3000);
        fetchPaymentConfig();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to save payment settings.');
      }
    } catch (err: any) {
      console.error('Save payment settings error:', err);
    } finally {
      setIsSavingPaymentSettings(false);
    }
  };

  const handleSendConfirmationEmail = async (orderId: string, customerEmail: string) => {
    if (!adminToken) return;
    setSendingEmailOrderId(orderId);
    try {
      const res = await fetch(`${API_BASE}/api/admin/orders/${orderId}/send-confirmation-email`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${adminToken}`
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSentEmailOrdersMap(prev => ({ ...prev, [orderId]: true }));
        setStatusNotification(`Order confirmation email sent to ${customerEmail}.`);
        setTimeout(() => setStatusNotification(null), 4000);
      } else {
        alert(data.error || 'Failed to dispatch email.');
      }
    } catch (err: any) {
      console.error('Send email error:', err);
      alert('Network error while dispatching email.');
    } finally {
      setSendingEmailOrderId(null);
    }
  };

  useEffect(() => {
    setSelectedOrderIds([]); // don't leave orders selected for deletion once a filter hides them
    if (adminToken && adminUser) {
      fetchOrders();
      fetchSettings();
      fetchPaymentConfig();
      fetchCakes(true);
    }
  }, [adminToken, adminUser, filterStatus, filterDate]);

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

  const [statusNotification, setStatusNotification] = useState<string | null>(null);

  const handleStatusChange = async (orderId: string, newStatus: CanonicalOrderStatus) => {
    if (!adminToken) return;

    // Optimistically update local UI state immediately
    setOrders(prev => prev.map(o => (o.orderId === orderId ? { ...o, status: newStatus } : o)));

    try {
      const res = await fetch(`${API_BASE}/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ status: newStatus })
      });

      if (res.ok) {
        const updated = await res.json();
        setOrders(prev => prev.map(o => (o.orderId === orderId ? updated.order : o)));
        setStatusNotification(`Order #${orderId} is now: ${ALL_STATUSES.find(s => s.key === newStatus)?.label}`);
        setTimeout(() => setStatusNotification(null), 3000);
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(`Failed to update status: ${errData.error || 'Server error'}`);
        fetchOrders(); // Revert back on error
      }
    } catch (err) {
      console.error('Update status error:', err);
      fetchOrders();
    }
  };

  const handleVerifyPayment = async (orderId: string, decision: 'VERIFY' | 'REJECT', rejectionReason?: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/orders/${orderId}/verify-payment`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ decision, rejectionReason })
      });
      if (res.ok) {
        setStatusNotification(`Payment for Order #${orderId} ${decision === 'VERIFY' ? 'verified' : 'rejected'}`);
        setTimeout(() => setStatusNotification(null), 3000);
        fetchOrders();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(`Failed to update payment: ${errData.error || 'Server error'}`);
      }
    } catch (err) {
      console.error('Verify payment error:', err);
    }
  };

  const handleUpdateDeliveryCharge = async () => {
    if (!adminToken) return;
    setIsUpdatingSettings(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/settings/delivery-charge`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ value: deliveryCharge })
      });
      if (res.ok) {
        setStatusNotification('Delivery charge updated successfully!');
        setTimeout(() => setStatusNotification(null), 3000);
      } else {
        alert('Failed to update delivery charge.');
      }
    } catch (err) {
      console.error('Update delivery charge error:', err);
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleAddCollege = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !newCollegeName.trim()) return;
    setIsAddingCollege(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/colleges`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          name: newCollegeName.trim(),
          code: (newCollegeCode.trim() || newCollegeName.trim()).toUpperCase(),
          location: newCollegeLocation.trim(),
          pickupPoint: newCollegePickupPoint.trim() || 'CakeCampus Point'
        })
      });
      if (res.ok) {
        setStatusNotification(`Campus "${newCollegeName}" added successfully!`);
        setTimeout(() => setStatusNotification(null), 3000);
        setNewCollegeName('');
        setNewCollegeCode('');
        setNewCollegeLocation('');
        setNewCollegePickupPoint('');
        fetchColleges();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || 'Failed to add college.');
      }
    } catch (err) {
      console.error('Add college error:', err);
    } finally {
      setIsAddingCollege(false);
    }
  };

  const handleDeleteCollege = async (id: string, name: string) => {
    if (!adminToken) return;
    if (!window.confirm(`Are you sure you want to delete campus "${name}" from the system?`)) return;
    try {
      const res = await fetch(`${API_BASE}/api/admin/colleges/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${adminToken}`
        }
      });
      if (res.ok) {
        setStatusNotification(`College "${name}" deleted.`);
        setTimeout(() => setStatusNotification(null), 3000);
        fetchColleges();
      } else {
        alert('Failed to delete college.');
      }
    } catch (err) {
      console.error('Delete college error:', err);
    }
  };

  const handleDeleteSelectedOrders = async () => {
    if (!adminToken || selectedOrderIds.length === 0) return;
    
    if (!window.confirm(`Are you sure you want to permanently delete ${selectedOrderIds.length} selected order(s)? This action cannot be undone.`)) {
      return;
    }

    setIsDeletingOrders(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/orders`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ orderIds: selectedOrderIds })
      });

      if (res.ok) {
        setSelectedOrderIds([]);
        fetchOrders(); // Refresh table
        alert('Selected orders deleted successfully.');
      } else {
        const error = await res.json();
        alert(error.error || 'Failed to delete orders.');
      }
    } catch (err) {
      console.error('Delete orders error:', err);
      alert('An error occurred while deleting orders.');
    } finally {
      setIsDeletingOrders(false);
    }
  };

  const handleToggleAvailability = async (cakeId: string, currentStatus: boolean) => {
    if (!adminToken) return;

    try {
      const res = await fetch(`${API_BASE}/api/admin/cakes/${cakeId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ isAvailable: !currentStatus })
      });

      if (res.ok) {
        fetchCakes(true);
      }
    } catch (err) {
      console.error('Toggle cake error:', err);
    }
  };

  const isNewItem = !!editingCake && !(editingCake.id || editingCake._id);

  const handleOpenEdit = (cake: CakeItem) => {
    // Clone cake object deeply so edits do not mutate list until saved
    setEditingCake(JSON.parse(JSON.stringify(cake)));
    setNewImageUrl('');
    setEditSuccessMsg(null);
  };

  const handleSaveEditedCake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editingCake) return;

    const id = editingCake.id || editingCake._id;

    setIsSavingItem(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/cakes${id ? `/${id}` : ''}`, {
        method: id ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          name: editingCake.name.trim(),
          description: editingCake.description.trim(),
          category: editingCake.category,
          itemType: editingCake.itemType || 'cake',
          dietary: editingCake.dietary || 'eggless',
          images: editingCake.images,
          weights: editingCake.weights,
          flavours: editingCake.flavours,
          toppings: editingCake.toppings,
          addOns: editingCake.addOns,
          isAvailable: editingCake.isAvailable
        })
      });

      if (res.ok) {
        setEditSuccessMsg(!id
          ? `${editingCake.name.trim()} added${editingCake.isAvailable ? ' to the menu' : ', hidden from customers'}.`
          : 'Changes saved. The menu is updated.');
        await fetchCakes(true);
        setTimeout(() => {
          setEditingCake(null);
          setEditSuccessMsg(null);
        }, 1200);
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Failed to save item changes.');
      }
    } catch (err) {
      console.error('Save cake edit error:', err);
      alert('Could not reach the server, so the item was not saved. Please try again.');
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleDeleteItem = async (cakeId: string, cakeName: string) => {
    if (!adminToken) return;
    if (!window.confirm(`Are you sure you want to completely remove "${cakeName}" from the menu?`)) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/admin/cakes/${cakeId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${adminToken}`
        }
      });

      if (res.ok) {
        if (editingCake && (editingCake.id === cakeId || editingCake._id === cakeId)) {
          setEditingCake(null);
        }
        fetchCakes(true);
      } else {
        alert('Failed to delete item.');
      }
    } catch (err) {
      console.error('Delete item error:', err);
    }
  };

  if (!adminUser || !adminToken) {
    return (
      <main className="min-h-dvh bg-blush flex flex-col items-center justify-center p-4">
        <form onSubmit={handleLoginSubmit} className="panel w-full max-w-sm p-5 sm:p-7 space-y-4">
          <div>
            <p className="text-berry font-semibold">CakeCampus</p>
            <h1 className="font-serif text-3xl mt-1">Admin sign in</h1>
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

  const query = searchQuery.toLowerCase();
  const filteredOrders = orders.filter(o =>
    [o.orderId, o.customer.name, o.customer.rollNumber].some(t => t.toLowerCase().includes(query)) || o.customer.phone.includes(searchQuery));

  const tabs = [
    { key: 'orders', label: 'Orders', icon: ClipboardList },
    { key: 'cakes', label: 'Menu', icon: Cake },
    { key: 'colleges', label: 'Campuses', icon: Building2 },
    { key: 'payments', label: 'Payments', icon: QrCode }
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
  const chip = (active: boolean) => `min-h-11 px-4 rounded-full border whitespace-nowrap font-semibold ${active ? 'bg-cream border-transparent text-berry-deep' : 'bg-white border-ink/25 hover:border-ink'}`;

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

  const orderCard = (order: OrderData) => {
    const status = ALL_STATUSES.find(s => s.key === order.status) || ALL_STATUSES[0];
    const pickupDate = (typeof order.pickupDate === 'string' ? order.pickupDate : new Date(order.pickupDate).toISOString()).split('T')[0];
    const isPaid = order.status === 'COMPLETED' || order.status === 'PAID_VERIFIED';
    return (
      <li key={order.orderId} className={`panel p-4 flex flex-col gap-3 ${order.status === 'PAYMENT_SUBMITTED' ? 'border-berry!' : ''}`}>
        <div className="flex items-center gap-1">
          <label className="w-11 h-11 -ml-3 flex items-center justify-center">
            <input type="checkbox" aria-label={`Select order ${order.orderId}`} checked={selectedOrderIds.includes(order.orderId)}
              onChange={(e) => setSelectedOrderIds(prev => e.target.checked ? [...prev, order.orderId] : prev.filter(id => id !== order.orderId))} className="w-5 h-5 accent-berry" />
          </label>
          <h3 className="flex-1 font-bold">{order.orderId}</h3>
          <span className={`px-2.5 py-1 rounded-lg border text-sm font-semibold ${status.badgeClass}`}>{status.label}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <p><span className="block font-semibold text-base">{order.customer.name}</span><span className="block text-muted">{order.customer.rollNumber}</span><a href={`tel:${order.customer.phone}`} className="inline-flex items-center min-h-11 text-berry font-semibold">{order.customer.phone}</a></p>
          <p><span className="block font-semibold text-base">{pickupDate}</span><span className="block text-muted">{order.pickupPoint || 'CakeCampus Point'}{order.college && `, ${order.college}`}</span></p>
        </div>

        <ul className="border-t border-line pt-3">
          {order.items.map((i, idx) => (
            <li key={idx} className="mb-1.5"><span className="font-semibold">{i.qty} × {i.cakeNameSnapshot}</span><span className="block text-sm text-muted">{[i.weightKey, i.flavourKey, ...(i.toppingKeys || []), ...(i.addOnKeys || [])].join(', ')}</span></li>
          ))}
          {order.cakeMessage && <li className="mt-2 px-3 py-2 rounded-lg bg-cream text-sm">Write on cake: <strong>{order.cakeMessage}</strong></li>}
        </ul>

        <div className="mt-auto border-t border-line pt-3 flex items-center gap-3">
          {order.payment?.screenshotUrl && (
            <a href={order.payment.screenshotUrl} target="_blank" rel="noopener noreferrer" aria-label="Open the payment screenshot"><img src={order.payment.screenshotUrl} alt="Payment screenshot" className="w-14 h-14 object-cover rounded-xl border border-line" /></a>
          )}
          <p className="flex-1 min-w-0"><span className="block text-xl font-bold">₹{order.totalAmount}</span>
            <span className="block text-sm text-muted wrap-anywhere">{order.payment?.utr ? <>UPI reference <strong className="text-ink">{order.payment.utr}</strong></> : order.payment?.method === 'RAZORPAY' ? 'Razorpay' : 'No payment details yet'}</span></p>
        </div>

        {order.status === 'PAYMENT_SUBMITTED' && (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => {
              const reason = window.prompt('Why is this payment being rejected? The customer will see this.');
              if (reason !== null) handleVerifyPayment(order.orderId, 'REJECT', reason);
            }} className="btn-line">Reject</button>
            <button onClick={() => handleVerifyPayment(order.orderId, 'VERIFY')} className="btn-primary bg-emerald-700! hover:bg-emerald-800!">Verify</button>
          </div>
        )}

        <div className="flex gap-2">
          <label className="flex-1 min-w-0"><span className="sr-only">Status of order {order.orderId}</span>
            <select value={order.status} onChange={(e) => handleStatusChange(order.orderId, e.target.value as CanonicalOrderStatus)} className="field px-3! font-semibold">
              {ALL_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          {isPaid && (
            <button onClick={() => handleSendConfirmationEmail(order.orderId, order.customer.email)} disabled={sendingEmailOrderId === order.orderId} title={`Email the order details to ${order.customer.email}`} className="btn-line px-3!">
              {sendingEmailOrderId === order.orderId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}{sentEmailOrdersMap[order.orderId] ? 'Sent' : 'Email'}
            </button>
          )}
          {order.notion?.pageUrl && <a href={order.notion.pageUrl} target="_blank" rel="noopener noreferrer" className="btn-line px-3!">Notion<ExternalLink className="w-4 h-4" /></a>}
        </div>
      </li>
    );
  };

  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      {/* Phones: a bar at the top and tabs at the bottom. Computers: everything in the sidebar. */}
      <header className="sticky top-0 z-30 lg:h-dvh bg-white lg:bg-blush flex lg:flex-col items-center lg:items-stretch px-4 lg:p-4 h-14 lg:gap-6">
        <p className="flex-1 lg:flex-none lg:px-3 lg:pt-2"><span className="font-serif text-xl lg:text-2xl">CakeCampus</span> <span className="lg:block lg:text-sm text-muted">admin</span></p>
        <nav aria-label="Admin" className="fixed lg:static bottom-0 inset-x-0 grid grid-cols-4 lg:grid-cols-1 lg:gap-1 bg-white border-t border-line lg:border-0 lg:bg-transparent pb-[env(safe-area-inset-bottom)] lg:pb-0">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => { setActiveTab(key); window.scrollTo(0, 0); }} aria-current={activeTab === key ? 'page' : undefined}
              className={`h-16 lg:h-12 lg:px-3 flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1 lg:gap-3 text-xs lg:text-base font-semibold lg:rounded-full lg:px-4! focus-visible:-outline-offset-2! ${activeTab === key ? 'text-berry lg:bg-cream' : 'text-muted hover:text-ink'}`}>
              <Icon className="w-5 h-5" />{label}
            </button>
          ))}
        </nav>
        <div className="hidden lg:block mt-auto">
          <p className="px-3 mb-2 text-sm text-muted truncate" title={adminUser.email}>{adminUser.email}</p>
          {actions.map(({ label, icon: Icon, onClick }) => <button key={label} onClick={onClick} className="w-full h-11 px-3 rounded-full flex items-center gap-3 text-muted hover:text-ink hover:bg-cream"><Icon className="w-5 h-5" />{label}</button>)}
        </div>
        <details className="lg:hidden relative" onClick={e => { if ((e.target as HTMLElement).closest('[data-close]')) e.currentTarget.open = false; }}>
          <summary aria-label="More" className="w-11 h-11 -mr-3 flex items-center justify-center list-none [&::-webkit-details-marker]:hidden"><MoreVertical className="w-5 h-5" /></summary>
          <div className="absolute right-0 top-full w-60 panel p-2 shadow-xl text-ink">
            <p className="px-3 py-2 text-sm text-muted truncate">{adminUser.email}</p>
            {actions.map(({ label, icon: Icon, onClick }) => <button key={label} data-close onClick={onClick} className="w-full h-11 px-3 rounded-xl flex items-center gap-3 hover:bg-blush"><Icon className="w-5 h-5 text-muted" />{label}</button>)}
          </div>
        </details>
      </header>

      <main className="w-full max-w-6xl p-4 sm:p-8 pb-28 lg:pb-10 space-y-4">
        <div className="flex items-center gap-2 min-h-12">
          <h1 className="flex-1 font-serif text-3xl md:text-4xl">{tabs.find(t => t.key === activeTab)!.label}</h1>
          <button onClick={() => { fetchOrders(); fetchCakes(true); fetchPaymentConfig(); }} disabled={isLoadingOrders} aria-label="Refresh" title="Refresh" className="icon-btn bg-white border border-ink/25"><RefreshCw className={`w-5 h-5 ${isLoadingOrders ? 'animate-spin' : ''}`} /></button>
          {activeTab === 'cakes' && <button onClick={() => handleOpenEdit(blankItem(catalogFilter === 'biscuit' ? 'biscuit' : 'cake'))} className="btn-primary px-4!"><Plus className="w-5 h-5" />Add New Item</button>}
        </div>

        {isChangingPassword && (
          <ChangePasswordDialog
            onClose={() => setIsChangingPassword(false)}
            onChanged={() => {
              setIsChangingPassword(false);
              setStatusNotification('Password changed. Use the new one next time you sign in.');
              setTimeout(() => setStatusNotification(null), 6000);
            }}
          />
        )}

        {/* Fixed, so a message is seen however far down the page you are */}
        <div role="status" className="fixed z-40 inset-x-3 bottom-20 lg:bottom-6 lg:left-auto lg:right-6 lg:w-96 pointer-events-none">
          {statusNotification && <p className="p-4 rounded-xl bg-emerald-800 text-white font-semibold shadow-xl">{statusNotification}</p>}
        </div>

        {activeTab === 'orders' ? (
          <>
            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap py-1" role="group" aria-label="Order status">
              {[{ key: 'ALL', label: 'All' }, ...ALL_STATUSES].map(s => <button key={s.key} onClick={() => setFilterStatus(s.key)} aria-pressed={filterStatus === s.key} className={chip(filterStatus === s.key)}>{s.label}</button>)}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {searchBox('Search order ID, name, roll number or phone', searchQuery, setSearchQuery)}
              <div className="flex gap-2">
                <label className="flex-1 sm:w-64 flex items-center gap-2"><span className="text-sm font-semibold whitespace-nowrap">Pickup</span><input type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} className="field px-3!" /></label>
                {filterDate && <button onClick={() => setFilterDate('')} className="btn-line px-3!">Clear date</button>}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 min-h-11">
              <label className="flex items-center gap-2.5 min-h-11 px-1">
                <input type="checkbox" className="w-5 h-5 accent-berry" checked={filteredOrders.length > 0 && selectedOrderIds.length === filteredOrders.length} onChange={(e) => setSelectedOrderIds(e.target.checked ? filteredOrders.map(o => o.orderId) : [])} />
                Select all {filteredOrders.length}
              </label>
              {selectedOrderIds.length > 0 && <button onClick={handleDeleteSelectedOrders} disabled={isDeletingOrders} className="btn-primary min-h-11! bg-red-700! hover:bg-red-800!"><Trash2 className="w-4 h-4" />{isDeletingOrders ? 'Deleting…' : `Delete ${selectedOrderIds.length}`}</button>}
            </div>

            {filteredOrders.length === 0
              ? <p className="panel py-16 px-4 text-center text-muted">{isLoadingOrders ? 'Loading orders…' : 'No orders here. Try another status or date.'}</p>
              : <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{filteredOrders.map(orderCard)}</ul>}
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

            <ul className="panel divide-y divide-line">
              {cakes
                .filter(cake => {
                  const q = catalogSearch.trim().toLowerCase();
                  return (catalogFilter === 'all' || (cake.itemType || 'cake') === catalogFilter) &&
                    (!q || [cake.name, cake.description, cake.category].some(t => t?.toLowerCase().includes(q)));
                })
                .map(cake => {
                  const id = (cake.id || cake._id)!;
                  return (
                    <li key={id} className="p-3 sm:p-4 grid grid-cols-[6rem_1fr] sm:grid-cols-[6rem_1fr_auto] gap-x-3.5 gap-y-2 items-center">
                      <label className="relative w-24 h-24 rounded-2xl overflow-hidden bg-blush cursor-pointer focus-within:ring-2 focus-within:ring-berry" title="Change photo">
                        <img src={cake.images[0]} alt="" className={`w-full h-full object-cover ${cake.isAvailable ? '' : 'grayscale opacity-60'}`} />
                        <span className="absolute inset-x-0 bottom-0 bg-ink/85 text-white text-xs font-semibold py-1 flex items-center justify-center gap-1">
                          {photoSavingId === id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImagePlus className="w-3 h-3" />}{photoSavingId === id ? 'Saving' : 'Change'}
                        </span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Change photo of ${cake.name}`} disabled={photoSavingId !== null} onChange={(e) => handleChangeCover(cake, e.target)} className="sr-only" />
                      </label>
                      <div className="min-w-0">
                        <h3 className="font-serif text-xl leading-tight">{cake.name}</h3>
                        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted"><DietaryBadge dietary={cake.dietary} />{cake.itemType === 'biscuit' ? 'Biscuit' : 'Cake'}, {cake.category || 'no category'}</p>
                        <p className="text-sm mt-0.5">{cake.weights.map(w => `${w.key} ₹${w.price}`).join(', ')}</p>
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                        <button onClick={() => handleToggleAvailability(id, cake.isAvailable)} aria-pressed={cake.isAvailable} aria-label={`${cake.name} is ${cake.isAvailable ? 'on the menu. Hide it' : 'hidden. Show it'}`} className={`min-h-11 px-3 flex-1 sm:w-28 rounded-full border font-semibold inline-flex items-center justify-center gap-1.5 ${cake.isAvailable ? 'bg-emerald-50 text-emerald-900 border-emerald-700/30' : 'bg-white text-muted border-ink/25'}`}>
                          {cake.isAvailable ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}{cake.isAvailable ? 'Visible' : 'Hidden'}
                        </button>
                        <button onClick={() => handleOpenEdit(cake)} aria-label={`Edit ${cake.name}`} className="btn-line min-h-11! flex-1 sm:flex-none">Edit</button>
                        <button onClick={() => handleDeleteItem(id, cake.name)} aria-label={`Delete ${cake.name}`} className="icon-btn text-muted hover:text-berry"><Trash2 className="w-5 h-5" /></button>
                      </div>
                    </li>
                  );
                })}
            </ul>

            {editingCake && (
              <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={() => setEditingCake(null)} aria-labelledby="item-title" className="sheet sm:max-w-3xl! open:flex flex-col max-h-[96dvh]! p-0">
                <div className="px-4 sm:px-6 py-3 border-b border-line flex items-center justify-between gap-3">
                  <h2 id="item-title" className="font-serif text-2xl truncate">{isNewItem ? 'Add a new item' : `Edit ${editingCake.name}`}</h2>
                  <button type="button" aria-label="Close" onClick={() => setEditingCake(null)} className="icon-btn -mr-2"><X className="w-5 h-5" /></button>
                </div>

                <form onSubmit={handleSaveEditedCake} className="flex-1 min-h-0 flex flex-col">
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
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
                        <select value={editingCake.dietary || 'eggless'} onChange={(e) => setEditingCake({ ...editingCake, dietary: e.target.value as 'eggless' | 'egg' })} className="field">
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
                                : <button type="button" onClick={() => setEditingCake({ ...editingCake, images: [imgUrl, ...editingCake.images.filter((_, i) => i !== idx)] })} className="min-h-11 text-sm font-semibold inline-flex items-center gap-1"><ArrowUp className="w-4 h-4" />Set Cover</button>}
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
                        <button type="button" onClick={() => editFileInputRef.current?.click()} disabled={isUploadingImage} className="min-h-32 rounded-xl border-2 border-dashed border-ink/40 hover:border-berry font-semibold flex flex-col items-center justify-center gap-1.5">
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
                      <div inert className="w-72 max-w-full">
                        <CakeCard item={{
                          ...editingCake,
                          name: editingCake.name || 'Item name',
                          weights: editingCake.weights.some(w => w.price) ? editingCake.weights.filter(w => w.price) : editingCake.weights
                        }} />
                      </div>
                    </section>

                    {!isNewItem && <button type="button" onClick={() => handleDeleteItem(editingCake.id || editingCake._id!, editingCake.name)} className="min-h-11 inline-flex items-center gap-2 font-semibold text-red-800"><Trash2 className="w-5 h-5" />Delete this item</button>}
                  </div>

                  <div className="p-3 sm:px-6 border-t border-line pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                    {editSuccessMsg && <p role="status" className="notice-ok mb-3">{editSuccessMsg}</p>}
                    <div className="flex sm:justify-end gap-3">
                      <button type="button" onClick={() => setEditingCake(null)} className="btn-line flex-1 sm:flex-none">Cancel</button>
                      <button type="submit" disabled={isSavingItem || isUploadingImage || !!editSuccessMsg} className="btn-primary flex-1 sm:flex-none">{isSavingItem && <Loader2 className="w-4 h-4 animate-spin" />}{isSavingItem ? 'Saving…' : isNewItem ? 'Add to menu' : 'Save changes'}</button>
                    </div>
                  </div>
                </form>
              </dialog>
            )}
          </>
        ) : activeTab === 'colleges' ? (
          <div className="grid lg:grid-cols-[20rem_1fr] gap-4 items-start">
            <form onSubmit={handleAddCollege} className="panel p-4 space-y-4">
              <h2 className="font-serif text-2xl">Add a campus</h2>
              {([
                ['College name', newCollegeName, setNewCollegeName, 150, 'IIT Bombay'],
                ['Short code, no spaces', newCollegeCode, setNewCollegeCode, 20, 'IITB'],
                ['City or area (optional)', newCollegeLocation, setNewCollegeLocation, 100, 'Powai, Mumbai'],
                ['Pickup point (optional)', newCollegePickupPoint, setNewCollegePickupPoint, 150, 'SAC Ground Floor Counter']
              ] as const).map(([label, value, set, max, example], i) => (
                <label key={label} className="block"><span className="label">{label}</span>
                  <input type="text" placeholder={example} value={value} onChange={(e) => set(e.target.value)} required={i < 2} pattern={i === 1 ? '[A-Za-z0-9_\\-]+' : undefined} maxLength={max} className="field" />
                </label>
              ))}
              <button type="submit" disabled={isAddingCollege || !newCollegeName.trim()} className="btn-primary w-full">{isAddingCollege && <Loader2 className="w-4 h-4 animate-spin" />}Add campus</button>
            </form>

            <div className="space-y-3 min-w-0">
              <div className="flex">{searchBox('Search campuses', collegeSearch, setCollegeSearch)}</div>
              <ul className="panel divide-y divide-line">
                {colleges
                  .filter(c => [c.name, c.code, c.location, c.pickupPoint].some(t => t?.toLowerCase().includes(collegeSearch.trim().toLowerCase())))
                  .map(college => {
                    const id = college.id || college._id || college.name;
                    return (
                      <li key={id} className="p-4 flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold">{college.name} <span className="font-normal text-muted">({college.code})</span></h3>
                          <p className="text-sm text-muted">{[college.pickupPoint, college.location].filter(Boolean).join(', ')}</p>
                        </div>
                        <button onClick={() => handleDeleteCollege(id, college.name)} aria-label={`Delete ${college.name}`} className="icon-btn text-muted hover:text-berry"><Trash2 className="w-5 h-5" /></button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-4 items-start">
            <section className="panel p-4 sm:p-5">
              <h2 className="font-serif text-2xl">The QR code customers scan</h2>
              <p className="text-sm text-muted">{customUpiQrUrl ? 'Your own uploaded picture.' : 'Made automatically from your UPI ID.'}</p>
              <img src={customUpiQrUrl || dynamicQrPreview || `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=upi://pay?pa=${encodeURIComponent(campusUpiId)}`} alt={`QR code that pays ${campusUpiId}`} className="w-52 h-52 object-contain mx-auto my-4" />
              <p className="text-center mb-4"><span className="block font-semibold">{campusUpiPayeeName}</span><span className="text-muted wrap-anywhere">{campusUpiId}</span></p>
              <input ref={qrUploadInputRef} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload a QR picture" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleQrDeviceUpload(file);
              }} />
              <div className="grid gap-2">
                <button type="button" onClick={() => qrUploadInputRef.current?.click()} disabled={isUploadingQr} className="btn-line">{isUploadingQr ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{isUploadingQr ? 'Uploading…' : 'Upload your own QR picture'}</button>
                {customUpiQrUrl && <button type="button" onClick={handleResetCustomQr} className="min-h-11 font-semibold text-berry">Go back to the automatic QR code</button>}
              </div>
            </section>

            <div className="space-y-4">
              <form onSubmit={handleSavePaymentSettings} className="panel p-4 sm:p-5 space-y-4">
                <h2 className="font-serif text-2xl">UPI account</h2>
                <label className="block"><span className="label">UPI ID that receives the money</span>
                  <input type="text" placeholder="name@bank" value={campusUpiId} onChange={(e) => setCampusUpiId(e.target.value)} maxLength={100} className="field" required />
                </label>
                <label className="block"><span className="label">Name shown in the customer’s UPI app</span>
                  <input type="text" value={campusUpiPayeeName} onChange={(e) => setCampusUpiPayeeName(e.target.value)} maxLength={100} className="field" required />
                </label>
                <label className="block"><span className="label">Link to your own QR picture (optional)</span>
                  <input type="url" placeholder="Filled in when you upload one" value={customUpiQrUrl} onChange={(e) => setCustomUpiQrUrl(e.target.value)} className="field" />
                </label>
                <button type="submit" disabled={isSavingPaymentSettings} className="btn-primary w-full">{isSavingPaymentSettings && <Loader2 className="w-4 h-4 animate-spin" />}Save payment details</button>
              </form>

              <section className="panel p-4 sm:p-5">
                <label className="label" htmlFor="delivery-charge">Campus delivery charge (₹)</label>
                <div className="flex gap-2">
                  <input id="delivery-charge" type="number" value={deliveryCharge} onChange={(e) => setDeliveryCharge(Number(e.target.value))} min={0} max={100000} className="field" />
                  <button onClick={handleUpdateDeliveryCharge} disabled={isUpdatingSettings} className="btn-line">{isUpdatingSettings ? 'Saving…' : 'Save'}</button>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
