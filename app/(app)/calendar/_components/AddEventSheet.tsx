'use client';

import { useState, useEffect } from 'react';
import BottomSheet from '@/components/ui/BottomSheet/BottomSheet';
import Input from '@/components/ui/Input/Input';
import Select from '@/components/ui/Select/Select';
import TextArea from '@/components/ui/TextArea/TextArea';
import Symbol from '@/components/ui/Symbol/Symbol';
import Avatar from '@/components/ui/Avatar/Avatar';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { createCalendarEvent } from '@/app/actions/calendar';
import { getWhatsAppLink, formatPhone } from '@/lib/formatters';
import type { CalendarEvent, CalendarEventType } from '@/lib/types';
import styles from './AddEventSheet.module.css';

interface AddEventSheetProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDate?: string;
  onEventCreated: (newEvent?: CalendarEvent) => void;
}

const PRIMARY_TYPES: {
  value: CalendarEventType;
  label: string;
  sub: string;
  icon: string;
  submitLabel: string;
}[] = [
  { value: 'fitting', label: 'Fitting', sub: 'Try-on & pins', icon: 'checkroom', submitLabel: 'Schedule Fitting' },
  { value: 'dispatch', label: 'Delivery', sub: 'Pickup / dispatch', icon: 'inventory_2', submitLabel: 'Schedule Delivery' },
  { value: 'meeting', label: 'Consult', sub: 'Design & measure', icon: 'person', submitLabel: 'Schedule Consult' },
  { value: 'general_task', label: 'Task', sub: 'Workshop item', icon: 'task_alt', submitLabel: 'Schedule Task' },
];

const MORE_EVENT_TYPES: { value: CalendarEventType; label: string }[] = [
  { value: 'fabric_delivery', label: 'Fabric / Material Drop-off' },
  { value: 'market_run', label: 'Fabric Market Run (Balogun / Tejuosho)' },
  { value: 'payment_followup', label: 'Balance Payment Follow-up' },
  { value: 'shop_maintenance', label: 'Machine Needles & Generator Service' },
  { value: 'off_day', label: 'Shop Off Day / Holiday' },
];

