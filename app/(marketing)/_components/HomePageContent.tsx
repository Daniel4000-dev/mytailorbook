import Link from 'next/link';
import Image from 'next/image';
import { ROUTES } from '@/lib/routes';
import { SectionHeading } from '@/components/marketing/SectionHeading';
import { MarketingIcon, type MarketingIconName } from '@/components/marketing/MarketingIcon';
import { ProductShowcase } from '@/components/marketing/ProductShowcase';
import {
  FeatureAlternatingList,
  type FeatureHighlightItem,
} from '@/components/marketing/FeatureAlternatingList';
import { PricingCards } from '@/components/marketing/PricingCards';
import { FaqGrid } from '@/components/marketing/FaqGrid';
import { ClosingBanner } from '@/components/marketing/ClosingBanner';
import { HOMEPAGE_FAQS } from './homepageFaqs';
import styles from '@/components/marketing/marketing.module.css';

const FRICTIONS: { art: string; title: string; body: string }[] = [
  {
    art: 'lost-measurements.svg',
    title: 'Torn or lost measurement jotters',
    body: 'A returning VIP client says "use my last fit" and your notebook page is water-damaged, torn, or misplaced.',
  },
  {
    art: 'untagged-fabrics.svg',
    title: 'Untagged fabrics on the shelf',
    body: 'Three black cashmeres or emerald laces sit on your cutting table, and nobody is certain whose is whose.',
  },
  {
    art: 'cutting-error.svg',
    title: 'Costly cutting table mistakes',
    body: 'A hurried handwritten 32 gets read as 37 by your cutter, wasting expensive client yardage from your own pocket.',
  },
  {
    art: 'outstanding-balance.svg',
    title: 'Awkward balance collection',
    body: '"I will transfer the balance when I get home" turns into weeks of silent calls and uncollected earnings.',
  },
  {
    art: 'overlapping-deadlines.svg',
    title: 'Thursday night delivery shocks',
    body: 'Realizing late on Thursday evening that four bespoke outfits were promised for Friday morning church or an event.',
  },
];

const WORKFLOW_STEPS: { glyph: MarketingIconName; title: string; body: string }[] = [
  {
    glyph: 'measure',
    title: 'Save measurements once',
    body: 'Permanent cloud backup, ready in 2 seconds, even offline.',
  },
  {
    glyph: 'fabric',
    title: 'Tag cloth & cutting slip',
    body: 'Snap fabric on arrival. Give cutters clear, legible specs.',
  },
  {
    glyph: 'board',
    title: 'Track shop progress',
    body: 'See cutting, sewing, and fitting without shouting across the floor.',
  },
  {
    glyph: 'whatsapp',
    title: 'Live WhatsApp updates',
    body: 'Clients track progress live, ending repetitive "is it ready?" calls.',
  },
  {
    glyph: 'receipt',
    title: 'Collect balances calmly',
    body: 'One-tap digital receipts and WhatsApp balance reminders.',
  },
];

