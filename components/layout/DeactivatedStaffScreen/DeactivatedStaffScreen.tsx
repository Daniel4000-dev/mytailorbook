'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { leaveWorkshopForOwnShopAction } from '@/app/auth-actions';
import Button from '@/components/ui/Button/Button';
import Symbol from '@/components/ui/Symbol/Symbol';
import { ROUTES } from '@/lib/routes';

interface DeactivatedStaffScreenProps {
  shopName?: string;
}

export default function DeactivatedStaffScreen({ shopName }: DeactivatedStaffScreenProps) {
  const router = useRouter();
  const { user, refreshProfile, logout } = useAuth();
  const { showToast } = useToast();
  const [startingOwnShop, setStartingOwnShop] = useState(false);

  const handleStartOwnWorkshop = async () => {
    setStartingOwnShop(true);
    try {
      const res = await leaveWorkshopForOwnShopAction();
      if (res?.error) {
        showToast(res.error, 'error');
        setStartingOwnShop(false);
        return;
      }
      if (typeof window !== 'undefined') {
        localStorage.removeItem('mtb-swr-cache');
      }
      await refreshProfile();
      router.replace(ROUTES.onboarding);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start setup right now', 'error');
      setStartingOwnShop(false);
    }
  };

  return (
    <div
      data-testid="deactivated-staff-screen"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        background: 'var(--sf-bg-page)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '440px',
          background: 'var(--sf-bg-surface)',
          border: '1px solid var(--sf-border-light)',
          borderRadius: '20px',
          padding: '28px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '16px',
            background: 'var(--sf-bg-subtle)',
            color: 'var(--sf-text-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto',
          }}
        >
          <Symbol name="storefront" size={28} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h1
            style={{
              fontSize: '20px',
              fontWeight: 700,
              color: 'var(--sf-text-primary)',
              margin: 0,
              lineHeight: 1.3,
            }}
          >
            {shopName ? `Your access to ${shopName} has ended` : 'Your team access has ended'}
          </h1>
          <p
            style={{
              fontSize: '14px',
              color: 'var(--sf-text-secondary)',
              margin: 0,
              lineHeight: 1.55,
            }}
          >
            {user?.name ? `Hi ${user.name.split(' ')[0]}, your` : 'Your'} previous workshop administrator deactivated your team access. Ready to run your own tailoring business? Open your own workshop right now using your same email and password.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
          <Button
            variant="primary"
            fullWidth
            loading={startingOwnShop}
            onClick={handleStartOwnWorkshop}
          >
            Start Your Own Workshop
          </Button>
          <Button variant="ghost" fullWidth onClick={logout} disabled={startingOwnShop}>
            Log Out
          </Button>
        </div>
      </div>
    </div>
  );
}
