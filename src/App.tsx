import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { Footer } from './components/Footer';
import { CartBar } from './components/CartBar';
import { AuthModal } from './components/AuthModal';

import { SignInScreen } from './components/screens/SignInScreen';
import { CollegeSelectScreen } from './components/screens/CollegeSelectScreen';
import { HomeScreen } from './components/screens/HomeScreen';
import { CakesCatalogScreen } from './components/screens/CakesCatalogScreen';
import { CakeDetailScreen } from './components/screens/CakeDetailScreen';
import { CartScreen } from './components/screens/CartScreen';
import { CheckoutScreen } from './components/screens/CheckoutScreen';
import { SuccessScreen } from './components/screens/SuccessScreen';
import { OrderTrackScreen } from './components/screens/OrderTrackScreen';
import { AboutScreen } from './components/screens/AboutScreen';
import { ContactScreen } from './components/screens/ContactScreen';
import { AdminScreen } from './components/screens/AdminScreen';

const AppContent: React.FC = () => {
  const {
    currentScreen,
    customerToken,
    customerUser,
    selectedCollege,
    isAuthModalOpen,
    setIsAuthModalOpen,
    authModalMode
  } = useApp();

  // Scroll to top on every screen change
  React.useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentScreen]);

  if (currentScreen === 'admin') {
    return (
      <div className="min-h-screen bg-white text-ink flex flex-col font-sans">
        <AdminScreen />
      </div>
    );
  }

  if (!customerToken && !customerUser) {
    return <SignInScreen />;
  }

  if ((!selectedCollege && !customerUser?.college) || currentScreen === 'college-select') {
    return <CollegeSelectScreen />;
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
      default:            return <HomeScreen />;
    }
  };

  return (
    <div className="min-h-screen bg-white text-ink flex flex-col font-sans">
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
