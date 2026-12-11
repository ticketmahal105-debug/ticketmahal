import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { SessionWarningModal, SessionExpiredModal } from './SessionTimeoutModals';
import { TM_RETURN_PATH_KEY } from '../../utils/sessionTimeoutUtils';
import { isSafeRelativeRedirectPath } from '../../utils/cancellationUtils';

/**
 * Coordinates global Ticket Mahal inactivity warning, forced re-authentication, and return-path recovery.
 */
export default function SessionTimeoutController() {
  const {
    sessionWarning,
    sessionExpired,
    staySignedIn,
    signOut,
    dismissExpiredModal,
  } = useAuth();
  const navigate = useNavigate();

  const handleSignInAgain = () => {
    let returnPath = sessionExpired?.returnPath || '/';
    try {
      const stored = sessionStorage.getItem(TM_RETURN_PATH_KEY);
      if (isSafeRelativeRedirectPath(stored)) {
        returnPath = stored;
      }
    } catch (_) {}

    dismissExpiredModal();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tm-open-auth-modal', {
        detail: { step: 'login', returnPath }
      }));
    }
    if (!isSafeRelativeRedirectPath(returnPath) || returnPath.startsWith('/admin')) {
      navigate('/', {
        replace: true,
        state: { openAuth: true, from: { pathname: returnPath, search: '' } },
      });
    }
  };

  return (
    <>
      <SessionWarningModal
        isOpen={Boolean(sessionWarning?.isOpen)}
        remainingSeconds={sessionWarning?.remainingSeconds || 0}
        isValidating={Boolean(sessionWarning?.isValidating)}
        onStaySignedIn={staySignedIn}
        onSignOut={signOut}
      />
      <SessionExpiredModal
        isOpen={Boolean(sessionExpired?.isOpen)}
        onSignInAgain={handleSignInAgain}
        onDismiss={dismissExpiredModal}
      />
    </>
  );
}
