import Image from 'next/image';
import styles from './marketing.module.css';

export interface FeatureHighlightItem {
  eyebrow: string;
  title: string;
  body: string;
  artSrc: string;
  artAlt: string;
  bullets: string[];
  premium?: boolean;
}

interface FeatureAlternatingListProps {
  items: FeatureHighlightItem[];
  variant?: 'cards' | 'sections';
}

export function FeatureAlternatingList({ items, variant = 'cards' }: FeatureAlternatingListProps) {
  if (variant === 'sections') {
    return (
      <>
        {items.map((feature, index) => (
          <section
            key={feature.eyebrow}
            className={`${styles.featureDetail} ${index % 2 === 1 ? styles.featureDetailAlt : ''}`}
          >
            <div className={`${styles.wrap} ${styles.featureDetailGrid} ${index % 2 === 1 ? styles.featureRowReverse : ''}`}>
              <div className={styles.featureArt}>
                <Image
                  src={feature.artSrc}
                  alt={feature.artAlt}
                  width={620}
                  height={460}
                  unoptimized={feature.artSrc.endsWith('.svg')}
                />
              </div>
              <div className={styles.featureCopy}>
                {feature.premium ? <span className={styles.premiumLabel}>Premium feature</span> : null}
                <span className={styles.eyebrow}>{feature.eyebrow}</span>
                <h2>{feature.title}</h2>
                <p>{feature.body}</p>
                <ul className={styles.miniPoints}>
                  {feature.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}
      </>
    );
  }

  return (
    <div className={styles.featureRows}>
      {items.map((item, index) => (
        <article
          key={item.eyebrow}
          className={`${styles.featureRow} ${index % 2 === 1 ? styles.featureRowReverse : ''}`}
        >
          <div className={styles.featureArt}>
            <Image
              src={item.artSrc}
              alt={item.artAlt}
              width={620}
              height={460}
              unoptimized={item.artSrc.endsWith('.svg')}
            />
          </div>
          <div className={styles.featureCopy}>
            {item.premium ? <span className={styles.premiumLabel}>Premium feature</span> : null}
            <span className={styles.eyebrow}>{item.eyebrow}</span>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
            <ul className={styles.miniPoints}>
              {item.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </div>
        </article>
      ))}
    </div>
  );
}

