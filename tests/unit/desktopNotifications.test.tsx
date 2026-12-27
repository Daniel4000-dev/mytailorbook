// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { NotificationItem } from '@/lib/hooks/useNotifications';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, back: vi.fn() }),
}));

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) => {
    const { unoptimized: _unopt, ...rest } = props;
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...rest} alt={rest.alt || ''} />;
  },
}));

vi.mock('@/components/ui/Symbol/Symbol', () => ({
  default: ({ name }: { name: string }) => <span data-icon={name} />,
}));

import DesktopNotificationsWorkspace from '../../app/(app)/notifications/_components/DesktopNotificationsWorkspace';

const NOW_ISO = new Date().toISOString();

const RICH_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n-1',
    title: 'Deposit Received — ₦50,000',
    subtitle: 'Chidi Okafor settled 50% deposit via Bank Transfer for Senator 2-Piece.',
    category: 'payments',
    timestamp: NOW_ISO,
    actorName: 'Chidi Okafor',
    orderId: 'ord-senator-1',
    href: '/production/ord-senator-1',
    actionLabel: 'Open Order',
  },
  {
    id: 'n-2',
    title: 'Cutting Stage Completed',
    subtitle: 'Musa Cutter moved Silk Kaftan to Sewing.',
    category: 'production',
    timestamp: NOW_ISO,
    actorName: 'Musa Cutter',
    orderId: 'ord-kaftan-2',
    readAt: NOW_ISO,
  },
  {
    id: 'n-3',
    title: 'Urgent Fitting Tomorrow',
    subtitle: 'Amina Bello bridal fitting at 10:00 AM.',
    category: 'clients',
    tone: 'alert',
    timestamp: NOW_ISO,
    actorName: 'Amina Bello',
    href: '/calendar',
  },
];

describe('DesktopNotificationsWorkspace (Split Inbox)', () => {
  const onMarkRead = vi.fn();
  const onMarkAllRead = vi.fn();

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Rich inbox with grouping, reader pane, Prev/Next stepper, search, Mark All Read, and navigation CTA', () => {
    render(
      <DesktopNotificationsWorkspace
        notifications={RICH_NOTIFICATIONS}
        readIds={new Set(['n-2'])}
        unreadCount={2}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
      />
    );

    // Reader auto-selects first notification
    const reader = screen.getByLabelText('Notification Reader');
    expect(reader.textContent).toContain('Deposit Received — ₦50,000');
    expect(reader.textContent).toContain('1 of 3');

    // Step to next notification -> marks read or displays item 2
    fireEvent.click(screen.getByRole('button', { name: 'Next notification' }));
    expect(reader.textContent).toContain('Cutting Stage Completed');
    expect(reader.textContent).toContain('2 of 3');

    // Step back and click primary action CTA
    fireEvent.click(screen.getByRole('button', { name: 'Previous notification' }));
    fireEvent.click(screen.getByRole('button', { name: /Open Order/i }));
    expect(mockPush).toHaveBeenCalledWith('/production/ord-senator-1');

    // Filter by Payments category
    fireEvent.click(screen.getByRole('tab', { name: /Payments/i }));
    expect(reader.textContent).toContain('1 of 1');

    // Mark All Read button
    fireEvent.click(screen.getByRole('button', { name: /Mark All Read/i }));
    expect(onMarkAllRead).toHaveBeenCalledTimes(1);
  });

  it('renders Sparse / All Caught Up empty inbox cleanly', () => {
    render(
      <DesktopNotificationsWorkspace
        notifications={[]}
        readIds={new Set()}
        unreadCount={0}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
      />
    );

    expect(screen.getByText('No Notifications Yet')).toBeTruthy();
    expect(screen.getByLabelText('Notification Reader').textContent).toContain('Inbox Ready');
  });

  it('handles Edge-Case / Corrupted notification fields safely without crashing', () => {
    const corrupted: NotificationItem[] = [
      {
        id: 'n-corrupt',
        title: '',
        subtitle: '',
        category: 'system',
        timestamp: 'not-a-valid-date',
      },
    ];

    render(
      <DesktopNotificationsWorkspace
        notifications={corrupted}
        readIds={new Set()}
        unreadCount={1}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
      />
    );

    const reader = screen.getByLabelText('Notification Reader');
    expect(reader.textContent).toContain('Workshop Update');
    expect(reader.textContent).toContain('Recent update');

    // Unmatched search shows reset button
    fireEvent.change(screen.getByLabelText('Search notifications'), {
      target: { value: 'zzzz-none' },
    });
    expect(screen.getByRole('button', { name: 'Show All Notifications' })).toBeTruthy();
  });
});
