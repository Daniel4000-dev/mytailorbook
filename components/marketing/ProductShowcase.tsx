import Image from 'next/image';
import styles from './marketing.module.css';

export interface ProductScreenItem {
  key: string;
  src: string;
  alt: string;
  heading: string;
  body: string;
}

const DEFAULT_SCREENS: ProductScreenItem[] = [
  {
    key: 'measurements',
    src: '/images/marketing/framed-measurement-vault.png',
    alt: 'MyStitchBook Client Measurement Vault inside a mobile device frame',
    heading: 'Measurements that stay with you',
    body: 'Permanent client records, even when your phone changes.',
  },
  {
    key: 'production',
    src: '/images/marketing/framed-production-board.png',
    alt: 'MyStitchBook Production Board inside a mobile device frame',
    heading: 'Orders from cutting to delivery',
    body: 'See what is documented, cutting, sewing, fitting, or ready.',
  },
  {
    key: 'tracking',
    src: '/images/marketing/framed-order-tracking.png',
    alt: 'MyStitchBook Customer Order Tracking page inside a mobile device frame',
    heading: 'Updates customers can check',
    body: 'Share a public tracking link. No customer login or app download.',
  },
];

interface ProductShowcaseProps {
  items?: ProductScreenItem[];
}

export function ProductShowcase({ items = DEFAULT_SCREENS }: ProductShowcaseProps) {
  return (
    <div className={styles.screenGrid}>
      {items.map((item) => (
        <article className={styles.screenCard} key={item.key}>
          <Image
            src={item.src}
            alt={item.alt}
            width={420}
            height={820}
            className={styles.actualAppScreen}
            sizes="(max-width: 760px) 240px, 280px"
          />
          <h3>{item.heading}</h3>
          <p>{item.body}</p>
        </article>
      ))}
    </div>
  );
}

