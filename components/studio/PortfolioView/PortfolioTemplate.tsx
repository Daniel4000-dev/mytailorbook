'use client';

import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { motion, useReducedMotion, useScroll, useTransform, type Variants } from 'framer-motion';
import WhatsappIcon from '@/components/ui/WhatsappIcon/WhatsappIcon';
import Symbol from '@/components/ui/Symbol/Symbol';
import { getWhatsAppLink, formatCurrency } from '@/lib/formatters';
import { APP_CONFIG } from '@/lib/config';
import { ROUTES } from '@/lib/routes';
import FixedBottomPortal from '@/components/ui/FixedBottomPortal/FixedBottomPortal';
import type { PublicPortfolio, PortfolioOutfit } from '@/app/public-actions';
import { getTierForXp, isXpSystemEnabled } from '@/lib/xp';
import styles from './PortfolioTemplate.module.css';

const EDITORIAL_EXPERIENCE = [
  {
    num: 'I',
    title: 'Consultation & Anatomy Mapping',
    text: 'A personal dialogue covering event occasion, posture, and lifestyle. Over 15 distinct anatomical measures taken to engineer an individual silhouette.',
  },
  {
    num: 'II',
    title: 'Individual Drafting & The Shears Cut',
    text: 'Every garment pattern is drafted from blank chalk onto premium cloth bolts. No factory grading, zero pre-cut compromises. Interlinings and canvassing molded by hand.',
  },
  {
    num: 'III',
    title: 'Fitting Verdict & Hand-Finished Presentation',
    text: 'Garment try-on, chalk pinning adjustments, and rigorous inspection. Buttonholes, collars, and hems hand-pressed to perfection before final presentation.',
  },
];

/** Curated accent palette — a tailor picks one of these in Settings, never
 *  a raw hex. 'indigo' is the DB default, so a shop that's never touched
 *  this setting sees this exact look. */
const ACCENTS: Record<string, { accent: string; accentDark: string; accentLight: string }> = {
  indigo: { accent: '#4338CA', accentDark: '#312E81', accentLight: '#6366F1' },
  coral: { accent: '#E8532A', accentDark: '#B8401F', accentLight: '#FF8A5C' },
  emerald: { accent: '#0F9960', accentDark: '#0B7A4D', accentLight: '#3FBE8A' },
  amber: { accent: '#B8860B', accentDark: '#8F6A08', accentLight: '#D9A62E' },
  brass: { accent: '#9C7A3C', accentDark: '#6E5527', accentLight: '#C9A55C' },
  olive: { accent: '#6B7A3A', accentDark: '#4A5527', accentLight: '#8FA05C' },
  oxblood: { accent: '#7A2E2E', accentDark: '#541F1F', accentLight: '#A64444' },
  slate: { accent: '#3F4A5A', accentDark: '#2A323D', accentLight: '#5C6B80' },
  terracotta: { accent: '#B85C38', accentDark: '#8A4327', accentLight: '#D4835F' },
  sage: { accent: '#7C9070', accentDark: '#5A6B50', accentLight: '#9DB294' },
  umber: { accent: '#6E5240', accentDark: '#4A362A', accentLight: '#94725C' },
  plum: { accent: '#6B3F5C', accentDark: '#4A2B40', accentLight: '#8F5A7C' },
};

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

function StarRating({ rating }: { rating: number }) {
  return (
    <div className={styles.starRow} aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Symbol
          key={star}
          name="star"
          size={16}
          className={star <= rating ? styles.starFilled : styles.starEmpty}
        />
      ))}
    </div>
  );
}

