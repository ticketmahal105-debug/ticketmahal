import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { initialAuthCallbackState, clearInitialAuthCallbackState } from './lib/supabase';
import { AuthProvider } from './context/AuthContext';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import BrowseCategories from './components/BrowseCategories';
import PromoBanner from './components/PromoBanner';
import RecommendedShows from './components/RecommendedShows';
import PremiereShows from './components/PremiereShows';
import LiveInRhythm from './components/LiveInRhythm';
import BeyondTheWalls from './components/BeyondTheWalls';
import TheLaughLounge from './components/TheLaughLounge';
import TheatreAndPlays from './components/TheatreAndPlays';
import ExperiencesAndAttractions from './components/ExperiencesAndAttractions';
import PopularEvents from './components/PopularEvents';
import Footer from './components/Footer';
import ResetPassword from './pages/ResetPassword';
import AuthCallback from './pages/AuthCallback';
import ProtectedRoute from './routes/ProtectedRoute';
import ProfilePage from './pages/ProfilePage';
import MyTicketsPage from './pages/MyTicketsPage';
import MyBookingsPage from './pages/MyBookingsPage';
import BookingDetailsPage from './pages/BookingDetailsPage';
import WishlistPage from './pages/WishlistPage';
import EventDetailsPage from './pages/EventDetailsPage';
import CategoryPage from './pages/CategoryPage';
import EventsPage from './pages/EventsPage';
import SearchResultsPage from './pages/SearchResultsPage';
import VenuesPage from './pages/VenuesPage';
import OrganizersPage from './pages/OrganizersPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import FaqsPage from './pages/FaqsPage';
import NotFoundPage from './pages/NotFoundPage';
import TermsPage from './pages/TermsPage';
import PrivacyPage from './pages/PrivacyPage';
import RefundPolicyPage from './pages/RefundPolicyPage';
import PaymentCallbackPage from './pages/PaymentCallbackPage';
import ViewTicketPage from './pages/ViewTicketPage';
import TicketVerificationPage from './pages/TicketVerificationPage';
import { WishlistProvider } from './context/WishlistContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { LocationProvider } from './context/LocationContext';
import { CartProvider } from './context/CartContext';
import CartDrawer from './components/cart/CartDrawer';
import CartPage from './pages/CartPage';
import SessionTimeoutController from './components/auth/SessionTimeoutController';
import AdminRoute from './routes/AdminRoute';
import AdminLayout from './admin/layouts/AdminLayout';
import AdminDashboard from './admin/pages/AdminDashboard';
import AdminEvents from './admin/pages/AdminEvents';
import AdminEventForm from './admin/pages/AdminEventForm';
import AdminBookings from './admin/pages/AdminBookings';
import AdminBookingDetails from './admin/pages/AdminBookingDetails';
import AdminTickets from './admin/pages/AdminTickets';
import AdminUsers from './admin/pages/AdminUsers';
import AdminPromoCodes from './admin/pages/AdminPromoCodes';
import AdminCategories from './admin/pages/AdminCategories';
import AdminVenues from './admin/pages/AdminVenues';
import AdminReports from './admin/pages/AdminReports';
import AdminCheckIn from './admin/pages/AdminCheckIn';
import { usePageSeo } from './utils/seoUtils';

function Home() {
  usePageSeo({
    title: 'Ticket Mahal — Premier Live Events, Concerts & Cinema in the UAE',
    description: 'Discover and book verified tickets to premiere cinema, live concerts, theatre shows, and attractions across Dubai, Abu Dhabi, and the UAE with Ticket Mahal.',
    canonicalPath: '/',
  });

  return (
    <div className="bg-premium-noise min-h-screen selection:bg-ticket-burgundy/30 selection:text-charcoal flex flex-col justify-between">
      <Navbar />
      <main className="flex-1">
        <Hero />
        <BrowseCategories />
        <PromoBanner />
        <RecommendedShows />
        <PremiereShows />
        <LiveInRhythm />
        <BeyondTheWalls />
        <TheLaughLounge />
        <TheatreAndPlays />
        <ExperiencesAndAttractions />
        <PopularEvents />
      </main>
      <Footer />
    </div>
  );
}


