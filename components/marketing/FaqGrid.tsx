import { SectionHeading } from './SectionHeading';
import styles from './marketing.module.css';

export interface FaqEntry {
  q: string;
  a: string;
}

interface FaqGridProps {
  eyebrow: string;
  title: string;
  body?: string;
  items: FaqEntry[];
}

export function FaqGrid({ eyebrow, title, body, items }: FaqGridProps) {
  return (
    <section className={styles.faq}>
      <div className={styles.wrap}>
        <SectionHeading eyebrow={eyebrow} title={title} body={body} />
        <div className={styles.faqList}>
          {items.map((item) => (
            <details className={styles.faqItem} key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

