'use client';

import { useState, type FormEvent } from 'react';
import { APP_CONFIG } from '@/lib/config';
import styles from './marketing.module.css';

export function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const subject = encodeURIComponent(`MyStitchBook inquiry from ${name.trim() || 'Website Visitor'}`);
    const body = encodeURIComponent(
      `Name: ${name.trim()}\nEmail: ${email.trim()}\n\n${message.trim()}`
    );
    window.location.href = `mailto:${APP_CONFIG.supportEmail}?subject=${subject}&body=${body}`;
  };

  return (
    <form className={styles.contactForm} onSubmit={handleSubmit}>
      <h2>Send us a message.</h2>
      <p>This opens your email app with your message filled in. Nothing is submitted automatically.</p>

      <label htmlFor="contact-name">Your name</label>
      <input
        id="contact-name"
        name="name"
        autoComplete="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />

      <label htmlFor="contact-email">Your email</label>
      <input
        id="contact-email"
        name="email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />

      <label htmlFor="contact-message">Message</label>
      <textarea
        id="contact-message"
        name="message"
        rows={6}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        required
      />

      <button className={styles.button} type="submit">
        Open email app →
      </button>

      <p className={styles.contactFormSmall}>
        Prefer email directly?{' '}
        <a className={styles.readLink} href={`mailto:${APP_CONFIG.supportEmail}`}>
          Write to support
        </a>
        .
      </p>
    </form>
  );
}

