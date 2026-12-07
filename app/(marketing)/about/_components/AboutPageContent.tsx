import Image from 'next/image';
import { ROUTES } from '@/lib/routes';
import { SectionHeading } from '@/components/marketing/SectionHeading';
import { ClosingBanner } from '@/components/marketing/ClosingBanner';
import styles from '@/components/marketing/marketing.module.css';

const VALUES = [
  {
    no: '01',
    title: 'Respect',
    body: 'We recognise the skill and hard work of fashion creators.',
  },
  {
    no: '02',
    title: 'Simplicity',
    body: 'Technology should be easy to understand and useful.',
  },
  {
    no: '03',
    title: 'Trust',
    body: 'Clear communication and honest expectations help designers and customers.',
  },
  {
    no: '04',
    title: 'Progress',
    body: 'Small businesses deserve opportunities to grow at their own pace.',
  },
];

export default function AboutPageContent() {
  return (
    <div className={styles.shell}>
      <section className={styles.editorialTop}>
        <div className={`${styles.wrap} ${styles.splitIntro}`}>
          <div>
            <span className={styles.eyebrow}>Our story</span>
            <h1>
              Beautiful clothes deserve <em>better-run businesses.</em>
            </h1>
            <p>
              We build simple digital tools for the people who create, fit, and finish the clothes we
              love.
            </p>
          </div>
          <div className={styles.spotArt}>
            <Image
              src="/illustrations/about-origin-shirt.svg"
              alt="An illustrated shirt, a customer's hand, and a digital order update connected by thread"
              width={420}
              height={320}
              priority
              unoptimized
            />
          </div>
        </div>
      </section>

      <section className={styles.origin}>
        <div className={`${styles.wrap} ${styles.storyGrid}`}>
          <div className={styles.storyAside}>
            <span className={styles.eyebrow}>How we started</span>
            <h2>
              It started
              <br />
              with a <em>shirt.</em>
            </h2>
            <Image
              src="/illustrations/feature-customer-tracking.svg"
              alt="Illustrated customer order and tracking link"
              width={380}
              height={300}
              unoptimized
            />
          </div>

          <div className={styles.storyCopy}>
            <p>
              One of us placed a simple order with a simple deadline. Days passed. Then a week. No
              update, no message — just silence. When the piece finally arrived, it wasn&apos;t quite
              right, and by then, neither was our trust.
            </p>
            <p>
              A month later, we ran into the same tailor. The explanation was honest: power outages,
              orders piling up, and no time left to keep anyone updated.
            </p>
            <p>
              This wasn&apos;t a bad tailor. It was a good tailor carrying too much, with nowhere to
              put it down. Every order, every promise, every measurement, living in one overworked
              memory.
            </p>
            <blockquote>
              The silence wasn&apos;t rudeness.
              <br />
              <em>It was a system missing.</em>
            </blockquote>
            <p>
              When we shared the story with our team, everyone had their own version of it — some
              from the customer&apos;s side, wondering; some from the tailor&apos;s side, quietly
              doing their best. It was happening on both sides of the counter.
            </p>
            <p>
              So we built MyStitchBook: a simple place for every order, every customer, and every
              promise. Not because tailors need to be told how to sew, but because everyone deserves
              to stop wondering.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.principles}>
        <div className={styles.wrap}>
          <span className={styles.eyebrow}>What we&apos;re here to do</span>
          <div className={styles.principleGrid}>
            <article>
              <span className={styles.eyebrow}>Our vision</span>
              <h2>
                A future where every fashion business, no matter its size, has the tools and
                structure to thrive.
              </h2>
            </article>
            <article>
              <span className={styles.eyebrow}>Our mission</span>
              <p>
                To empower tailors and fashion creators with simple digital tools that make it
                easier to manage their work, serve their customers, and grow their businesses while
                staying focused on their craft.
              </p>
            </article>
          </div>
          <div className={styles.philosophy}>
            <span className={styles.eyebrow}>Our philosophy</span>
            <h2>
              Technology should work for the creator, <em>not the other way around.</em>
            </h2>
          </div>
        </div>
      </section>

      <section className={styles.values}>
        <div className={styles.wrap}>
          <SectionHeading eyebrow="Our values" title="What guides what we build." />
          <div className={styles.valueGrid}>
            {VALUES.map((val) => (
              <article key={val.no}>
                <span className={styles.valueNo}>{val.no}</span>
                <h3>{val.title}</h3>
                <p>{val.body}</p>
              </article>
            ))}
          </div>
          <p className={styles.valuesNote}>
            Your records belong to you. Our pricing should be clear. Your craft should always remain
            at the centre.
          </p>
        </div>
      </section>

      <section className={styles.heritage}>
        <div className={`${styles.wrap} ${styles.storyGrid}`}>
          <div className={styles.heritagePhoto}>
            <Image
              src="/images/marketing/adire-indigo-dyeing.jpg"
              alt="Adire indigo resist-dyed Yoruba textile craft"
              width={512}
              height={420}
            />
          </div>
          <div>
            <span className={styles.eyebrow}>Why Adire Indigo</span>
            <h2>The colour of a living craft.</h2>
            <p>
              Our signature colour honours Adire, the Yoruba resist-dyed textile tradition,
              especially associated with Abeokuta. It is a connection to the craft heritage that
              inspires MyStitchBook.
            </p>
            <p>
              A calm canvas for modern fashion businesses, rooted in the work of the people who came
              before us.
            </p>
          </div>
        </div>
      </section>

      <ClosingBanner
        eyebrow="Made for the way you work"
        title="Make room for"
        titleEm="what you do best."
        body="Start with your next customer. Give every order a clear place to live."
        primaryCta={{ label: 'Start free — no card needed →', href: ROUTES.signup }}
      />
    </div>
  );
}
