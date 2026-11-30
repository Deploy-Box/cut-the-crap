import { splitInstructionByDuration } from './duration';

describe('splitInstructionByDuration', () => {
  it('splits explicit durations from the surrounding instruction text', () => {
    expect(splitInstructionByDuration('Bake for 10 minutes, then rest 1.5 hours.')).toEqual([
      { text: 'Bake for ' },
      { text: '10 minutes', seconds: 600 },
      { text: ', then rest ' },
      { text: '1.5 hours', seconds: 5400 },
      { text: '.' },
    ]);
  });

  it('returns the original instruction when it has no explicit duration', () => {
    expect(splitInstructionByDuration('Stir until smooth.')).toEqual([
      { text: 'Stir until smooth.' },
    ]);
  });

  it('combines compound explicit durations into one timer', () => {
    expect(splitInstructionByDuration('Marinate for 1 hour 30 minutes.')).toEqual([
      { text: 'Marinate for ' },
      { text: '1 hour 30 minutes', seconds: 5400 },
      { text: '.' },
    ]);
  });

  it('makes an approximate recipe duration tappable without altering the wording', () => {
    expect(splitInstructionByDuration('Cook for about 10 minutes or until browned.')).toEqual([
      { text: 'Cook for about ' },
      { text: '10 minutes', seconds: 600, estimated: true },
      { text: ' or until browned.' },
    ]);
  });

  it('starts a range at its lower bound and preserves the original text', () => {
    expect(splitInstructionByDuration('Bake for 10–12 minutes.')).toEqual([
      { text: 'Bake for ' },
      { text: '10–12 minutes', seconds: 600, estimated: true, range: true },
      { text: '.' },
    ]);
  });

  it('detects ranges written with "to"', () => {
    expect(splitInstructionByDuration('Rest for 1 to 2 hours.')).toEqual([
      { text: 'Rest for ' },
      { text: '1 to 2 hours', seconds: 3600, estimated: true, range: true },
      { text: '.' },
    ]);
  });
});