const TIME_PRESETS = [
  { label: '10:00 AM', start: '10:00', end: '11:00' },
  { label: '12:00 PM', start: '12:00', end: '13:00' },
  { label: '02:00 PM', start: '14:00', end: '15:00' },
  { label: '04:00 PM', start: '16:00', end: '17:00' },
];

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function AddEventSheet({
  isOpen,
  onClose,
  defaultDate,
  onEventCreated,
}: AddEventSheetProps) {
  const { user } = useAuth();
  const { customers, orders, currentShop, isDemoMode } = useData();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<CalendarEventType>('fitting');
  const [showMoreTypes, setShowMoreTypes] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [date, setDate] = useState(defaultDate || getLocalTodayStr());
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [sendWhatsAppNotice, setSendWhatsAppNotice] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync date cleanly whenever the sheet opens for a newly selected calendar day
  useEffect(() => {
    if (isOpen) {
      setDate(defaultDate || getLocalTodayStr());
    }
  }, [isOpen, defaultDate]);

  // Active orders for currently selected customer
  const customerOrders = selectedCustomerId
    ? orders.filter((o) => o.customerId === selectedCustomerId && o.status !== 'Delivered')
    : [];

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const isMoreTypeSelected = MORE_EVENT_TYPES.some((t) => t.value === type);

  const primaryTypeMatch = PRIMARY_TYPES.find((t) => t.value === type);
  const submitLabel = primaryTypeMatch?.submitLabel || 'Schedule Event';

  const handleSelectPrimaryType = (nextType: CalendarEventType) => {
    setType(nextType);
    setShowMoreTypes(false);
  };

  // Handle client selection and auto-fill fitting details
  const handleCustomerChange = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const client = customers.find((c) => c.id === customerId);
    if (!client) {
      setSelectedOrderId('');
      return;
    }

    const clientOrders = orders.filter((o) => o.customerId === customerId && o.status !== 'Delivered');
    if (clientOrders.length > 0) {
      setSelectedOrderId(clientOrders[0].id);
      const orderSummary = clientOrders[0].styleName || clientOrders[0].orderDetails || 'Bespoke Order';
      if (type === 'fitting') {
        setTitle(`Fitting: ${client.fullName} (${orderSummary})`);
      } else {
        setTitle(`${client.fullName} - ${orderSummary}`);
      }
    } else {
      setSelectedOrderId('');
      if (type === 'fitting') {
        setTitle(`Fitting: ${client.fullName}`);
      } else {
        setTitle(`Appointment: ${client.fullName}`);
      }
    }
  };

  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    const ord = orders.find((o) => o.id === orderId);
    if (ord && selectedCustomer) {
      const orderSummary = ord.styleName || ord.orderDetails || 'Bespoke Order';
      if (type === 'fitting') {
        setTitle(`Fitting: ${selectedCustomer.fullName} (${orderSummary})`);
      } else {
        setTitle(`${selectedCustomer.fullName} - ${orderSummary}`);
      }
    }
  };

  const handleApplyTimePreset = (start: string, end: string) => {
    setStartTime(start);
    setEndTime(end);
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setType('fitting');
    setShowMoreTypes(false);
    setSelectedCustomerId('');
    setSelectedOrderId('');
    setStartTime('');
    setEndTime('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter an event title', 'error');
      return;
    }

    const shopId = user?.shopId || currentShop?.id || 'demo-shop';
    setIsSubmitting(true);

    const openWhatsAppIfEnabled = () => {
      if (sendWhatsAppNotice && selectedCustomer?.whatsappNumber) {
        const timeStr = startTime ? ` at ${startTime}` : '';
        const shopName = currentShop?.name || 'our shop';
        const formattedDate = new Date(`${date}T00:00:00`).toLocaleDateString('en-NG', {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        });
        const addrText = currentShop?.address ? `\n\nShop Address: ${currentShop.address}.` : '';
        const msg = `Hello ${selectedCustomer.fullName},\n\nWarm reminder from ${shopName} regarding your fitting appointment scheduled for ${formattedDate}${timeStr}.${addrText}\n\nPlease let us know if you need to adjust this timing. See you soon!`;
        window.open(getWhatsAppLink(selectedCustomer.whatsappNumber, msg), '_blank');
      }
    };

    if (isDemoMode) {
      const demoEvent: CalendarEvent = {
        id: `demo-evt-${Date.now()}`,
        shopId,
        title: title.trim(),
        description: description.trim() || undefined,
        type,
        date,
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        relatedCustomerId: selectedCustomerId || undefined,
        relatedOrderId: selectedOrderId || undefined,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };

      setIsSubmitting(false);
      showToast('Event scheduled successfully', 'success');
      onEventCreated(demoEvent);
      openWhatsAppIfEnabled();
      onClose();
      resetForm();
      return;
    }

    const { success, error } = await createCalendarEvent({
      shopId,
      title: title.trim(),
      description: description.trim() || undefined,
      type,
      date,
      startTime: startTime || undefined,
      endTime: endTime || undefined,
      relatedOrderId: selectedOrderId || undefined,
      relatedCustomerId: selectedCustomerId || undefined,
    });

    setIsSubmitting(false);

    if (success) {
      showToast('Appointment scheduled successfully', 'success');
      onEventCreated();
      openWhatsAppIfEnabled();
      onClose();
      resetForm();
    } else {
      showToast(error || 'Failed to schedule event', 'error');
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Schedule Fitting or Event"
      variant="panel"
      noPadding
    >
      <form onSubmit={handleSubmit} className={styles.sheetForm}>
        <div className={styles.scrollBody}>
          {/* 1. Quick Event Type Selector */}
          <div className={styles.sectionBlock}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionLabel}>Event Category</span>
              <button
                type="button"
                className={styles.moreTypesBtn}
                onClick={() => setShowMoreTypes((prev) => !prev)}
              >
                {showMoreTypes || isMoreTypeSelected ? 'Hide extra types' : 'More types'}
              </button>
            </div>

            <div className={styles.typeGrid} role="radiogroup" aria-label="Primary event categories">
              {PRIMARY_TYPES.map((item) => {
                const active = type === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.typeTile} ${active ? styles.typeTileActive : ''}`}
                    onClick={() => handleSelectPrimaryType(item.value)}
                  >
                    <span className={`${styles.typeTileIcon} ${active ? styles.typeTileIconActive : ''}`}>
                      <Symbol name={item.icon} size={17} />
                    </span>
                    <span className={styles.typeTileTitle}>{item.label}</span>
                    <span className={styles.typeTileSub}>{item.sub}</span>
                  </button>
                );
              })}
            </div>

            {(showMoreTypes || isMoreTypeSelected) && (
              <div className={styles.moreTypesWrap}>
                <Select
                  label="Other Workshop Event"
                  value={isMoreTypeSelected ? type : ''}
                  onChange={(e) => {
                    if (e.target.value) setType(e.target.value as CalendarEventType);
                  }}
                  options={[
                    { value: '', label: 'Choose another workshop event…' },
                    ...MORE_EVENT_TYPES,
                  ]}
                />
              </div>
            )}
          </div>

          {/* 2. Client & Garment Card */}
          <div className={styles.surfaceCard}>
            <span className={styles.cardHeading}>Client &amp; Details</span>

            <div className={styles.field}>
              <Select
                label="Link Client (Optional)"
                value={selectedCustomerId}
                onChange={(e) => handleCustomerChange(e.target.value)}
                options={[
                  { value: '', label: 'General Workshop Event (No client)' },
                  ...customers.map((c) => ({
                    value: c.id,
                    label: `${c.fullName}${c.whatsappNumber ? ` (${formatPhone(c.whatsappNumber)})` : ''}`,
                  })),
                ]}
              />
            </div>

            {selectedCustomer && (
              <div className={styles.selectedClientStrip}>
                <Avatar name={selectedCustomer.fullName} size="sm" />
                <div className={styles.selectedClientInfo}>
                  <span className={styles.selectedClientName}>{selectedCustomer.fullName}</span>
                  <span className={styles.selectedClientMeta}>
                    {selectedCustomer.whatsappNumber
                      ? formatPhone(selectedCustomer.whatsappNumber)
                      : 'No WhatsApp number'}
                    {customerOrders.length > 0 ? ` · ${customerOrders.length} active order${customerOrders.length > 1 ? 's' : ''}` : ''}
                  </span>
                </div>
              </div>
            )}

            {selectedCustomerId && customerOrders.length > 0 && (
              <div className={styles.field}>
                <Select
                  label="Link Garment / Order"
                  value={selectedOrderId}
                  onChange={(e) => handleOrderChange(e.target.value)}
                  options={[
                    { value: '', label: 'General / No specific outfit' },
                    ...customerOrders.map((o) => ({
                      value: o.id,
                      label: `${o.styleName || o.orderDetails || 'Order'} (${o.status})`,
                    })),
                  ]}
                />
              </div>
            )}

            <div className={styles.field}>
              <Input
                label="Event Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. 2nd Fitting: Chief Adeleke"
                required
              />
            </div>
          </div>

          {/* 3. Date & Time Schedule Card */}
          <div className={styles.surfaceCard}>
            <span className={styles.cardHeading}>Date &amp; Time</span>

            <div className={styles.field}>
              <Input
                type="date"
                label="Date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <div className={styles.presetsSection}>
              <span className={styles.presetsLabel}>Quick Start Slots</span>
              <div className={styles.presetsRow}>
                {TIME_PRESETS.map((p) => {
                  const isActive = startTime === p.start;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      className={`${styles.timeChip} ${isActive ? styles.timeChipActive : ''}`}
                      onClick={() => handleApplyTimePreset(p.start, p.end)}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.timeRow}>
              <div className={styles.timeCol}>
                <Input
                  type="time"
                  label="Start Time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className={styles.timeCol}>
                <Input
                  type="time"
                  label="End Time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* 4. Notes & Branded WhatsApp Toggle */}
          <div className={styles.surfaceCard}>
            <span className={styles.cardHeading}>Notes &amp; Notification</span>

            <div className={styles.field}>
              <TextArea
                label={type === 'fitting' ? 'Fitting Notes (Optional)' : 'Event Notes (Optional)'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Check chest ease, sleeve pitch, and hem length"
                rows={2}
              />
            </div>

            {selectedCustomer?.whatsappNumber && (
              <button
                type="button"
                role="switch"
                aria-checked={sendWhatsAppNotice}
                className={`${styles.whatsappToggleCard} ${sendWhatsAppNotice ? styles.whatsappToggleActive : ''}`}
                onClick={() => setSendWhatsAppNotice((prev) => !prev)}
              >
                <span className={styles.whatsappIconBadge}>
                  <WhatsappIcon size={16} />
                </span>
                <div className={styles.whatsappTextCol}>
                  <span className={styles.whatsappTitle}>
                    Send WhatsApp reminder to {selectedCustomer.fullName}
                  </span>
                  <span className={styles.whatsappSub}>
                    Opens a pre-filled confirmation message right after saving
                  </span>
                </div>
                <span className={`${styles.switchTrack} ${sendWhatsAppNotice ? styles.switchTrackOn : ''}`}>
                  <span className={styles.switchThumb} />
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className={styles.stickyFooter}>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.submitBtn} disabled={isSubmitting}>
            <Symbol name="event" size={16} />
            <span>{isSubmitting ? 'Scheduling…' : submitLabel}</span>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
