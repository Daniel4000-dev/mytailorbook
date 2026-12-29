import Link from 'next/link';
import type { Metadata } from 'next';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';
import { APP_CONFIG } from '@/lib/config';
import { ROUTES } from '@/lib/routes';
import styles from './page.module.css';

// A real, legitimately public legal page — opts back in to indexing
// against the root layout's site-wide noindex default.
export const metadata: Metadata = {
  title: `Privacy Policy — ${APP_CONFIG.name}`,
  description: `How ${APP_CONFIG.name} collects, uses, and protects your data.`,
  robots: { index: true, follow: true },
  alternates: { canonical: '/privacy' },
};

const LAST_UPDATED = 'December 29, 2026';
const CONTROLLER_NAME = 'DVCH';
const CONTACT_EMAIL = APP_CONFIG.supportEmail;

export default function PrivacyPolicyPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href={ROUTES.login} className={styles.brand}>
          <BrandIcon className={styles.logo} />
          <span>{APP_CONFIG.name.toUpperCase()}</span>
        </Link>
      </header>

      <div className={styles.content}>
        <h1 className={styles.title}>Privacy Policy</h1>
        <p className={styles.updated}>Last updated: {LAST_UPDATED}</p>

        <p>
          This policy explains how {APP_CONFIG.name} (&quot;we,&quot; &quot;our,&quot; &quot;the platform&quot;) collects, uses,
          and protects information when you use our fashion-studio management software — whether
          you&apos;re a tailor/studio owner, a staff member they&apos;ve added, or a customer of theirs
          tracking an order.
        </p>

        <div className={styles.noticeBox}>
          <strong>An important distinction before you read further:</strong>{' '}
          {APP_CONFIG.name}{' '}is a tool that tailors and studios use to run their business. If you&apos;re a studio owner, you
          enter information about your own customers — their name, phone number, body measurements,
          and order details — into the app. For that customer data, <em>you</em> (the studio) are the
          data controller under Nigerian law, and {APP_CONFIG.name} acts as your data processor,
          storing and securing it on your behalf. This policy covers both roles: what we collect and
          do as the platform, and what studio owners are responsible for regarding their own
          customers.
        </div>

        <h2>1. Who We Are &amp; Data Protection Contact</h2>
        <p>
          {APP_CONFIG.name} is operated by {CONTROLLER_NAME}. For any privacy question, request, or
          to contact our designated Data Protection Liaison regarding your rights under the Nigeria Data
          Protection Act 2023 (NDPA), contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <h2>2. Information We Collect</h2>

        <h3>2.1 Account information (studio owners &amp; staff)</h3>
        <p>
          When you sign up or are added as staff, we collect your name, email address, and role
          (Owner or Staff). If you sign up with a password, it&apos;s stored and verified by our
          authentication provider (Supabase Auth) — we never see or store your plain-text password
          ourselves. If you sign in with Google, we receive your name and email address from Google;
          we don&apos;t receive your Google password.
        </p>

        <h3>2.2 Studio information</h3>
        <p>
          Your studio/shop name, phone number, and address — the details that appear on receipts and
          the order-tracking page you share with your customers.
        </p>

        <h3>2.3 Customer information (entered by studio owners)</h3>
        <p>
          Studios use {APP_CONFIG.name} to record their own customers&apos; full name, WhatsApp/phone
          number, gender, body measurements, notes, order details, garment photos, and billing/payment
          amounts. This information is entered by the studio, not collected by us directly from the
          customer — see Section 8 on studio responsibilities.
        </p>

        <h3>2.4 Optional camera &amp; microphone capture (AI Smart Capture)</h3>
        <p>
          If you choose to use camera photo uploads (for garment photos, fabric swatches, or
          notebook page scans) or microphone voice capture (for spoken measurement transcription),
          we process those images or short audio clips solely to save your order media or extract
          structured measurements and order fields into your workshop records. Raw voice audio is
          not stored permanently or used for advertising.
        </p>

        <h3>2.5 Automatically collected information</h3>
        <p>
          Like most web applications, our hosting provider (Vercel) automatically logs standard
          technical data for security and reliability — IP address, browser type, and request
          timestamps. We do not run third-party advertising trackers, and we do not sell or monetize
          your activity or your customers&apos; data.
        </p>

        <h2>3. How We Use Information</h2>
        <ul>
          <li>To provide the core service — production tracking, customer records, measurements, billing, and the public order-tracking page.</li>
          <li>To authenticate you and keep your studio&apos;s data separate and secure from other studios.</li>
          <li>To send account-related emails — confirming your email address, or a password reset, when you request one.</li>
          <li>To maintain and improve the reliability and security of the platform.</li>
        </ul>
        <p>We do not sell personal information, and we do not use customer data for advertising.</p>

        <h2>4. Legal Basis for Processing</h2>
        <p>
          Where the Nigeria Data Protection Act 2023 (NDPA) applies, we process personal data on the
          following bases: performance of a contract (providing the service you signed up for),
          consent (e.g., when you choose to sign in with Google), and legitimate interest (keeping the
          platform secure and functioning correctly).
        </p>

        <h2>5. Who We Share Information With</h2>
        <p>
          We don&apos;t sell or rent personal information. We do rely on a small number of infrastructure
          providers to run the service, each of whom only processes data on our instructions:
        </p>
        <ul>
          <li><strong>Supabase</strong> — our database and authentication provider. All account data, studio data, customer records, and order information is stored here.</li>
          <li><strong>Vercel</strong> — hosts the application itself.</li>
          <li><strong>Paystack</strong> — processes Premium subscription payments. We never see or store your card details ourselves.</li>
          <li><strong>Resend</strong> — sends account-related emails (e.g., password resets), where configured.</li>
          <li><strong>Google</strong> — if you choose &quot;Sign in with Google,&quot; Google authenticates your identity for us.</li>
          <li><strong>AI Processing Provider (Google Gemini)</strong> — when you optionally use AI Notebook Scan or AI Voice Measurements, the submitted notebook image or short audio clip is sent solely to extract structured measurement and order details.</li>
          <li><strong>Google Gemini API (AI Smart Captures)</strong> — when you explicitly use the optional AI Notebook Scanner or AI Voice Measurement Capture, the notebook photo or short voice recording is sent securely over HTTPS to the paid Google Gemini API solely to extract structured client names and body measurements for your review. Under Google&apos;s paid API terms, this data is not used to train third-party AI models.</li>
        </ul>

        <h3>Device Permissions (Camera, Microphone &amp; Notifications)</h3>
        <ul>
          <li><strong>Camera &amp; Photos:</strong> Used only when you actively capture or upload fabric swatches, garment progress/inspiration photos, or measurement notebook pages for AI Notebook Migration.</li>
          <li><strong>Microphone:</strong> Used only when you actively tap the Voice Tape or AI Voice Measurement Capture button to dictate garment measurements. Recordings are capped and never run silently in the background.</li>
          <li><strong>Notifications:</strong> Used to alert you about urgent cutting table queues, fitting appointments, order milestones, and workshop updates. You can disable notifications at any time in device settings.</li>
        </ul>
        <p>
          We may also disclose information if required to do so by law, or to protect the rights,
          property, or safety of {APP_CONFIG.name}, our users, or others.
        </p>

        <h2>6. International Data Transfers</h2>
        <p>
          Our infrastructure providers (Supabase, Vercel) may store and process data on servers
          located outside Nigeria. Where this happens, we rely on those providers&apos; own security and
          compliance commitments to protect your data in transit and at rest.
        </p>

        <h2>7. Data Security</h2>
        <p>
          Access to studio data is restricted at the database level — each studio can only ever read
          or write its own records, enforced by database security rules (not just app-level checks).
          Connections between your device and our servers are encrypted (HTTPS). No system is
          perfectly secure, but we take reasonable, industry-standard steps to protect the information
          in our care.
        </p>

        <h2>8. If You&apos;re a Studio Owner: Your Responsibilities</h2>
        <p>
          Because you enter your own customers&apos; personal information — including sensitive details
          like body measurements — into {APP_CONFIG.name}, you act as the Data Controller under the NDPA, and
          we act as your Data Processor. You are responsible for:
        </p>
        <ul>
          <li>Having a lawful basis (typically your customer&apos;s explicit consent) to collect and store their personal data and body measurements.</li>
          <li>Ensuring that whenever you record personal data of a child (under 18 years of age), you have obtained verifiable parental or guardian consent under Section 31 of the NDPA.</li>
          <li>Being transparent with your customers about how you use their data.</li>
          <li>Responding to your customers if they ask you to access, correct, or delete their information — you can do this directly within the app.</li>
        </ul>

        <h2>9. Data Retention</h2>
        <p>
          We retain account and studio data for as long as your account remains active. If you close
          your account, we will delete or anonymize your data within a reasonable period, except where
          we&apos;re required to retain it for legal or accounting reasons.
        </p>

        <h2 id="account-deletion">10. Account &amp; Data Deletion (Google Play Compliance)</h2>
        <p>
          We provide full control over your account and personal data. You have the right to request the permanent deletion of your account and all associated workshop data at any time:
        </p>
        <ul>
          <li><strong>In-App Deletion:</strong> You can delete your account directly inside the app at any time by navigating to <strong>Settings &gt; Account &gt; Danger Zone</strong> and confirming deletion. This permanently deletes your shop, client records, measurements, orders, and uploaded garment photos immediately.</li>
          <li><strong>Web Deletion Request:</strong> If you cannot access the app or wish to request data erasure externally without opening the app, submit an erasure request by emailing our Data Protection Liaison at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with your registered account email. All statutory erasure requests are verified and executed within 30 days.</li>
        </ul>

        <h2>11. Your Rights</h2>
        <p>Under the NDPA, data subjects have the right to:</p>
        <ul>
          <li>Access the personal data we hold about you.</li>
          <li>Request correction of inaccurate or incomplete data.</li>
          <li>Request deletion (erasure) of your data, subject to statutory retention requirements.</li>
          <li>Withdraw consent where processing is based on consent (e.g., disconnecting Google sign-in).</li>
          <li>Lodge a complaint with the Nigeria Data Protection Commission (NDPC) if you believe your rights have been infringed.</li>
        </ul>
        <p>
          To exercise any of these rights, contact our Data Protection Liaison at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We respond to statutory requests within 30 days as mandated by the NDPA.
        </p>

        <h2>12. Cookies &amp; Sessions</h2>
        <p>
          We use essential first-party cookies and secure session tokens to keep you signed in securely
          between visits. We don&apos;t use cookies for advertising or cross-site tracking.
        </p>

        <h2>12. Age Eligibility &amp; Children&apos;s Privacy</h2>
        <p>
          {APP_CONFIG.name} is a business platform intended exclusively for adult tailoring professionals
          and studio staff. Account registration is restricted to individuals who are 18 years of age or older.
          We do not knowingly allow children to create platform accounts.
        </p>
        <p>
          Where tailoring studios record client measurements for minors (individuals under 18 years of age,
          such as children&apos;s school uniforms or bespoke outfits), the studio owner warrants under our Terms
          of Service that lawful parental or legal guardian consent was obtained in compliance with Section 31
          of the NDPA.
        </p>

        <h2>13. Changes to This Policy</h2>
        <p>
          If we make material changes to this policy, we&apos;ll update the &quot;Last updated&quot; date above. We
          encourage you to review this page periodically.
        </p>

        <h2>14. Contact Us</h2>
        <p>
          Questions about this policy or how your data is handled? Reach out to{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <p className={styles.disclaimer}>
          This policy is written to accurately describe how {APP_CONFIG.name} actually works. It is
          provided for general informational purposes and isn&apos;t a substitute for advice from a
          qualified lawyer, particularly before wider commercial launch.
        </p>

        <Link href={ROUTES.login} className={styles.backLink}>← Back to {APP_CONFIG.name}</Link>
      </div>
    </div>
  );
}