export default function PortfolioTemplate({
  portfolio,
  embedded = false,
}: {
  portfolio: PublicPortfolio;
  embedded?: boolean;
}) {
  const realShop = portfolio.shop;
  const shop = {
    ...realShop,
    currency: realShop.currency || 'NGN',
    phone: realShop.phone || '',
    bio: realShop.bio || undefined,
    tagline: realShop.tagline || undefined,
  };

  const outfits = portfolio.outfits ?? [];
  const stats = portfolio.stats ?? { completed: 0, onTimePercent: null, stylesCount: 0 };
  const testimonials = portfolio.testimonials ?? [];
  const ratingSummary = portfolio.ratingSummary ?? null;

  const palette = ACCENTS[shop.portfolioAccent] || ACCENTS.indigo;
  const reduceMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const heroY = useTransform(scrollY, [0, 800], ['0%', '40%']);

  const [storyOutfit, setStoryOutfit] = useState<PortfolioOutfit | null>(null);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [activeCategory, setActiveCategory] = useState('All');

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(outfits.map((o) => o.category).filter(Boolean) as string[]))],
    [outfits]
  );

  const filteredOutfits = useMemo(() => {
    if (activeCategory === 'All') return outfits;
    return outfits.filter((o) => o.category === activeCategory);
  }, [activeCategory, outfits]);

  const heroPhoto = outfits[0]?.displayPhotos[0];
  const city = shop.address ? shop.address.split(',').pop()?.trim() : null;
  const whatsappHref = shop.phone ? getWhatsAppLink(shop.phone) : null;
  const hasBio = Boolean(shop.bio?.trim());
  const catalogueHref = shop.slug ? `/catalogue/${shop.slug}` : null;

  const currentIndex = storyOutfit ? filteredOutfits.findIndex((o) => o.id === storyOutfit.id) : -1;
  const hasNext = currentIndex !== -1 && currentIndex < filteredOutfits.length - 1;
  const hasPrev = currentIndex > 0;

  const reveal = (delay = 0) =>
    reduceMotion
      ? {}
      : {
        initial: 'hidden',
        whileInView: 'shown',
        viewport: { once: true, margin: '-60px' },
        variants: fadeUp,
        transition: { delay },
      };

  useEffect(() => {
    if (storyOutfit) {
      const priorOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setStoryOutfit(null);
        if (e.key === 'ArrowRight' && hasNext) {
          setStoryOutfit(filteredOutfits[currentIndex + 1]);
          setSelectedPhotoIndex(0);
        }
        if (e.key === 'ArrowLeft' && hasPrev) {
          setStoryOutfit(filteredOutfits[currentIndex - 1]);
          setSelectedPhotoIndex(0);
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        document.body.style.overflow = priorOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [storyOutfit, hasNext, hasPrev, currentIndex, filteredOutfits]);

  return (
    <div
      className={styles.page}
      data-accent={shop.portfolioAccent}
      style={{
        ['--m-accent' as string]: palette.accent,
        ['--m-accent-dark' as string]: palette.accentDark,
        ['--m-accent-light' as string]: palette.accentLight,
      }}
    >
      {/* 1. Hero — Full screen editorial presentation */}
      <section className={styles.hero}>
        {heroPhoto ? (
          <motion.div
            className={styles.heroPhoto}
            style={{ backgroundImage: `url(${heroPhoto.url})`, y: heroY }}
            animate={reduceMotion ? undefined : { scale: [1, 1.05] }}
            transition={
              reduceMotion
                ? undefined
                : { duration: 20, repeat: Infinity, repeatType: 'reverse', ease: 'linear' }
            }
          />
        ) : (
          <div className={styles.heroFallback} />
        )}
        <div className={styles.heroShade} />
        <motion.div
          className={styles.heroContent}
          initial={reduceMotion ? undefined : { opacity: 0, y: 26 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          transition={reduceMotion ? undefined : { duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className={styles.avatar}>
            {shop.logoUrl ? (
              <Image src={shop.logoUrl} alt={shop.name} width={96} height={96} className={styles.avatarImg} />
            ) : (
              <span className={styles.avatarInitial}>{shop.name[0]?.toUpperCase()}</span>
            )}
          </div>
          <span className={styles.eyebrow}>
            Bespoke Tailoring{city ? ` · ${city}` : ''}{shop.foundedYear ? ` · Est. ${shop.foundedYear}` : ''}
          </span>
          <h1 className={styles.heroName}>{shop.name}</h1>
          {isXpSystemEnabled() && shop.xp !== undefined && shop.xp > 0 && (
            <div className={styles.heroMasterBadge}>
              <Symbol name="workspace_premium" size={14} style={{ color: getTierForXp(shop.xp).color }} />
              <span>
                {getTierForXp(shop.xp).name} Master Tailor
              </span>
            </div>
          )}
          {shop.tagline && <p className={styles.heroTagline}>{shop.tagline}</p>}
          {(whatsappHref || catalogueHref) && (
            <div className={styles.heroCtaRow}>
              {whatsappHref && (
                <a
                  href={getWhatsAppLink(
                    shop.phone,
                    `Hello ${shop.name}, I am exploring your bespoke portfolio and would like to commission an outfit.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.ctaPrimary}
                >
                  <WhatsappIcon size={20} /> Commission on WhatsApp
                </a>
              )}
              {catalogueHref && (
                <a
                  href={catalogueHref}
                  className={styles.heroSecondaryCta}
                >
                  <Symbol name="photo_library" size={17} />
                  <span>Explore Lookbook</span>
                </a>
              )}
            </div>
          )}
        </motion.div>
      </section>

      {/* 2. Atelier Provenance & Craft Hallmark Ribbon */}
      <div className={styles.mainCol}>
        <motion.section className={styles.provenanceRibbon} {...reveal()}>
          <div className={styles.provenanceItem}>
            <div className={styles.provenanceIconBadge}>
              <Symbol name="verified" size={18} />
            </div>
            <div className={styles.provenanceText}>
              <span className={styles.provenanceValue}>
                {stats.completed > 0 ? `${stats.completed}+ Bespoke Cuts` : 'Individually Cut'}
              </span>
              <span className={styles.provenanceLabel}>
                {stats.completed > 0 ? 'Delivered to clients' : 'Zero off-the-rack grading'}
              </span>
            </div>
          </div>

          <div className={styles.provenanceDivider} />

          <div className={styles.provenanceItem}>
            <div className={styles.provenanceIconBadge}>
              <Symbol name="texture" size={18} />
            </div>
            <div className={styles.provenanceText}>
              <span className={styles.provenanceValue}>Canvas & Hand Finish</span>
              <span className={styles.provenanceLabel}>Architectural chalk-drafted silhouette</span>
            </div>
          </div>

          <div className={styles.provenanceDivider} />

          <div className={styles.provenanceItem}>
            <div className={styles.provenanceIconBadge}>
              <Symbol name="star" size={18} />
            </div>
            <div className={styles.provenanceText}>
              <span className={styles.provenanceValue}>
                {ratingSummary ? `${ratingSummary.average.toFixed(1)} / 5.0 Rating` : 'Master Tailor'}
              </span>
              <span className={styles.provenanceLabel}>
                {ratingSummary?.count ? `${ratingSummary.count} verified client reflections` : 'Committed try-on guarantee'}
              </span>
            </div>
          </div>

          {city && (
            <>
              <div className={styles.provenanceDivider} />
              <div className={styles.provenanceItem}>
                <div className={styles.provenanceIconBadge}>
                  <Symbol name="location_on" size={18} />
                </div>
                <div className={styles.provenanceText}>
                  <span className={styles.provenanceValue}>{city}</span>
                  <span className={styles.provenanceLabel}>Workshop & try-on consultations</span>
                </div>
              </div>
            </>
          )}
        </motion.section>

        {/* 3. Our Story */}
        {hasBio && (
          <motion.section className={styles.storySection} {...reveal(0.05)}>
            <span className={styles.storyEyebrow}>
              About Our Shop{shop.foundedYear ? ` · Est. ${shop.foundedYear}` : ''}
            </span>
            <p className={styles.storyBody}>{shop.bio}</p>
          </motion.section>
        )}

        {/* 4. Lookbook Gallery (Pinterest Masonry) */}
        {outfits.length === 0 ? (
          <motion.section className={styles.galleryEmpty} {...reveal()}>
            <Symbol name="checkroom" size={36} className={styles.galleryEmptyIcon} />
            <h2 className={styles.galleryEmptyTitle}>Work In Progress</h2>
            <p className={styles.galleryEmptyBody}>
              {shop.name} is currently curating this bespoke lookbook — finished commissions will appear
              here as they are completed.
            </p>
          </motion.section>
        ) : (
          <section className={styles.gallerySection}>
            <div className={styles.galleryHeader}>
              <motion.div className={styles.categoryFilters} {...reveal(0.1)}>
                {categories.map((cat, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`${styles.categoryFilterBtn} ${activeCategory === cat ? styles.categoryFilterBtnActive : ''
                      }`}
                    onClick={() => setActiveCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </motion.div>
            </div>
            <div className={styles.lookbookGrid}>
              {filteredOutfits.map((o, i) => (
                <motion.div key={o.id} className={styles.outfitTile} {...reveal((i % 4) * 0.08)}>
                  <motion.button
                    type="button"
                    className={styles.outfitTileBtn}
                    onClick={() => {
                      setStoryOutfit(o);
                      setSelectedPhotoIndex(0);
                    }}
                    aria-label={`View outfit: ${o.title || 'outfit'}`}
                    layoutId={`outfit-container-${o.id}`}
                  >
                    <motion.div
                      layoutId={`outfit-image-${o.id}-0`}
                      style={{ position: 'absolute', inset: 0 }}
                    >
                      <div style={{ position: 'absolute', inset: 0 }}>
                        <Image
                          src={o.displayPhotos[0]?.url || '/images/blog/agbada-ceremonial-amurode.jpg'}
                          alt={o.title || ''}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className={styles.outfitTileImg}
                          loading={i > 3 ? 'lazy' : undefined}
                        />
                      </div>
                    </motion.div>
                    <div className={styles.tileBadgeCluster}>
                      {o.displayPhotos.length > 1 && (
                        <span className={styles.multiAngleBadge}>
                          <Symbol name="layers" size={11} />
                          <span>{o.displayPhotos.length} Angles</span>
                        </span>
                      )}
                      {(o.storyModeEnabled || (o.storyPhotos && o.storyPhotos.length > 0)) && (
                        <span className={styles.storyBadge}>
                          <Symbol name="collections" size={11} />
                          <span>Making-of</span>
                        </span>
                      )}
                      {o.isVerifiedCommission && (
                        <span className={styles.verifiedBadge} title="Verified handcrafted bespoke commission from a real client order">
                          <Symbol name="verified" size={11} />
                          <span>Verified</span>
                        </span>
                      )}
                    </div>
                  </motion.button>
                  <div className={styles.outfitTileMeta}>
                    <div>
                      {o.category && <span className={styles.outfitTileCategory}>{o.category}</span>}
                      <h3 className={styles.outfitTileTitle}>{o.title || 'Bespoke Commission'}</h3>
                    </div>
                    {o.startingPrice ? (
                      <span className={styles.outfitTilePrice}>
                        From {formatCurrency(o.startingPrice, shop.currency || 'NGN')}
                      </span>
                    ) : (
                      <span className={styles.outfitTileCommission}>Bespoke Cut</span>
                    )}
                  </div>
                </motion.div>
              ))}
            </div>
          </section>
        )}

        {/* 5. The 3-Step Bespoke Journey (Editorial Experience) */}
        <motion.section className={styles.experienceSection} {...reveal(0.1)}>
          <div className={styles.experienceGrid}>
            {EDITORIAL_EXPERIENCE.map((step) => (
              <div key={step.num} className={styles.experienceStep}>
                <span className={styles.experienceNum}>{step.num}</span>
                <h3 className={styles.experienceTitle}>{step.title}</h3>
                <p className={styles.experienceText}>{step.text}</p>
              </div>
            ))}
          </div>
        </motion.section>

        {/* 6. Verified Client Reviews */}
        {testimonials.length > 0 && (
          <motion.section className={styles.reviewsSection} {...reveal(0.1)}>
            <h2 className={styles.sectionTitle}>Client Experiences</h2>
            <p className={styles.reviewsSub}>
              Reflections from esteemed clients on completed commissions.
            </p>
            <div className={styles.reviewsRow}>
              {testimonials.map((t, i) => (
                <div key={`${t.customerName}-${i}`} className={styles.reviewCard}>
                  <StarRating rating={t.rating} />
                  {t.comment && <p className={styles.reviewQuote}>&ldquo;{t.comment}&rdquo;</p>}
                  <span className={styles.reviewAttrib}>{t.customerName}</span>
                </div>
              ))}
            </div>
          </motion.section>
        )}

        {/* 7. Direct Bespoke Commission / WhatsApp consultation */}
        {(whatsappHref || catalogueHref) && (
          <motion.section className={styles.commissionSection} {...reveal(0.1)}>
            <div className={styles.commissionCard}>
              <h2 className={styles.commissionTitle}>Commission Your Bespoke Piece</h2>
              <p className={styles.commissionSubtitle}>
                Every bespoke garment begins with a personal conversation. Reach out directly to
                discuss fabrics, timings, and measurements.
              </p>
              <div className={styles.commissionDirect}>
                {whatsappHref && (
                  <a
                    href={getWhatsAppLink(
                      shop.phone,
                      `Hello ${shop.name}, I would like to inquire about commissioning a bespoke garment.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.ctaPrimary}
                  >
                    <WhatsappIcon size={20} /> Start Commission on WhatsApp
                  </a>
                )}
                {catalogueHref && (
                  <a href={catalogueHref} className={styles.commissionSecondaryBtn}>
                    <Symbol name="photo_library" size={17} />
                    <span>Browse Style Lookbook</span>
                  </a>
                )}
              </div>
            </div>
          </motion.section>
        )}

        {!portfolio.isPremium && (
          <footer className={styles.footer}>
            <p>
              Powered by <span className={styles.footerBrand}>{APP_CONFIG.name}</span>
            </p>
          </footer>
        )}
      </div>

      {/* Floating Action Button (WhatsApp) — public storefront only, never leaked into embedded studio preview */}
      {whatsappHref && !embedded && (
        <FixedBottomPortal>
          <a
            href={getWhatsAppLink(
              shop.phone,
              `Hello ${shop.name}, I would like to inquire about commissioning a bespoke garment.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.whatsappFab}
            aria-label="Chat on WhatsApp"
            style={{
              ['--m-accent' as string]: palette.accent,
              ['--m-accent-fg' as string]: '#ffffff',
            }}
          >
            <WhatsappIcon size={28} />
          </a>
        </FixedBottomPortal>
      )}

      {/* Story viewer — Bespoke Multi-Angle Case Study Modal */}
      {storyOutfit && (
        <div
          className={styles.storyOverlay}
          role="dialog"
          aria-label="Creation story"
          onClick={() => setStoryOutfit(null)}
        >
          <button
            type="button"
            className={styles.storyClose}
            aria-label="Close"
            onClick={() => setStoryOutfit(null)}
          >
            <Symbol name="close" size={24} />
          </button>

          <div className={styles.caseStudyContainer} onClick={(e) => e.stopPropagation()}>
            <div className={styles.caseStudyLeft}>
              <motion.div
                layoutId={`outfit-image-${storyOutfit.id}-0`}
                className={styles.caseStudyHero}
              >
                <div style={{ position: 'absolute', inset: 0 }}>
                  <Image
                    src={
                      storyOutfit.displayPhotos[selectedPhotoIndex]?.url ||
                      storyOutfit.displayPhotos[0]?.url ||
                      '/images/blog/agbada-ceremonial-amurode.jpg'
                    }
                    alt={storyOutfit.title || 'Bespoke garment detail'}
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    style={{ objectFit: 'cover' }}
                  />
                </div>

                {/* Multi-Angle Floating Switcher Pill */}
                {storyOutfit.displayPhotos.length > 1 && (
                  <div className={styles.angleSelectorStrip}>
                    {storyOutfit.displayPhotos.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`${styles.angleSelectorBtn} ${selectedPhotoIndex === idx ? styles.angleSelectorBtnActive : ''}`}
                        onClick={() => setSelectedPhotoIndex(idx)}
                      >
                        <span>{p.angle ? p.angle.toUpperCase() : `VIEW ${idx + 1}`}</span>
                      </button>
                    ))}
                  </div>
                )}

                {hasPrev && (
                  <button
                    type="button"
                    className={`${styles.galleryNavBtn} ${styles.galleryNavPrev}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setStoryOutfit(filteredOutfits[currentIndex - 1]);
                      setSelectedPhotoIndex(0);
                    }}
                    aria-label="Previous Outfit"
                  >
                    <Symbol name="chevron_left" size={24} />
                  </button>
                )}
                {hasNext && (
                  <button
                    type="button"
                    className={`${styles.galleryNavBtn} ${styles.galleryNavNext}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setStoryOutfit(filteredOutfits[currentIndex + 1]);
                      setSelectedPhotoIndex(0);
                    }}
                    aria-label="Next Outfit"
                  >
                    <Symbol name="chevron_right" size={24} />
                  </button>
                )}
              </motion.div>
            </div>

            <div className={styles.caseStudyRight}>
              <div
                className={`${styles.caseStudyContent} ${(!storyOutfit.storyPhotos || storyOutfit.storyPhotos.length === 0) &&
                  !storyOutfit.storyCaption
                  ? styles.caseStudyContentEmpty
                  : ''
                  }`}
              >
                <div className={styles.caseStudyHeaderMeta}>
                  <span className={styles.caseStudyShopName}>{shop.name}</span>
                  {storyOutfit.category && (
                    <span className={styles.caseStudyCategoryBadge}>{storyOutfit.category}</span>
                  )}
                </div>
                <h3 className={styles.caseStudyTitle}>{storyOutfit.title || 'Bespoke Commission'}</h3>

                {storyOutfit.startingPrice && (
                  <div className={styles.caseStudyPriceRow}>
                    <span className={styles.caseStudyMetaLabel}>Starting Commission</span>
                    <p className={styles.caseStudyPriceHighlight}>
                      {formatCurrency(storyOutfit.startingPrice, shop.currency || 'NGN')}
                    </p>
                  </div>
                )}

                {storyOutfit.materials && (
                  <div className={styles.caseStudyMaterials}>
                    <span className={styles.caseStudyMetaLabel}>Fabric & Craftsmanship</span>
                    <p className={styles.caseStudyMetaValue}>{storyOutfit.materials}</p>
                  </div>
                )}

                {storyOutfit.storyCaption && (
                  <p className={styles.caseStudyNarrative}>{storyOutfit.storyCaption}</p>
                )}

                {whatsappHref && (
                  <a
                    href={getWhatsAppLink(
                      shop.phone,
                      `Hello ${shop.name}, I am admiring your '${storyOutfit.title || 'Bespoke Commission'}' on your portfolio and would like to inquire about commissioning this bespoke look.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.caseStudyCta}
                  >
                    <WhatsappIcon size={18} /> Inquire About This Look
                  </a>
                )}

                {storyOutfit.storyPhotos && storyOutfit.storyPhotos.length > 0 && (
                  <div className={styles.caseStudyProcess}>
                    <span className={styles.caseStudyMetaLabel} style={{ marginTop: '16px' }}>Making-of Sequence</span>
                    {storyOutfit.storyPhotos.map((url: string, i: number) => (
                      <div key={i} className={styles.caseStudyStep}>
                        <img
                          src={url}
                          alt={`Making process ${i + 1}`}
                          loading="lazy"
                          style={{ width: '100%', height: 'auto', display: 'block' }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}