function AuthCallbackHandler() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    // If already on /auth/callback or /reset-password, do nothing
    if (location.pathname === '/auth/callback' || location.pathname === '/reset-password') {
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const rawHash = window.location.hash.startsWith('#')
      ? window.location.hash.substring(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);

    const type = searchParams.get('type') || hashParams.get('type');

    // If password recovery link, route to /reset-password
    if (type === 'recovery') {
      clearInitialAuthCallbackState();
      navigate('/reset-password' + window.location.search + window.location.hash, { replace: true });
      return;
    }

    // Check for email verification / auth callback indicators in current URL search or hash
    const hasCode = searchParams.has('code');
    const hasTokenHash = searchParams.has('token_hash');
    const hasSignupType =
      type === 'signup' ||
      type === 'email_verification' ||
      type === 'email_change' ||
      type === 'invite';
    const hasAccessToken = hashParams.has('access_token');
    const hasAuthError =
      searchParams.has('error_code') ||
      hashParams.has('error_code') ||
      searchParams.has('error') ||
      hashParams.has('error');

    // Check initial auth state only on the initial mount when params might have been present
    const initialHadParams = initialAuthCallbackState.hasAuthParams;

    if (
      hasCode ||
      hasTokenHash ||
      (hasAccessToken && (hasSignupType || !type)) ||
      hasAuthError ||
      initialHadParams
    ) {
      // Clear initial state so that once the user is redirected or navigates away, it never bounces back
      clearInitialAuthCallbackState();
      navigate('/auth/callback' + window.location.search + window.location.hash, { replace: true });
    }
  }, [location, navigate]);

  return null;
}

function App() {
  return (
    <AuthProvider>
      <CartProvider>
      <WishlistProvider>
        <CurrencyProvider>
          <LocationProvider>
            <BrowserRouter>
          <AuthCallbackHandler />
          <SessionTimeoutController />
          <CartDrawer />
          <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/search" element={<SearchResultsPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/events/:slug" element={<EventDetailsPage />} />
          <Route path="/venues" element={<VenuesPage />} />
          <Route path="/organizers" element={<OrganizersPage />} />
          <Route path="/become-an-organizer" element={<OrganizersPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/about-us" element={<AboutPage />} />
          <Route path="/careers" element={<AboutPage />} />
          <Route path="/press" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/contact-us" element={<ContactPage />} />
          <Route path="/faqs" element={<FaqsPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/terms-and-conditions" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/privacy-policy" element={<PrivacyPage />} />
          <Route path="/refund-policy" element={<RefundPolicyPage />} />
          <Route path="/refunds" element={<RefundPolicyPage />} />
          <Route path="/payment/callback" element={<PaymentCallbackPage />} />
          <Route path="/category/:categorySlug" element={<CategoryPage />} />
          <Route path="/categories" element={<CategoryPage />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          
          {/* Protected Routes Example */}
          <Route 
            path="/profile" 
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/my-tickets" 
            element={
              <ProtectedRoute>
                <MyTicketsPage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/my-tickets/:bookingNumber" 
            element={
              <ProtectedRoute>
                <ViewTicketPage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/tickets/access/:token" 
            element={<ViewTicketPage />} 
          />
          <Route 
            path="/tickets/download/:token" 
            element={<ViewTicketPage />} 
          />
          <Route 
            path="/e-ticket/:token" 
            element={<ViewTicketPage />} 
          />
          <Route 
            path="/view-ticket/:bookingOrTicketId" 
            element={<ViewTicketPage />} 
          />
          <Route 
            path="/ticket/:bookingOrTicketId" 
            element={<ViewTicketPage />} 
          />
          <Route 
            path="/verify-ticket/:token" 
            element={<TicketVerificationPage />} 
          />
          <Route 
            path="/my-bookings" 
            element={
              <ProtectedRoute>
                <MyBookingsPage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/my-bookings/:bookingNumber" 
            element={
              <ProtectedRoute>
                <BookingDetailsPage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/bookings" 
            element={
              <ProtectedRoute>
                <MyBookingsPage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/bookings/:bookingNumber" 
            element={
              <ProtectedRoute>
                <BookingDetailsPage />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/wishlist" 
            element={
              <ProtectedRoute>
                <WishlistPage />
              </ProtectedRoute>
            } 
          />

          {/* Admin Routes */}
          <Route path="/admin" element={<AdminRoute><AdminLayout /></AdminRoute>}>
            <Route index element={<AdminDashboard />} />
            <Route path="events" element={<AdminEvents />} />
            <Route path="events/new" element={<AdminEventForm />} />
            <Route path="events/:id/edit" element={<AdminEventForm />} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="bookings/:bookingNumber" element={<AdminBookingDetails />} />
            <Route path="tickets" element={<AdminTickets />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="promo-codes" element={<AdminPromoCodes />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="venues" element={<AdminVenues />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="checkin" element={<AdminCheckIn />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Branded 404 Catch-All Route for invalid URLs */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
        </LocationProvider>
        </CurrencyProvider>
      </WishlistProvider>
      </CartProvider>
    </AuthProvider>
  );
}

export default App;