const INSIDE_HIGHLIGHTS: FeatureHighlightItem[] = [
  {
    eyebrow: 'Workshop command centre',
    title: 'Know your numbers, orders, and daily priorities in one calm morning glance.',
    body: "See total collections, what's sewing, what's cutting, and what's ready for try-on. Fast shortcuts to your Cutting Table, Inventory, and Lookbook Catalogues keep your team moving without interrupting your work.",
    artSrc: '/illustrations/feature-production-board.svg',
    artAlt: 'Illustration of a production board with orders grouped by progress stage.',
    bullets: [
      'Workshop status at a glance',
      'Quick access to the tools you use every day',
      'Clear priorities for the work ahead',
    ],
  },
  {
    eyebrow: 'Production & fabrics table',
    title: 'Every Friday deadline under control before Thursday night arrives.',
    body: "Snap and tag every customer's fabric on arrival, generate clean digital cutting slips for your cutters, and see every garment moving through Documented, Cutting, Sewing, Fitting, and Ready.",
    artSrc: '/illustrations/feature-cutting-table.svg',
    artAlt: 'Illustration of fabric, a cutting table, and clearly recorded garment details.',
    bullets: [
      'Fabric intake photo archive with yardage, bolt notes, and client tags',
      'Digital cutting slips with exact allowances and styling sketches',
      'Clear production stages for each garment',
    ],
  },
  {
    eyebrow: 'Client & measurement vault',
    title: 'Command instant respect every time a customer returns.',
    body: "Pull up a returning client's fit history. Store custom templates for Senator, Agbada, Kaftan, Corset, or Bridal wear. Your records stay backed up, even if your phone is lost.",
    artSrc: '/illustrations/feature-measurement-vault.svg',
    artAlt: 'Illustration of an organised client measurement record and measuring tape.',
    bullets: [
      '30+ precision anatomical landmarks and custom templates',
      'Posture, body-slope, and fitting notes attached to client records',
      'Compare past and new measurements across visits',
    ],
  },
  {
    eyebrow: 'Debtors ledger & WhatsApp tracking',
    title: 'Collect what you earned without chasing, begging, or awkwardness.',
    body: "Give clients a private, no-login WhatsApp link to follow their outfit's progress. Send one-tap balance reminders and digital receipts when payment is due.",
    artSrc: '/illustrations/feature-finance.svg',
    artAlt: 'Illustration of a payment ledger, receipt, and balance summary.',
    bullets: [
      'Outstanding balances across orders',
      'Courteous WhatsApp payment reminders',
      'Instant digital receipts and professional quotes',
    ],
  },
];

const WHY_PILLARS = [
  {
    symbol: '◌',
    title: 'Works 100% offline',
    body: 'No data? Weak signal? Record measurements and advance orders without pause. Everything syncs when your phone reconnects.',
  },
  {
    symbol: '✂',
    title: 'Bespoke + ready-to-wear',
    body: 'Manage custom orders alongside rack sizes (XS–3XL) and counter POS in one workshop flow.',
  },
  {
    symbol: '⌑',
    title: 'Protect your shop secrets',
    body: 'Give cutters and tailors the slips and style photos they need, while keeping client contacts and revenue private.',
  },
  {
    symbol: '▤',
    title: 'Showcase your work',
    body: 'An automatic public portfolio and WhatsApp lookbook catalogues help present your work like a fashion house.',
  },
];

