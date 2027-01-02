import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { useTilt } from './components/common/useTilt';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { Footer } from './components/Footer';
import { CartBar } from './components/CartBar';
import { AuthModal } from './components/AuthModal';

import { ScreenType } from './types';
import { SignInScreen } from './components/screens/SignInScreen';
import { HomeScreen } from './components/screens/HomeScreen';
import { CakesCatalogScreen } from './components/screens/CakesCatalogScreen';
import { CakeDetailScreen } from './components/screens/CakeDetailScreen';
import { CartScreen } from './components/screens/CartScreen';
import { CheckoutScreen } from './components/screens/CheckoutScreen';
import { SuccessScreen } from './components/screens/SuccessScreen';
import { OrderTrackScreen } from './components/screens/OrderTrackScreen';
import { AboutScreen } from './components/screens/AboutScreen';
import { ContactScreen } from './components/screens/ContactScreen';
import { PoliciesScreen } from './components/screens/PoliciesScreen';
import { AdminScreen } from './components/screens/AdminScreen';

const TITLES: Partial<Record<ScreenType, string>> = {
  catalog: 'Menu', cart: 'Your cart', checkout: 'Checkout', success: 'Order placed', track: 'My orders', about: 'About', contact: 'Help and contact', policies: 'Refunds and policies', admin: 'Admin'
};

const AppContent: React.FC = () => {
  const {
    currentScreen,
    selectedCake,
    customerToken,
    customerUser,
    isAuthModalOpen,
    setIsAuthModalOpen,
    authModalMode
  } = useApp();

  useTilt();

  // Scroll to top on every screen change
  React.useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentScreen]);

  const isSignedOut = currentScreen !== 'admin' && currentScreen !== 'policies' && !customerToken && !customerUser;
  const title = isSignedOut ? 'Sign in' : currentScreen === 'cake-detail' ? selectedCake?.name || 'Menu' : TITLES[currentScreen];
  const page = isSignedOut ? 'signin' : currentScreen === 'cake-detail' ? `cake ${selectedCake?.id}` : currentScreen;
  const lastPage = React.useRef('');
  React.useEffect(() => {
    document.title = title ? `${title} | CakeCampus` : 'CakeCampus | Fresh cakes, picked up on campus';
    // Keyboard and screen-reader users start at the heading of the page they moved to
    const heading = document.querySelector('h1');
    if (lastPage.current && lastPage.current !== page && heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    lastPage.current = page;
  }, [page, title]);

  if (currentScreen === 'admin') {
    return (
      <div className="min-h-screen text-ink flex flex-col font-sans">
        <AdminScreen />
      </div>
    );
  }

  if (currentScreen === 'policies' && !customerToken && !customerUser) {
    return <main className="min-h-screen text-ink font-sans"><PoliciesScreen /></main>;
  }

  if (isSignedOut) {
    return <SignInScreen />;
  }

  const renderScreen = () => {
    switch (currentScreen) {
      case 'home':        return <HomeScreen />;
      case 'catalog':     return <CakesCatalogScreen />;
      case 'cake-detail': return <CakeDetailScreen />;
      case 'cart':        return <CartScreen />;
      case 'checkout':    return <CheckoutScreen />;
      case 'success':     return <SuccessScreen />;
      case 'track':       return <OrderTrackScreen />;
      case 'about':       return <AboutScreen />;
      case 'contact':     return <ContactScreen />;
      case 'policies':    return <PoliciesScreen />;
      default:            return <HomeScreen />;
    }
  };

  return (
    <div className="min-h-screen text-ink flex flex-col font-sans">
      <Header />
      <main key={currentScreen} className="flex-1">
        {renderScreen()}
      </main>
      <Footer />
      <CartBar />
      <BottomNav />

      {/* Root-Level Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        initialMode={authModalMode}
      />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
