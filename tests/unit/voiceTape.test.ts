import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { parseSpokenNumber, parseVoiceTapeSpeech, parseVoiceTapeSpeechMultiple } from '@/lib/voiceTape';
import VoiceTapeHUD from '@/components/orders/VoiceTapeHUD/VoiceTapeHUD';

afterEach(() => {
  cleanup();
});

describe('Voice Tape Parser (Nigerian Market Terminology)', () => {
  describe('parseSpokenNumber', () => {
    it('parses direct digits', () => {
      expect(parseSpokenNumber('42')).toBe(42);
      expect(parseSpokenNumber('42.5')).toBe(42.5);
      expect(parseSpokenNumber('36,5')).toBe(36.5);
    });

    it('parses full word numbers', () => {
      expect(parseSpokenNumber('forty two')).toBe(42);
      expect(parseSpokenNumber('thirty six')).toBe(36);
      expect(parseSpokenNumber('sixteen')).toBe(16);
    });

    it('parses fractions (half, quarter, point five)', () => {
      expect(parseSpokenNumber('forty two and half')).toBe(42.5);
      expect(parseSpokenNumber('thirty six point five')).toBe(36.5);
      expect(parseSpokenNumber('twenty four and a quarter')).toBe(24.25);
      expect(parseSpokenNumber('forty and three quarter')).toBe(40.75);
    });

    it('returns null for gibberish or empty string', () => {
      expect(parseSpokenNumber('')).toBeNull();
      expect(parseSpokenNumber('bring the scissors')).toBeNull();
    });
  });

  describe('parseVoiceTapeSpeech', () => {
    it('parses standard tailor points', () => {
      const res = parseVoiceTapeSpeech('neck 16');
      expect(res).toEqual({
        matchedKey: 'neck',
        value: '16',
        rawText: 'neck 16',
      });
    });

    it('parses Nigerian tailor local terms: lap -> thigh', () => {
      const res = parseVoiceTapeSpeech('lap 25 and half');
      expect(res).toEqual({
        matchedKey: 'thigh',
        value: '25.5',
        rawText: 'lap 25 and half',
      });
    });

    it('parses Nigerian tailor local terms: boss/burst -> chest/bust', () => {
      const res = parseVoiceTapeSpeech('boss 42', ['chest', 'shoulder', 'neck']);
      expect(res).toEqual({
        matchedKey: 'chest',
        value: '42',
        rawText: 'boss 42',
      });
    });

    it('parses Nigerian tailor local terms: hand / hand length -> sleeveLength', () => {
      const res = parseVoiceTapeSpeech('hand length 26 point 5');
      expect(res).toEqual({
        matchedKey: 'sleeveLength',
        value: '26.5',
        rawText: 'hand length 26 point 5',
      });
    });

    it('parses Nigerian tailor local terms: tommy / belly -> waist', () => {
      const res = parseVoiceTapeSpeech('tommy thirty four');
      expect(res).toEqual({
        matchedKey: 'waist',
        value: '34',
        rawText: 'tommy thirty four',
      });
    });

    it('parses sleeve variation terms: short hand, three quarter, and round sleeve', () => {
      const resShort = parseVoiceTapeSpeech('short hand 9');
      expect(resShort).toEqual({
        matchedKey: 'shortSleeve',
        value: '9',
        rawText: 'short hand 9',
      });

      const resThreeQuarter = parseVoiceTapeSpeech('three quarter hand 18');
      expect(resThreeQuarter).toEqual({
        matchedKey: 'threeQuarterSleeve',
        value: '18',
        rawText: 'three quarter hand 18',
      });

      const resRound = parseVoiceTapeSpeech('round hand 14');
      expect(resRound).toEqual({
        matchedKey: 'roundSleeve',
        value: '14',
        rawText: 'round hand 14',
      });

      const resElbow = parseVoiceTapeSpeech('round elbow 12.5');
      expect(resElbow).toEqual({
        matchedKey: 'roundElbow',
        value: '12.5',
        rawText: 'round elbow 12.5',
      });
    });

    it('parses bottom variation and bespoke measurement points (nica, cap, knee, calf)', () => {
      const resNica = parseVoiceTapeSpeech('nica 22');
      expect(resNica).toEqual({
        matchedKey: 'shortTrouserLength',
        value: '22',
        rawText: 'nica 22',
      });

      const resShortSkirt = parseVoiceTapeSpeech('short skirt 19');
      expect(resShortSkirt).toEqual({
        matchedKey: 'shortSkirtLength',
        value: '19',
        rawText: 'short skirt 19',
      });

      const resCap = parseVoiceTapeSpeech('cap size 23');
      expect(resCap).toEqual({
        matchedKey: 'headCircumference',
        value: '23',
        rawText: 'cap size 23',
      });

      const resKneeLen = parseVoiceTapeSpeech('knee length 24');
      expect(resKneeLen).toEqual({
        matchedKey: 'kneeLength',
        value: '24',
        rawText: 'knee length 24',
      });

      const resCalf = parseVoiceTapeSpeech('calf 15 and half');
      expect(resCalf).toEqual({
        matchedKey: 'calf',
        value: '15.5',
        rawText: 'calf 15 and half',
      });
    });

    it('parses stand-alone numbers when active on a field', () => {
      const res = parseVoiceTapeSpeech('38.5');
      expect(res).toEqual({
        value: '38.5',
        rawText: '38.5',
      });
    });

    it('routes unmapped custom fitting observations to notes', () => {
      const res = parseVoiceTapeSpeech('dropped left shoulder 2 inches');
      expect(res?.isCustomNote).toBe(true);
      expect(res?.value).toBe('dropped left shoulder 2 inches');
    });

    it('safely filters out ambient shop chatter with no numbers', () => {
      const res = parseVoiceTapeSpeech('Chinedu where is my tailor chalk');
      expect(res).toBeNull();
    });

    it('extracts multiple measurement points from a single continuous spoken phrase', () => {
      const results = parseVoiceTapeSpeechMultiple(
        'Chest 42, Waist 36 and half, Shoulder 18.5, Sleeve 25',
        ['chest', 'waist', 'shoulder', 'sleeveLength']
      );
      expect(results).toHaveLength(4);
      expect(results[0]).toMatchObject({ matchedKey: 'chest', value: '42' });
      expect(results[1]).toMatchObject({ matchedKey: 'waist', value: '36.5' });
      expect(results[2]).toMatchObject({ matchedKey: 'shoulder', value: '18.5' });
      expect(results[3]).toMatchObject({ matchedKey: 'sleeveLength', value: '25' });
    });

    it('matches clear English AND accented/homophone mishearings strictly without misattributing filler words', () => {
      const activeKeys = ['neck', 'shoulder', 'chest', 'sleeveLength', 'waist', 'trouserLength', 'hips', 'thigh', 'ankle'];
      // Clear standard English always works
      expect(parseVoiceTapeSpeech('waist 36', activeKeys)).toMatchObject({ matchedKey: 'waist', value: '36' });
      expect(parseVoiceTapeSpeech('shoulder 18 point 2', activeKeys)).toMatchObject({ matchedKey: 'shoulder', value: '18.2' });
      expect(parseVoiceTapeSpeech('chest forty to', activeKeys)).toMatchObject({ matchedKey: 'chest', value: '42' });
      expect(parseVoiceTapeSpeech('hips thirty ate', activeKeys)).toMatchObject({ matchedKey: 'hips', value: '38' });
      // Local/accented mishearings work accurately
      expect(parseVoiceTapeSpeech('waste 36', activeKeys)).toMatchObject({ matchedKey: 'waist', value: '36' });
      expect(parseVoiceTapeSpeech('sleep 25 and have', activeKeys)).toMatchObject({ matchedKey: 'sleeveLength', value: '25.5' });
      expect(parseVoiceTapeSpeech('soldier 18.5', activeKeys)).toMatchObject({ matchedKey: 'shoulder', value: '18.5' });
      expect(parseVoiceTapeSpeech('uncle 14', activeKeys)).toMatchObject({ matchedKey: 'ankle', value: '14' });
      expect(parseVoiceTapeSpeech('traza 42', activeKeys)).toMatchObject({ matchedKey: 'trouserLength', value: '42' });
      // Common filler words & off-list chatter are STRICTLY ignored (zero wrong attribution!)
      expect(parseVoiceTapeSpeech('next 24', activeKeys)).toBeNull();
      expect(parseVoiceTapeSpeech('need 20', activeKeys)).toBeNull();
      expect(parseVoiceTapeSpeech('bring me 20 yards of lace', activeKeys)).toBeNull();
    });

    it('preserves decimals when speech recognizer appends trailing periods or unit words', () => {
      expect(parseSpokenNumber('42.5.')).toBe(42.5);
      expect(parseSpokenNumber('18.5 inches')).toBe(18.5);
      const res = parseVoiceTapeSpeech('shoulder 18.5.');
      expect(res).toEqual({
        matchedKey: 'shoulder',
        value: '18.5',
        rawText: 'shoulder 18.5.',
      });
    });
  });

  describe('VoiceTapeHUD Component Mount & Integration Tests', () => {
    it('Rich Data State: tapping the mic button or the bar toggles listening and undo works without rendering extra stepper clutter', () => {
      const onToggle = vi.fn();
      const onUndo = vi.fn();

      render(
        React.createElement(VoiceTapeHUD, {
          isListening: true,
          onToggleListening: onToggle,
          lastCapture: { key: 'chest', label: 'Chest', value: '42' },
          onUndoLastCapture: onUndo,
          activePoint: { key: 'waist', label: 'Waist', value: '36' },
          onNudgeActive: vi.fn(),
          onNextActive: vi.fn(),
          isSupported: true,
          interimTranscript: 'waist 36',
        })
      );

      expect(screen.getByText('Listening for Measurements')).toBeDefined();
      expect(screen.getByText(/Listening: "waist 36"/)).toBeDefined();
      expect(screen.getByText(/Chest: 42/)).toBeDefined();

      fireEvent.click(screen.getByText('Listening for Measurements'));
      expect(onToggle).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByLabelText('Stop Listening'));
      expect(onToggle).toHaveBeenCalledTimes(2);

      fireEvent.click(screen.getByText('Undo'));
      expect(onUndo).toHaveBeenCalledTimes(1);
      // Extra measurement stepper bar should NOT render when active
      expect(screen.queryByLabelText('Increase by half inch')).toBeNull();
      expect(screen.queryByLabelText('Next measurement point')).toBeNull();
    });

    it('Edge-Case State: shows the real error and never renders a keyboard dictation box', () => {
      const onToggle = vi.fn();

      render(
        React.createElement(VoiceTapeHUD, {
          isListening: false,
          onToggleListening: onToggle,
          lastCapture: null,
          onUndoLastCapture: vi.fn(),
          isSupported: true,
          errorMessage: 'Microphone access is blocked.',
        })
      );

      expect(screen.getByText('Microphone access is blocked.')).toBeDefined();
      expect(screen.queryByLabelText('Voice dictation measurement input')).toBeNull();
      expect(screen.queryByText('Apply')).toBeNull();

      fireEvent.click(screen.getByLabelText('Start Speaking Measurements'));
      expect(onToggle).toHaveBeenCalledTimes(1);
    });
  });
});

