'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useData } from '@/contexts/DataContext';
import TopBar from '@/components/layout/TopBar/TopBar';
import Symbol from '@/components/ui/Symbol/Symbol';
import Avatar from '@/components/ui/Avatar/Avatar';
import MoneyInput from '@/components/ui/MoneyInput/MoneyInput';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import { formatCurrency, getWhatsAppLink, getShopCurrency } from '@/lib/formatters';
import { resolveCanonicalStyleName } from '@/lib/constants';
import type { Customer } from '@/lib/types';
import { useToast } from '@/contexts/ToastContext';
import { useIsDesktop } from '@/lib/hooks/useIsDesktop';
import styles from './page.module.css';

interface SavedQuote {
  id: string;
  clientName: string;
  clientPhone: string;
  garmentTitle: string;
  fabricSourcing: 'customer' | 'shop';
  totalCost: number;
  recommendedPrice: number;
  depositAmount: number;
  turnaroundDays: number;
  createdAt: string;
}

const STYLE_BENCHMARKS: Record<string, { cost: number; fabricYards: number; male: boolean }> = {
  'Senator Suit': { cost: 22000, fabricYards: 4, male: true },
  'Royal 3-Piece Agbada': { cost: 55000, fabricYards: 7, male: true },
  'Luxury Kaftan': { cost: 18000, fabricYards: 4, male: true },
  'Two-Piece Suit': { cost: 65000, fabricYards: 3.5, male: true },
  'Safari Suit': { cost: 24000, fabricYards: 4, male: true },
  'Casual Danshiki': { cost: 14000, fabricYards: 3, male: true },
  'Royal Silk Boubou': { cost: 28000, fabricYards: 4, male: false },
  'Corset Lace Gown': { cost: 48000, fabricYards: 5, male: false },
  'Ankara Mermaid Gown': { cost: 32000, fabricYards: 6, male: false },
  'Two-Piece Silk Set': { cost: 26000, fabricYards: 3.5, male: false },
  'Chic Jumpsuit': { cost: 22000, fabricYards: 3.5, male: false },
};

const STYLE_PRESETS_MALE = [
  'Senator Suit',
  'Royal 3-Piece Agbada',
  'Luxury Kaftan',
  'Two-Piece Suit',
  'Safari Suit',
  'Casual Danshiki',
];

const STYLE_PRESETS_FEMALE = [
  'Royal Silk Boubou',
  'Corset Lace Gown',
  'Ankara Mermaid Gown',
  'Two-Piece Silk Set',
  'Chic Jumpsuit',
];

const MARKUP_PRESETS = [
  { label: '+30%', value: '30' },
  { label: '+50%', value: '50' },
  { label: '+70%', value: '70' },
  { label: '+100%', value: '100' },
];

const DEPOSIT_PRESETS = [
  { label: '50%', value: 50 },
  { label: '60%', value: 60 },
  { label: '70%', value: 70 },
  { label: '100%', value: 100 },
];

const TURNAROUND_PRESETS = [
  { label: 'Standard', sub: '10–14 days', days: 12, rushFeePercent: 0 },
  { label: 'Express', sub: '5–7 days · +15%', days: 6, rushFeePercent: 15 },
  { label: 'Urgent', sub: '2–3 days · +30%', days: 3, rushFeePercent: 30 },
];

