import Image from 'next/image';
import { APP_CONFIG } from '@/lib/config';
import { ContactForm } from '@/components/marketing/ContactForm';
import styles from '@/components/marketing/marketing.module.css';

export default function ContactPageContent() {
  return (
    <div className={styles.shell}>
      <section className={styles.contactPage}>
        <div className={`${styles.wrap} ${styles.contactGrid}`}>
          <div>
            <span className={styles.eyebrow}>Get in touch</span>
            <h1>
              We read <em>every message.</em>
            </h1>
            <p>
              Questions, feedback, or something not working right? Tell us. We&apos;re here to help
              you get back to your craft.
            </p>
            <div className={styles.contactArt}>
              <Image
                src="/illustrations/feature-customer-tracking.svg"
                alt="Illustration of a message and connected order"
                width={340}
                height={260}
              />
            </div>
            <a className={styles.readLink} href={`mailto:${APP_CONFIG.supportEmail}`}>
              {APP_CONFIG.supportEmail} ↗
            </a>
          </div>

          <ContactForm />
        </div>
      </section>
    </div>
  );
}
