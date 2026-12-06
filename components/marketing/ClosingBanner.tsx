import Link from 'next/link';
import styles from './marketing.module.css';

interface ClosingBannerProps {
  eyebrow: string;
  title: string;
  titleEm?: string;
  body: string;
  primaryCta: { label: string; href: string };
  secondaryCta?: { label: string; href: string };
  contained?: boolean;
}

export function ClosingBanner({
  eyebrow,
  title,
  titleEm,
  body,
  primaryCta,
  secondaryCta,
  contained = false,
}: ClosingBannerProps) {
  const inner = (
    <div className={`${styles.closing} ${contained ? styles.closingContained : ''}`} id="start">
      <div className={`${styles.wrap} ${styles.closingInner}`}>
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h2>
          {title}
          {titleEm ? (
            <>
              {' '}
              <em>{titleEm}</em>
            </>
          ) : null}
        </h2>
        <p>{body}</p>
        <div className={styles.actions} style={{ justifyContent: 'center' }}>
          <Link href={primaryCta.href} className={`${styles.button} ${styles.closingBtnPrimary}`}>
            {primaryCta.label}
          </Link>
          {secondaryCta ? (
            <Link href={secondaryCta.href} className={`${styles.button} ${styles.closingBtnOutline}`}>
              {secondaryCta.label}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (contained) {
    return (
      <section className={styles.closingWrap}>
        <div className={styles.wrap}>{inner}</div>
      </section>
    );
  }

  return inner;
}