export default function QuoteEstimatorPage() {
  const router = useRouter();
  const { currentShop, customers, updateCustomerProfile } = useData();
  const { showToast } = useToast();
  const isDesktop = useIsDesktop();

  const currency = getShopCurrency(currentShop);
  const shopName = currentShop?.name || 'Tailor Shop';

  // Client Selection State
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [showWalkInFields, setShowWalkInFields] = useState(false);
  const [manualCustomerName, setManualCustomerName] = useState('');
  const [manualCustomerPhone, setManualCustomerPhone] = useState('');
  const searchDropdownRef = useRef<HTMLDivElement>(null);
  const recentDropdownRef = useRef<HTMLDivElement>(null);

  // Style & Fabric Sourcing
  const [genderTab, setGenderTab] = useState<'male' | 'female'>('male');
  const [garmentTitle, setGarmentTitle] = useState('Senator Suit');
  const [fabricSourcing, setFabricSourcing] = useState<'customer' | 'shop'>('shop');
  const [tailoringCost, setTailoringCost] = useState('22000');
  const [fabricYards, setFabricYards] = useState('4');
  const [fabricRatePerYard, setFabricRatePerYard] = useState('0');

  // Turnaround, Markup & Deposit
  const [turnaroundIndex, setTurnaroundIndex] = useState(0);
  const [marginPercent, setMarginPercent] = useState('50');
  const [depositPercent, setDepositPercent] = useState(70);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // UI Utility States
  const [copied, setCopied] = useState(false);
  const [showRecentTray, setShowRecentTray] = useState(false);
  const [recentQuotes, setRecentQuotes] = useState<SavedQuote[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('mtb_recent_quotes_')) {
          const raw = localStorage.getItem(key);
          if (raw) return JSON.parse(raw);
        }
      }
    } catch {}
    return [];
  });

  // Auto-select customer from query param (?customer=xyz)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const custId = params.get('customer');
    if (custId && customers.length > 0 && !selectedCustomer) {
      const match = customers.find((c) => c.id === custId);
      if (match) {
        setSelectedCustomer(match);
        setCustomerSearch(match.fullName);
        if (match.gender === 'female') {
          setGenderTab('female');
          setGarmentTitle('Royal Silk Boubou');
          setTailoringCost('28000');
        } else {
          setGenderTab('male');
          setGarmentTitle('Senator Suit');
          setTailoringCost('22000');
        }
      }
    }
  }, [customers, selectedCustomer]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(target)) {
        setShowSearchDropdown(false);
      }
      if (recentDropdownRef.current && !recentDropdownRef.current.contains(target)) {
        setShowRecentTray(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Load shop-scoped recent quotes from localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem(`mtb_recent_quotes_${currentShop?.id || 'default'}`);
      if (stored) setRecentQuotes(JSON.parse(stored));
    } catch {
      // Ignore cache errors
    }
  }, [currentShop?.id]);

  const recordRecentQuote = (quote: SavedQuote) => {
    try {
      const updated = [quote, ...recentQuotes.filter((q) => q.id !== quote.id)].slice(0, 5);
      setRecentQuotes(updated);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`mtb_recent_quotes_${currentShop?.id || 'default'}`, JSON.stringify(updated));
      }
    } catch {
      // Ignore cache errors
    }
  };

  // Search autocomplete for existing clients
  const searchResults = useMemo(() => {
    if (!customerSearch.trim()) return [];
    const query = customerSearch.toLowerCase().trim();
    const digits = query.replace(/\D/g, '');
    return customers
      .filter((c) => {
        if (c.fullName.toLowerCase().includes(query)) return true;
        if (digits && c.whatsappNumber.includes(digits)) return true;
        return false;
      })
      .slice(0, 5);
  }, [customers, customerSearch]);

  const activeCustomerName = selectedCustomer ? selectedCustomer.fullName : manualCustomerName.trim();
  const activeCustomerPhone = selectedCustomer ? selectedCustomer.whatsappNumber : manualCustomerPhone.trim();

  // Calculations
  const calculatedFabricCost = useMemo(() => {
    if (fabricSourcing === 'customer') return 0;
    const y = parseFloat(fabricYards) || 0;
    const r = parseFloat(fabricRatePerYard) || 0;
    return Math.round(y * r);
  }, [fabricSourcing, fabricYards, fabricRatePerYard]);

  const baseCost = useMemo(() => {
    const labor = parseInt(tailoringCost, 10) || 0;
    return labor + calculatedFabricCost;
  }, [tailoringCost, calculatedFabricCost]);

  const activeTurnaround = TURNAROUND_PRESETS[turnaroundIndex] || TURNAROUND_PRESETS[0];
  const rushFeeMultiplier = 1 + activeTurnaround.rushFeePercent / 100;
  const markup = parseFloat(marginPercent) || 0;
  const markupMultiplier = 1 + markup / 100;

  const recommendedPrice = Math.round(baseCost * markupMultiplier * rushFeeMultiplier);
  const depositAmount = Math.round((recommendedPrice * depositPercent) / 100);
  const effectiveDepositPercent = recommendedPrice > 0 ? Math.round((depositAmount / recommendedPrice) * 100) : 0;
  const balanceDue = Math.max(0, recommendedPrice - depositAmount);

  const estimatedCompletionDate = useMemo(() => {
    const target = new Date();
    target.setDate(target.getDate() + activeTurnaround.days);
    return target.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, [activeTurnaround.days]);

  const handleSelectStyle = (style: string) => {
    setGarmentTitle(style);
    const benchmark = STYLE_BENCHMARKS[style];
    if (benchmark) {
      setFabricYards(benchmark.fabricYards.toString());
      setTailoringCost(benchmark.cost.toString());
    }
  };

  const autoTagCustomerStyle = () => {
    if (!selectedCustomer || !garmentTitle.trim()) return;
    const canonical = resolveCanonicalStyleName(garmentTitle, selectedCustomer.gender);
    if (!canonical) return;
    const existing = selectedCustomer.preferredStyles || [];
    if (!existing.includes(canonical)) {
      const updated = [...existing, canonical];
      setSelectedCustomer({ ...selectedCustomer, preferredStyles: updated });
      void Promise.resolve(updateCustomerProfile(selectedCustomer.id, { preferredStyles: updated })).catch(() => {});
    }
  };

  const handleConvertToOrder = () => {
    autoTagCustomerStyle();
    const custId = selectedCustomer?.id || '';
    const styleQuery = encodeURIComponent(garmentTitle.trim() || 'Custom Outfit');
    const priceQuery = encodeURIComponent(recommendedPrice.toString());
    const materialQuery = encodeURIComponent(fabricSourcing);

    const noteSummary = `[QUOTATION] ${garmentTitle}. Fabric: ${
      fabricSourcing === 'customer' ? 'Client Provided' : `Shop Sourced (${fabricYards} yds)`
    }. Est. Production Cost: ${formatCurrency(baseCost, currency)}. Target: ${estimatedCompletionDate}. Deposit: ${formatCurrency(
      depositAmount,
      currency
    )} (${effectiveDepositPercent}%).`;

    recordRecentQuote({
      id: `quote-${Date.now()}`,
      clientName: activeCustomerName || 'Walk-in Client',
      clientPhone: activeCustomerPhone,
      garmentTitle,
      fabricSourcing,
      totalCost: baseCost,
      recommendedPrice,
      depositAmount,
      turnaroundDays: activeTurnaround.days,
      createdAt: new Date().toISOString(),
    });

    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + activeTurnaround.days);
    const dueDateString = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;
    const priorityParam = activeTurnaround.rushFeePercent >= 30 ? 'urgent' : activeTurnaround.rushFeePercent > 0 ? 'high' : 'normal';

    let targetUrl = `/orders/new?style=${styleQuery}&price=${priceQuery}&material=${materialQuery}&notes=${encodeURIComponent(
      noteSummary
    )}&deposit=${encodeURIComponent(depositAmount.toString())}&dueDate=${encodeURIComponent(dueDateString)}&priority=${priorityParam}`;

    if (custId) {
      targetUrl += `&customer=${custId}`;
    } else {
      if (manualCustomerName) targetUrl += `&clientName=${encodeURIComponent(manualCustomerName)}`;
      if (manualCustomerPhone) targetUrl += `&phone=${encodeURIComponent(manualCustomerPhone)}`;
    }

    showToast('Converting quote to order...', 'success');
    router.push(targetUrl);
  };

  const generateQuoteMessage = () => {
    const greeting = activeCustomerName ? `Hello ${activeCustomerName}` : 'Hello';
    const fabricNote =
      fabricSourcing === 'customer'
        ? '• Fabric: Client Provided (delivered to shop)'
        : calculatedFabricCost > 0
        ? `• Fabric: Sourced by Shop (${fabricYards} yds @ ${formatCurrency(parseFloat(fabricRatePerYard) || 0, currency)}/yd)`
        : '• Fabric: Sourced & Supplied by Shop';

    const depositLine =
      effectiveDepositPercent < 100
        ? `Required Deposit (${effectiveDepositPercent}%): ${formatCurrency(depositAmount, currency)}
Balance Upon Fitting/Delivery: ${formatCurrency(balanceDue, currency)}`
        : `Payment: Full Payment of ${formatCurrency(recommendedPrice, currency)}`;

    return `${greeting}!

Here is your price quotation from ${shopName}:

Outfit: ${garmentTitle || 'Custom Outfit'}
${fabricNote}
• Tailoring: Custom Tailoring & Finishing
• Turnaround: ${activeTurnaround.label} (${activeTurnaround.sub.split(' · ')[0]}, Est. Delivery: ${estimatedCompletionDate})
─────────────────────────
Total Price: ${formatCurrency(recommendedPrice, currency)}
${depositLine}

To confirm your order and schedule measurement or fitting, please reply to this message. We look forward to working with you!

${shopName}`;
  };

  const handleSendWhatsApp = () => {
    autoTagCustomerStyle();
    recordRecentQuote({
      id: `quote-${Date.now()}`,
      clientName: activeCustomerName || 'Walk-in Client',
      clientPhone: activeCustomerPhone,
      garmentTitle,
      fabricSourcing,
      totalCost: baseCost,
      recommendedPrice,
      depositAmount,
      turnaroundDays: activeTurnaround.days,
      createdAt: new Date().toISOString(),
    });

    const text = generateQuoteMessage();
    if (activeCustomerPhone) {
      window.open(getWhatsAppLink(activeCustomerPhone, text), '_blank');
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    }
  };

  const handleCopyQuote = () => {
    autoTagCustomerStyle();
    const text = generateQuoteMessage();
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('Quotation text copied to clipboard', 'success');
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleRestoreSavedQuote = (saved: SavedQuote) => {
    setGarmentTitle(saved.garmentTitle);
    setFabricSourcing(saved.fabricSourcing);
    setManualCustomerName(saved.clientName);
    setManualCustomerPhone(saved.clientPhone);
    setShowWalkInFields(Boolean(saved.clientName || saved.clientPhone));
    setTailoringCost(saved.totalCost.toString());
    setFabricRatePerYard('0');
    showToast(`Loaded quote for ${saved.clientName}`, 'info');
    setShowRecentTray(false);
  };

  const handleReset = () => {
    setGarmentTitle('Senator Suit');
    setGenderTab('male');
    setFabricSourcing('shop');
    setFabricYards('4');
    setFabricRatePerYard('0');
    setTailoringCost('22000');
    setSelectedCustomer(null);
    setCustomerSearch('');
    setShowWalkInFields(false);
    setManualCustomerName('');
    setManualCustomerPhone('');
    setMarginPercent('50');
    setTurnaroundIndex(0);
    setDepositPercent(70);
    showToast('Quotation inputs reset', 'info');
  };

  return (
    <>
      {!isDesktop && (
        <div className="noPrint">
          <TopBar
            title="Quick Quote"
            subtitle="Build clean estimates and send to clients in seconds"
            showBack
            onBack={() => router.back()}
          />
        </div>
      )}

      <div className={styles.container}>
        {isDesktop && (
          <div className={`${styles.desktopHeaderWrap} noPrint`}>
            <header className={styles.desktopHeader}>
              <div>
                <h1 className={styles.desktopTitle}>Quick Quote Estimator</h1>
                <p className={styles.desktopSubtitle}>
                  Build tailored estimates, share via WhatsApp, or convert straight into a workshop order.
                </p>
              </div>
              <div className={styles.desktopHeaderActions}>
                <button type="button" className={styles.desktopResetBtn} onClick={handleReset}>
                  <Symbol name="sync" size={15} />
                  <span>Reset</span>
                </button>
                <button type="button" className={styles.desktopConvertBtn} onClick={handleConvertToOrder}>
                  <Symbol name="add" size={16} />
                  <span>Convert to Order</span>
                </button>
              </div>
            </header>
          </div>
        )}
        {/* --- PRINT ONLY INVOICE --- */}
        <div className={styles.printOnly}>
          <div className={styles.printHeader}>
            <div>
              <h1 className={styles.printShopName}>{shopName}</h1>
              <p className={styles.printDocType}>Price Quotation &amp; Estimate</p>
            </div>
            <div className={styles.printMeta}>
              <h2 className={styles.printDocLabel}>ESTIMATE</h2>
              <p className={styles.printDate}>Date: {new Date().toLocaleDateString()}</p>
            </div>
          </div>

          <div className={styles.printClientSection}>
            <div>
              <h3 className={styles.printSubheading}>Quotation Prepared For:</h3>
              <p className={styles.printClientName}>{activeCustomerName || 'Client'}</p>
              {activeCustomerPhone && <p className={styles.printClientPhone}>{activeCustomerPhone}</p>}
            </div>
            <div style={{ textAlign: 'right' }}>
              <h3 className={styles.printSubheading}>Garment Specification:</h3>
              <p className={styles.printGarmentTitle}>{garmentTitle || 'Custom Tailoring'}</p>
              <p className={styles.printDeliveryDate}>Estimated Delivery: {estimatedCompletionDate}</p>
            </div>
          </div>

          <table className={styles.printTable}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Item / Description</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Materials, Tailoring &amp; Finishing</td>
                <td style={{ textAlign: 'right' }}>{formatCurrency(baseCost, currency)}</td>
              </tr>
            </tbody>
          </table>

          <div className={styles.printTotalRow}>
            <div className={styles.printTotalBox}>
              <div className={styles.printTotalLine}>
                <span>Production Cost</span>
                <span>{formatCurrency(baseCost, currency)}</span>
              </div>
              <div className={`${styles.printTotalLine} ${styles.printGrandTotal}`}>
                <span>Total Quotation</span>
                <span>{formatCurrency(recommendedPrice, currency)}</span>
              </div>
              <div className={styles.printTotalLine} style={{ marginTop: '8px', color: '#4B5563' }}>
                <span>Required Deposit ({effectiveDepositPercent}%)</span>
                <span>{formatCurrency(depositAmount, currency)}</span>
              </div>
              <div className={styles.printTotalLine} style={{ color: '#4B5563' }}>
                <span>Balance Due on Delivery</span>
                <span>{formatCurrency(balanceDue, currency)}</span>
              </div>
            </div>
          </div>

          <div className={styles.printFooter}>
            <p>Thank you for choosing {shopName}. Valid for 14 days from date of issue.</p>
          </div>
        </div>
        {/* --- END PRINT ONLY --- */}

        {/* --- INTERACTIVE ON-SCREEN WORKSPACE --- */}
        <div className={`${styles.workspace} noPrint`}>
          {/* Compact Mobile Live Strip (Hidden on Desktop where sticky summary card is visible) */}
          <div className={styles.mobileLiveStrip}>
            <div className={styles.mobileLiveStripLeft}>
              <span className={styles.mobileLiveKicker}>Live Estimate</span>
              <span className={styles.mobileLivePrice}>{formatCurrency(recommendedPrice, currency)}</span>
            </div>
            <div className={styles.mobileLiveStripRight}>
              <span className={styles.mobileLiveMeta}>
                Deposit {effectiveDepositPercent}% · {formatCurrency(depositAmount, currency)}
              </span>
              <span className={styles.mobileLiveSub}>Est. {estimatedCompletionDate}</span>
            </div>
          </div>

          {/* ── LEFT COLUMN: CLEAN 3-SECTION FORM ── */}
          <div className={styles.formColumn}>
            {/* Section 1: Outfit & Fabric */}
            <section className={styles.sectionCard}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <span className={styles.stepBadge}>1</span>
                  <h2 className={styles.sectionTitle}>Outfit &amp; Fabric</h2>
                </div>

                <div className={styles.segmentedControl} role="tablist" aria-label="Style category">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={genderTab === 'male'}
                    className={`${styles.segmentBtn} ${genderTab === 'male' ? styles.segmentBtnActive : ''}`}
                    onClick={() => {
                      setGenderTab('male');
                      handleSelectStyle('Senator Suit');
                    }}
                  >
                    Gentlemen
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={genderTab === 'female'}
                    className={`${styles.segmentBtn} ${genderTab === 'female' ? styles.segmentBtnActive : ''}`}
                    onClick={() => {
                      setGenderTab('female');
                      handleSelectStyle('Royal Silk Boubou');
                    }}
                  >
                    Ladies
                  </button>
                </div>
              </div>

              <div className={styles.chipScroller}>
                {(genderTab === 'male' ? STYLE_PRESETS_MALE : STYLE_PRESETS_FEMALE).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`${styles.styleChip} ${garmentTitle === preset ? styles.styleChipActive : ''}`}
                    onClick={() => handleSelectStyle(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor="quote-garment-title">
                  Garment Name
                </label>
                <input
                  id="quote-garment-title"
                  type="text"
                  className={styles.input}
                  placeholder="e.g. Senator Suit with Chest Embroidery"
                  value={garmentTitle}
                  onChange={(e) => setGarmentTitle(e.target.value)}
                />
              </div>

              <div className={styles.divider} />

              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Fabric Source</span>
                <div className={styles.twoColToggle}>
                  <button
                    type="button"
                    className={`${styles.choiceTile} ${fabricSourcing === 'shop' ? styles.choiceTileActive : ''}`}
                    onClick={() => setFabricSourcing('shop')}
                  >
                    <Symbol name="storefront" size={16} />
                    <span>Shop supplies cloth</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.choiceTile} ${fabricSourcing === 'customer' ? styles.choiceTileActive : ''}`}
                    onClick={() => setFabricSourcing('customer')}
                  >
                    <Symbol name="person" size={16} />
                    <span>Client brings cloth</span>
                  </button>
                </div>
              </div>

              {fabricSourcing === 'shop' && (
                <div className={styles.fabricCalcRow}>
                  <div className={styles.fieldGroup}>
                    <label className={styles.fieldLabel} htmlFor="quote-fabric-yards">
                      Yards
                    </label>
                    <input
                      id="quote-fabric-yards"
                      type="number"
                      step="0.5"
                      min="0"
                      className={styles.input}
                      placeholder="4"
                      value={fabricYards}
                      onChange={(e) => setFabricYards(e.target.value)}
                    />
                  </div>
                  <div className={styles.fieldGroup}>
                    <span className={styles.fieldLabel}>Price / Yard ({currency})</span>
                    <MoneyInput
                      value={fabricRatePerYard}
                      onChange={(val) => setFabricRatePerYard(val)}
                      placeholder="4,000"
                    />
                  </div>
                  {calculatedFabricCost > 0 && (
                    <div className={styles.fabricSubtotalPill}>
                      Fabric total: <strong>{formatCurrency(calculatedFabricCost, currency)}</strong>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Section 2: Workmanship & Pricing */}
            <section className={styles.sectionCard}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <span className={styles.stepBadge}>2</span>
                  <h2 className={styles.sectionTitle}>Workmanship &amp; Pricing</h2>
                </div>
              </div>

              <div className={styles.pricingGrid}>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Sewing &amp; Workmanship ({currency})</span>
                  <MoneyInput
                    value={tailoringCost}
                    onChange={(val) => setTailoringCost(val)}
                    placeholder="22,000"
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Profit Markup</span>
                  <div className={styles.markupSegmented}>
                    {MARKUP_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        className={`${styles.markupBtn} ${marginPercent === preset.value ? styles.markupBtnActive : ''}`}
                        onClick={() => setMarginPercent(preset.value)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Clean Progressive Disclosure for Deposit & Delivery Timeline */}
              <div className={styles.accordion}>
                <button
                  type="button"
                  className={styles.accordionTrigger}
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  aria-expanded={showAdvanced}
                >
                  <span className={styles.accordionTitle}>
                    <Symbol name="tune" size={16} />
                    <span>Deposit ({depositPercent}%) &amp; Delivery ({activeTurnaround.label})</span>
                  </span>
                  <Symbol
                    name="expand_more"
                    size={18}
                    className={`${styles.chevron} ${showAdvanced ? styles.chevronOpen : ''}`}
                  />
                </button>

                {showAdvanced && (
                  <div className={styles.accordionBody}>
                    <div className={styles.fieldGroup}>
                      <span className={styles.fieldLabel}>Upfront Deposit</span>
                      <div className={styles.pillRow}>
                        {DEPOSIT_PRESETS.map((dep) => (
                          <button
                            key={dep.value}
                            type="button"
                            className={`${styles.optionPill} ${depositPercent === dep.value ? styles.optionPillActive : ''}`}
                            onClick={() => setDepositPercent(dep.value)}
                          >
                            {dep.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.fieldGroup}>
                      <span className={styles.fieldLabel}>Turnaround Speed</span>
                      <div className={styles.turnaroundGrid}>
                        {TURNAROUND_PRESETS.map((preset, idx) => (
                          <button
                            key={preset.label}
                            type="button"
                            className={`${styles.turnaroundTile} ${turnaroundIndex === idx ? styles.turnaroundTileActive : ''}`}
                            onClick={() => setTurnaroundIndex(idx)}
                          >
                            <span className={styles.turnaroundName}>{preset.label}</span>
                            <span className={styles.turnaroundSub}>{preset.sub}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Section 3: Client (Optional) */}
            <section className={styles.sectionCard}>
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <span className={styles.stepBadge}>3</span>
                  <h2 className={styles.sectionTitle}>
                    Client <span className={styles.optionalTag}>Optional</span>
                  </h2>
                </div>

                {!selectedCustomer && (
                  <button
                    type="button"
                    className={styles.textLinkBtn}
                    onClick={() => setShowWalkInFields(!showWalkInFields)}
                  >
                    {showWalkInFields ? 'Hide walk-in fields' : '+ Walk-in client'}
                  </button>
                )}
              </div>

              {selectedCustomer ? (
                <div className={styles.selectedClientBar}>
                  <div className={styles.selectedClientLeft}>
                    <Avatar name={selectedCustomer.fullName} size="sm" />
                    <div>
                      <p className={styles.selectedClientName}>{selectedCustomer.fullName}</p>
                      <span className={styles.selectedClientPhone}>{selectedCustomer.whatsappNumber}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.changeClientBtn}
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerSearch('');
                    }}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div ref={searchDropdownRef} className={styles.clientSearchWrap}>
                  <div className={styles.searchInputBox}>
                    <Symbol name="search" size={17} className={styles.searchIcon} />
                    <input
                      type="text"
                      className={styles.searchInput}
                      placeholder="Search saved client by name or phone..."
                      value={customerSearch}
                      onChange={(e) => {
                        setCustomerSearch(e.target.value);
                        setShowSearchDropdown(true);
                      }}
                      onFocus={() => setShowSearchDropdown(true)}
                    />
                    {customerSearch && (
                      <button
                        type="button"
                        className={styles.clearSearchBtn}
                        onClick={() => setCustomerSearch('')}
                        aria-label="Clear client search"
                      >
                        <Symbol name="close" size={15} />
                      </button>
                    )}
                  </div>

                  {showSearchDropdown && searchResults.length > 0 && (
                    <div className={styles.searchDropdown}>
                      {searchResults.map((cust) => (
                        <button
                          key={cust.id}
                          type="button"
                          className={styles.searchItem}
                          onClick={() => {
                            setSelectedCustomer(cust);
                            setShowSearchDropdown(false);
                            setCustomerSearch('');
                          }}
                        >
                          <Avatar name={cust.fullName} size="sm" />
                          <div className={styles.searchItemText}>
                            <span className={styles.searchItemName}>{cust.fullName}</span>
                            <span className={styles.searchItemPhone}>{cust.whatsappNumber}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {showWalkInFields && (
                    <div className={styles.walkInGrid}>
                      <input
                        type="text"
                        className={styles.input}
                        placeholder="Walk-in client name"
                        value={manualCustomerName}
                        onChange={(e) => setManualCustomerName(e.target.value)}
                      />
                      <input
                        type="tel"
                        className={styles.input}
                        placeholder="WhatsApp phone number"
                        value={manualCustomerPhone}
                        onChange={(e) => setManualCustomerPhone(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* ── RIGHT COLUMN: STICKY LIVE QUOTE SUMMARY CARD ── */}
          <aside className={styles.summaryColumn}>
            <div className={styles.summaryCard}>
              <div className={styles.summaryTopRow}>
                <span className={styles.summaryKicker}>Live Quotation</span>
                <div className={styles.summaryTopActions}>
                  {recentQuotes.length > 0 && (
                    <div className={styles.recentWrap} ref={recentDropdownRef}>
                      <button
                        type="button"
                        className={styles.iconPillBtn}
                        onClick={() => setShowRecentTray(!showRecentTray)}
                        title="Recent quotes"
                      >
                        <Symbol name="history" size={14} />
                        <span>{recentQuotes.length}</span>
                      </button>

                      {showRecentTray && (
                        <div className={styles.recentQuotesDropdown}>
                          <div className={styles.recentQuotesHeader}>
                            <span>Recent Quotes</span>
                            <button
                              type="button"
                              className={styles.closeRecentBtn}
                              onClick={() => setShowRecentTray(false)}
                              aria-label="Close recent quotes"
                            >
                              <Symbol name="close" size={14} />
                            </button>
                          </div>
                          <div className={styles.recentQuotesList}>
                            {recentQuotes.map((q) => (
                              <button
                                key={q.id}
                                type="button"
                                className={styles.recentQuoteItem}
                                onClick={() => handleRestoreSavedQuote(q)}
                              >
                                <div className={styles.recentQuoteLeft}>
                                  <span className={styles.recentQuoteClient}>{q.clientName}</span>
                                  <span className={styles.recentQuoteGarment}>{q.garmentTitle}</span>
                                </div>
                                <span className={styles.recentQuotePrice}>
                                  {formatCurrency(q.recommendedPrice, currency)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    className={styles.iconPillBtn}
                    onClick={handleReset}
                    title="Reset calculator"
                    aria-label="Reset quotation inputs"
                  >
                    <Symbol name="undo" size={14} />
                  </button>
                </div>
              </div>

              <div className={styles.summaryHero}>
                <div className={styles.summaryPrice}>{formatCurrency(recommendedPrice, currency)}</div>
                <p className={styles.summaryMetaLine}>
                  {garmentTitle || 'Custom Outfit'} · Est. {estimatedCompletionDate}
                </p>
              </div>

              <div className={styles.summaryBreakdown}>
                <div className={styles.breakdownRow}>
                  <span className={styles.breakdownLabel}>Base Cost</span>
                  <span className={styles.breakdownVal}>{formatCurrency(baseCost, currency)}</span>
                </div>
                <div className={styles.breakdownRow}>
                  <span className={styles.breakdownLabel}>Markup</span>
                  <span className={styles.breakdownVal}>
                    +{markup}%{activeTurnaround.rushFeePercent > 0 ? ` (+${activeTurnaround.rushFeePercent}% rush)` : ''}
                  </span>
                </div>
                <div className={styles.breakdownDivider} />
                <div className={styles.breakdownRow}>
                  <span className={styles.breakdownLabel}>Deposit ({effectiveDepositPercent}%)</span>
                  <span className={styles.breakdownAccent}>{formatCurrency(depositAmount, currency)}</span>
                </div>
                <div className={styles.breakdownRow}>
                  <span className={styles.breakdownLabel}>Balance on Delivery</span>
                  <span className={styles.breakdownVal}>{formatCurrency(balanceDue, currency)}</span>
                </div>
              </div>

              <div className={styles.summaryActions}>
                <button
                  type="button"
                  className={styles.whatsAppBtn}
                  onClick={handleSendWhatsApp}
                >
                  <WhatsappIcon size={17} />
                  <span>Send on WhatsApp</span>
                </button>

                <button
                  type="button"
                  className={styles.convertOrderBtn}
                  onClick={handleConvertToOrder}
                >
                  <Symbol name="content_cut" size={17} />
                  <span>Convert to Order</span>
                </button>
              </div>

              <div className={styles.summaryFooterUtilities}>
                <button
                  type="button"
                  className={styles.footerUtilityBtn}
                  onClick={handleCopyQuote}
                >
                  <Symbol name={copied ? 'check' : 'content_copy'} size={14} />
                  <span>{copied ? 'Copied' : 'Copy Text'}</span>
                </button>
                <span className={styles.utilityDot} aria-hidden="true">·</span>
                <button
                  type="button"
                  className={styles.footerUtilityBtn}
                  onClick={() => window.print()}
                >
                  <Symbol name="print" size={14} />
                  <span>Print Estimate</span>
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* ── STICKY MOBILE ACTION BAR ── */}
        <div className={`${styles.mobileStickyBar} noPrint`}>
          <div className={styles.mobileStickyLeft}>
            <span className={styles.mobileStickyLabel}>Total Quote</span>
            <span className={styles.mobileStickyPrice}>{formatCurrency(recommendedPrice, currency)}</span>
          </div>
          <div className={styles.mobileStickyRight}>
            <button
              type="button"
              className={styles.mobileWhatsAppBtn}
              onClick={handleSendWhatsApp}
              aria-label="Send quote via WhatsApp"
            >
              <WhatsappIcon size={18} />
            </button>
            <button
              type="button"
              className={styles.mobileConvertBtn}
              onClick={handleConvertToOrder}
            >
              <Symbol name="content_cut" size={16} />
              <span>Convert to Order</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