export default function HomePageContent() {
  return (
    <div className={styles.shell}>
      {/* 1. Editorial Hero */}
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>For bespoke tailors &amp; ready-to-wear fashion houses</span>
            <h1>
              Your sewing is already great. <em>Now your shop runs like it.</em>
            </h1>
            <p>
              Never lose a client&apos;s measurement. Never mix up fabrics on the cutting table. Never chase
              awkward balances in the dark. Run your fashion business with calm, unmistakable control — even
              without internet.
            </p>
            <div className={styles.actions}>
              <Link href={ROUTES.signup} className={styles.button}>
                Start free — no card needed
              </Link>
              <a href="#workflow" className={`${styles.button} ${styles.buttonGhost}`}>
                See how your shop transforms →
              </a>
            </div>
            <div className={styles.trustline}>
              <span>
                <i className={styles.check}>✓</i> Free forever for solo tailors
              </span>
              <span>
                <i className={styles.check}>✓</i> No debit card required
              </span>
              <span>
                <i className={styles.check}>✓</i> Works 100% offline
              </span>
            </div>
          </div>

          <div className={styles.heroArtWrap}>
            <Image
              src="/illustrations/hero-studio.webp"
              alt="Fashion designer at an organised cutting table with tagged garments and fabric"
              width={1536}
              height={1024}
              priority
              sizes="(max-width: 760px) 100vw, 55vw"
              className={styles.heroArt}
            />
          </div>
        </div>
      </section>

      {/* 2. Product Showcase (Using Existing Beveled App UI Frames) */}
      <section className={styles.proofStrip}>
        <div className={styles.wrap}>
          <SectionHeading
            eyebrow="The product behind the promise"
            title="Your workshop, easier to keep in view."
            body="Real tools for the work you already do — from remembering a returning client's fit to showing a customer where an outfit has reached."
          />
          <ProductShowcase />
        </div>
      </section>

      {/* 3. Daily Friction */}
      <section className={styles.friction}>
        <div className={styles.wrap}>
          <SectionHeading
            eyebrow="The daily friction in the workshop"
            title="Every master tailor has lived through these moments."
            body="Your hands create beauty every day. Paper chaos shouldn't steal your peace of mind."
          />
          <div className={styles.frictionGrid}>
            {FRICTIONS.map((item) => (
              <article className={styles.frictionCard} key={item.title}>
                <Image src={`/illustrations/${item.art}`} width={320} height={210} alt="" unoptimized />
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Five-Step Workflow */}
      <section className={styles.workflow} id="workflow">
        <div className={styles.wrap}>
          <SectionHeading
            eyebrow="Your new daily standard"
            title="How your workshop runs from tomorrow."
            body="Five calm steps that replace notebooks, scrap paper, and phone calls."
          />
          <div className={styles.steps}>
            {WORKFLOW_STEPS.map((step, index) => (
              <article className={styles.step} key={step.title}>
                <span className={styles.stepNo}>STEP {String(index + 1).padStart(2, '0')}</span>
                <div className={styles.stepIcon}>
                  <MarketingIcon name={step.glyph} />
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Inside the Craft */}
      <section className={styles.inside}>
        <div className={styles.wrap}>
          <SectionHeading
            eyebrow="Inside the craft"
            title="The calm and confidence your work deserves."
            body="A closer look at the parts of your workshop that MyStitchBook helps bring together."
          />
          <FeatureAlternatingList items={INSIDE_HIGHLIGHTS} variant="cards" />
        </div>
      </section>

      {/* 6. Built Around Workshop Reality */}
      <section className={styles.why}>
        <div className={styles.wrap}>
          <SectionHeading
            eyebrow="Built around workshop reality"
            title="Engineered for a workshop, not an office desk."
            body="Technology should fit the way your fashion business works — not force you to work like an office."
          />
          <div className={styles.whyGrid}>
            {WHY_PILLARS.map((pillar) => (
              <article className={styles.whyCard} key={pillar.title}>
                <div className={styles.whySymbol}>{pillar.symbol}</div>
                <h3>{pillar.title}</h3>
                <p>{pillar.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 7. What We Believe */}
      <section className={styles.belief}>
        <div className={`${styles.wrap} ${styles.beliefInner}`}>
          <span className={styles.eyebrow}>What we believe</span>
          <h2>
            The silence wasn&apos;t rudeness. <em>It was a system missing.</em>
          </h2>
          <p>
            We built MyStitchBook for the talented designer carrying too many orders, promises, and
            measurements in one overworked memory — and for the customer who deserves to know what is
            happening.
          </p>
          <Link href={ROUTES.about} className={`${styles.button} ${styles.buttonGhost}`}>
            Read our story →
          </Link>
        </div>
      </section>

      {/* 8. Pricing Preview */}
      <section className={styles.pricingSection} id="pricing">
        <div className={styles.wrap}>
          <SectionHeading
            eyebrow="Simple, honest pricing"
            title="A plan for every workshop."
            body="Unlimited customers and unlimited custom styles on every plan. Upgrade only when your shop has outgrown the free tier."
          />
          <PricingCards showPricingPageLink />
        </div>
      </section>

      {/* 9. FAQs */}
      <FaqGrid
        eyebrow="Questions tailors ask before joining"
        title="Good questions. Straight answers."
        body="Know what happens to your records, your customers, and your work before you start."
        items={HOMEPAGE_FAQS}
      />

      {/* 10. Closing CTA */}
      <ClosingBanner
        eyebrow="Your craft deserves this"
        title="Stop running on panic."
        titleEm="Start running like a fashion house."
        body="Set up your shop, keep customer records close, and give every order a clear place to live. Start free — no debit card required."
        primaryCta={{ label: 'Start free — no card needed →', href: ROUTES.signup }}
      />
    </div>
  );
}
