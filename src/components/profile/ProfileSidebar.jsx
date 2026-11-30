import { User, Ticket, Calendar, Heart, LogOut } from 'lucide-react';
import { motion } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../hooks/useAuth';
import { useWishlist } from '../../hooks/useWishlist';

const ProfileSidebar = () => {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const { wishlistCount } = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await signOut();
    navigate('/');
  };

  const navItems = [
    { label: t('nav.profile'), icon: <User size={18} />, path: '/profile' },
    { label: t('nav.myTickets'), icon: <Ticket size={18} />, path: '/my-tickets' },
    { label: t('nav.myBookings'), icon: <Calendar size={18} />, path: '/bookings' },
    { label: t('nav.wishlist'), icon: <Heart size={18} />, path: '/wishlist', count: wishlistCount },
  ];

  return (
    <div className="flex flex-col gap-2 w-full">
      {navItems.map((item) => {
        const isActive = location.pathname === item.path;
        return (
          <button
            key={item.label}
            onClick={() => navigate(item.path)}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-medium transition-all duration-300 ${
              isActive
                ? 'bg-ticket-burgundy/10 text-ticket-charcoal border border-ticket-gold/20'
                : 'text-ticket-charcoal/60 hover:bg-ivory hover:text-ticket-charcoal border border-transparent'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className={isActive ? 'text-ticket-burgundy' : 'text-ticket-charcoal/40'}>
                {item.icon}
              </span>
              <span>{item.label}</span>
            </div>
            {typeof item.count === 'number' && item.count > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#7A1F2B]/10 text-[#7A1F2B] border border-[#7A1F2B]/20">
                {item.count}
              </span>
            )}
          </button>
        );
      })}

      <div className="h-[1px] bg-beige/40 my-4" />

      <button
        onClick={handleLogout}
        className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium text-red-600/80 hover:bg-red-50 hover:text-red-600 transition-all duration-300"
      >
        <LogOut size={18} />
        {t('nav.signOut')}
      </button>
    </div>
  );
};

export default ProfileSidebar;
