'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Symbol from '@/components/ui/Symbol/Symbol';
import BrandIcon from '@/components/ui/BrandIcon/BrandIcon';
import BrandWordmark from '@/components/ui/BrandWordmark/BrandWordmark';
import { useTheme } from '@/contexts/ThemeContext';
import { ROUTES } from '@/lib/routes';
import styles from './Header.module.css';

const NAV_LINKS = [
  { href: ROUTES.features, label: 'Features' },
  { href: ROUTES.pricing, label: 'Pricing' },
  { href: ROUTES.about, label: 'About' },
  { href: ROUTES.blog, label: 'Blog' },
  { href: ROUTES.contact, label: 'Contact' },
];

export default function Header() {
  const pathname = usePathname();
  const { preference, setPreference } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const toggleTheme = () => {
    const currentlyDark =
      preference === 'dark' ||
      (preference === 'system' &&
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    setPreference(currentlyDark ? 'light' : 'dark');
  };
  return (
    <>
      <header className={styles.header}>
      <div className={styles.inner}>
        <Link href={ROUTES.home} className={styles.brand} onClick={() => setMenuOpen(false)}>
          <BrandIcon className={styles.logo} />
          <BrandWordmark />
        </Link>

        <nav className={styles.nav} aria-label="Main navigation">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`${styles.navLink} ${pathname === link.href ? styles.navLinkActive : ''}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className={styles.actions}>
          <Link href={ROUTES.login} className={styles.loginLink}>
            Log In
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className={styles.themeToggle}
            aria-label="Toggle color theme"
            title="Switch light or dark theme"
          >
            <Symbol name={preference === 'dark' ? 'light_mode' : 'dark_mode'} size={17} />
          </button>
          <Link href={ROUTES.signup} className={styles.ctaButton}>
            Start Free
          </Link>
        </div>

        <button
          type="button"
          className={styles.menuToggle}
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
        >
          <Symbol name={menuOpen ? 'close' : 'menu'} size={24} />
        </button>
      </div>

      {menuOpen && (
        <div className={styles.mobileMenu}>
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={styles.mobileNavLink}
              onClick={() => setMenuOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          <div className={styles.mobileActions}>
            <button
              type="button"
              onClick={toggleTheme}
              className={styles.themeToggle}
              aria-label="Toggle color theme"
              title="Switch light or dark theme"
            >
              <Symbol name={preference === 'dark' ? 'light_mode' : 'dark_mode'} size={17} />
            </button>
            <Link href={ROUTES.login} className={styles.loginLink} onClick={() => setMenuOpen(false)}>
              Log In
            </Link>
            <Link href={ROUTES.signup} className={styles.ctaButton} onClick={() => setMenuOpen(false)}>
              Start Free
            </Link>
          </div>
        </div>
      )}
      </header>
    </>
  );
}
