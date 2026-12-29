import { toast } from 'react-hot-toast';
import { initialAuthState, useAuth } from '../contexts/AuthContext';
import axios from '../lib/axios';
import { useNavigate } from 'react-router-dom';
import { useCookies } from 'react-cookie';
import { useT } from '../i18n';

export default function useLogout() {
  const { setAuth } = useAuth();
  const navigate = useNavigate();
  const removeCookie = useCookies(['userDetails'])[2];
  const { t } = useT();

  const logout = async () => {
    try {
      await axios('/auth/logout', {
        withCredentials: true,
      });
      setAuth(initialAuthState);
      removeCookie('userDetails');
      toast.success(t('logout.done'));
      navigate('/login');
    } catch {
      toast.error(t('common.error'));
    }
  };

  return logout;
}
