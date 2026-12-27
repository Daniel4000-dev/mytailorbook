import Image from 'next/image';
import { FREE_MONTHLY_ORDER_LIMIT } from '@/lib/subscription';
import { ROUTES } from '@/lib/routes';
import { PricingCards } from '@/components/marketing/PricingCards';
import { FaqGrid, type FaqEntry } from '@/components/marketing/FaqGrid';
import { ClosingBanner } from '@/components/marketing/ClosingBanner';
import styles from '@/components/marketing/marketing.module.css';

const PRICING_FAQS: FaqEntry[] = [
  {
    q: 'What happens if my payment fails?',
    a: "You keep every Premium feature for a 3-day grace period, with reminders along the way, so a temporary card issue never catches you off guard. If payment still hasn't gone through after that, your shop reverts to the Free plan. Your data is never locked or deleted, paid or not.",
  },
  {
    q: 'Is there really no limit on customers?',
    a: `Correct. You get unlimited customers and unlimited custom style templates on the Free plan, forever. The only thing the Free plan limits is order volume, at ${FREE_MONTHLY_ORDER_LIMIT} orders a month, because that's the point where a shop has genuinely grown busy enough to justify the cost.`,
  },
  {
    q: 'Can I cancel anytime?',
    a: 'Yes. There is no lock-in contract. If you cancel, your shop simply reverts to the Free plan at the end of your current billing period. Your customer records, order history, and everything else stays exactly where it is.',
  },
  {
    q: 'What do I actually lose if I stay on Free forever?',
    a: `Nothing about running your day-to-day operations. Free includes unlimited customers, unlimited custom styles, receipts and invoices, your WhatsApp button, public order tracking, and your public portfolio page. Once you're past ${FREE_MONTHLY_ORDER_LIMIT} orders a month or need staff accounts, that's when Premium pays for itself.`,
  },
];

export default function PricingPageContent() {
  return (
    <div className={styles.shell}>
      <section className={styles.editorialTop}>
        <div className={`${styles.wrap} ${styles.splitIntro}`}>
          <div>
            <span className={styles.eyebrow}>Simple, honest pricing</span>
            <h1>
              A plan for <em>every workshop.</em>
            </h1>
            <p>
              Unlimited customers and unlimited custom styles, on every plan, forever. Upgrade only
              once your shop has genuinely outgrown the free tier.
            </p>
          </div>
          <div className={styles.spotArt}>
            <Image
              src="/illustrations/feature-finance.svg"
              alt="Illustrated receipt and ledger"
              width={420}
              height={320}
              priority
            />
          </div>
        </div>
      </section>

      <section className={styles.pricingSection}>
        <div className={styles.wrap}>
          <PricingCards showToggle showTrustBar />
        </div>
      </section>

      <FaqGrid
        eyebrow="No fine-print surprises"
        title="Questions, answered honestly."
        items={PRICING_FAQS}
      />

      <ClosingBanner
        eyebrow="Made for the way you work"
        title="Ready to"
        titleEm="elevate your craft?"
        body="Start with your next customer. Give every order a clear place to live."
        primaryCta={{ label: 'Start free — no card needed →', href: ROUTES.signup }}
      />
    </div>
  );
}
