import Link from 'next/link';
import Image from 'next/image';
import { ROUTES } from '@/lib/routes';
import {
  FeatureAlternatingList,
  type FeatureHighlightItem,
} from '@/components/marketing/FeatureAlternatingList';
import { ClosingBanner } from '@/components/marketing/ClosingBanner';
import styles from '@/components/marketing/marketing.module.css';

const FEATURES_LIST: FeatureHighlightItem[] = [
  {
    eyebrow: 'The cutting table transformation',
    title: 'Stop fabric mix-ups, ruined lace, and apprentice cutting mistakes.',
    body: 'When a customer delivers fabric, snap a photo and record yardage, fabric type, and design notes. Generate a clear digital cutting slip so your cutters know the styling details, necklines, and pocket depths without guessing.',
    artSrc: '/illustrations/feature-cutting-table.svg',
    artAlt: 'Fabric rolls, tags, and a digital cutting slip.',
    bullets: [
      'Fabric intake photo archive with yardage, bolt notes, and client tags',
      'Digital cutting slips with exact allowances and styling sketches',
      'Clear stages: Documented → Cutting → Sewing → Fitting → Ready',
    ],
  },
  {
    eyebrow: 'Measurement vault & anatomy science',
    title: 'Permanent measurement records that never get lost, torn, or misplaced.',
    body: "Store complete measurement sets for Senator wear, 3-Piece Agbada, Kaftan, Corsets, and Bridal wear. Record posture nuances and compare past measurements side by side, so returning clients' fit history stays close.",
    artSrc: '/illustrations/feature-measurement-vault.svg',
    artAlt: 'A permanent customer measurement record with a measuring tape.',
    bullets: [
      '30+ precision anatomical landmarks and custom bespoke templates',
      'Posture, body-slope, and fitting notes attached to client records',
      'Compare past and new measurements across visits',
    ],
  },
  {
    eyebrow: 'Fitting session & alteration mastery',
    title: 'Turn tense fitting sessions into confident, well-documented adjustments.',
    body: 'Schedule try-on sessions in your shop calendar. Record the fitting verdict, reference photos, and seam instructions so the next adjustment is guided by what happened at the previous fitting.',
    artSrc: '/illustrations/feature-fitting.svg',
    artAlt: 'A garment fitting illustration with marked alteration points.',
    bullets: [
      'Fitting appointment calendar with customer WhatsApp reminders',
      'Visual alteration logs with photo annotations and seam adjustments',
      'Fitting history records for future orders',
    ],
  },
  {
    eyebrow: 'Client experience & digital prestige',
    title: 'End repetitive "is it ready?" calls while giving customers a clearer view.',
    body: 'Share a private, no-login tracking link over WhatsApp. Customers can follow the progress of an outfit through photo updates, while you stay focused on the work. Share seasonal catalogues and your public lookbook too.',
    artSrc: '/illustrations/feature-customer-tracking.svg',
    artAlt: 'A phone showing an order progress timeline and a completed update.',
    bullets: [
      'Customer tracking link with no app download or login required',
      'Progress photos across cutting, assembling, hand-beading, and final pressing',
      'Digital lookbooks and seasonal catalogues ready to share',
    ],
  },
  {
    eyebrow: 'Your work deserves a stage',
    title: 'A public portfolio that grows from the work you finish.',
    body: 'Every shop gets a public portfolio page generated from finished orders. Choose a presentation style that fits your studio — Modern, Editorial, or Heritage — and share it with customers.',
    artSrc: '/illustrations/feature-portfolio.svg',
    artAlt: 'A digital fashion portfolio and lookbook.',
    bullets: [
      'Three portfolio templates to choose from',
      'Portfolio updates from finished orders',
      'Shareable link for WhatsApp and social media',
    ],
  },
  {
    eyebrow: 'Financial clarity & debt recovery',
    title: 'Collect every naira you earned without awkward chasing.',
    body: "See outstanding balances across your workshop. Issue formal digital quotes, send e-receipts, and send courteous WhatsApp payment reminders with your shop's bank details.",
    artSrc: '/illustrations/feature-finance.svg',
    artAlt: 'A digital ledger, invoice, and payment record.',
    bullets: [
      'Debtors ledger showing deposits and balances due',
      'One-tap WhatsApp payment reminders',
      'Instant digital receipts and professional branded quotes',
    ],
  },
  {
    eyebrow: 'Team delegation & trade secret protection',
    title: 'Empower your cutters and tailors without exposing client contacts or revenue.',
    body: 'Give cutters, tailors, and beading artisans access to the cutting slips and garment photos they need, while keeping private client and financial information restricted to the appropriate roles.',
    artSrc: '/illustrations/feature-team-privacy.svg',
    artAlt: 'A workshop team protected by role-based access controls.',
    bullets: [
      'Role-based permissions for workshop and management roles',
      'Client contact numbers and revenue masked from workshop-floor staff',
      'Multi-branch switcher and activity visibility across locations',
    ],
    premium: true,
  },
  {
    eyebrow: 'Showroom & retail inventory',
    title: 'Sell ready-to-wear alongside your bespoke orders.',
    body: 'Track ready-to-wear inventory across rack sizes, monitor low-stock thresholds, and ring up walk-in sales at the counter, all within the same workshop flow.',
    artSrc: '/illustrations/feature-retail.svg',
    artAlt: 'A ready-to-wear clothing rail, sizes, and counter sale.',
    bullets: [
      'Multi-size inventory matrix from XS to 3XL with rack location tags',
      'Counter POS checkout with instant discounts and customer attribution',
      'Automatic low-stock warnings before popular styles run out',
    ],
  },
];

export default function FeaturesPageContent() {
  return (
    <div className={styles.shell}>
      <section className={styles.editorialTop}>
        <div className={`${styles.wrap} ${styles.splitIntro}`}>
          <div>
            <span className={styles.eyebrow}>The complete workshop transformation</span>
            <h1>
              Your craft creates beauty. <em>Now your shop runs with calm, undeniable control.</em>
            </h1>
            <p>
              See how everyday workshop bottlenecks — mixed-up fabrics, lost measurements, fitting
              confusion, and awkward balance reminders — become a smoother, more dignified workflow.
            </p>
            <div className={styles.actions}>
              <Link href={ROUTES.signup} className={styles.button}>
                Start free — no card needed
              </Link>
              <Link href={ROUTES.pricing} className={`${styles.button} ${styles.buttonGhost}`}>
                Compare plans →
              </Link>
            </div>
          </div>

          <div className={styles.spotArt}>
            <Image
              src="/illustrations/feature-cutting-table.svg"
              alt="Illustration of fabric, patterns, and a tailoring cutting table"
              width={620}
              height={460}
              priority
              unoptimized
            />
          </div>
        </div>
      </section>

      <FeatureAlternatingList items={FEATURES_LIST} variant="sections" />

      <ClosingBanner
        contained
        eyebrow="Your craft is ready for this level"
        title="Your craft is ready for"
        titleEm="calm and control."
        body="Start with core workshop tools free for solo tailors. Staff accounts and advanced team controls are available on Premium. No debit card required to begin, and the app works 100% offline."
        primaryCta={{ label: 'Start free — no card needed', href: ROUTES.signup }}
        secondaryCta={{ label: 'Compare plans & pricing', href: ROUTES.pricing }}
      />
    </div>
  );
}
