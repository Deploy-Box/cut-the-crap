export interface DurationMatch {
  text: string;
  seconds: number;
  start: number;
  end: number;
  estimated?: boolean;
  range?: boolean;
}

export interface InstructionPart {
  text: string;
  seconds?: number;
  estimated?: boolean;
  range?: boolean;
}

const DURATION_PATTERN =
  /(\d+(?:\.\d+)?)\s*((?:hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b)/gi;

export function parseDurationMatches(text: string): DurationMatch[] {
  const matches: DurationMatch[] = [];
  let match: RegExpExecArray | null;

  while ((match = DURATION_PATTERN.exec(text)) !== null) {
    const precedingText = text.slice(Math.max(0, match.index - 30), match.index);
    const followingText = text.slice(match.index + match[0].length, match.index + match[0].length + 20);
    const rangeMatch = precedingText.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*$/i);
    const estimated = rangeMatch !== null
      || /\b(?:about|approximately|roughly|around|or so|estimated|estimate|suggested)\b[\s:,-]*$/i.test(precedingText)
      || /^\s*(?:\([^)]*(?:estimated|approximate|suggested)[^)]*\)|[-,]\s*(?:estimated|approximate|suggested))/i.test(followingText);
    const amount = Number.parseFloat(rangeMatch?.[1] ?? match[1]);
    const unit = match[2]?.toLowerCase();
    let seconds = 0;

    if (unit?.startsWith('h')) seconds = amount * 60 * 60;
    else if (unit?.startsWith('m')) seconds = amount * 60;
    else seconds = amount;

    matches.push({
      text: rangeMatch ? `${rangeMatch[0]}${match[0]}` : match[0],
      seconds: Math.round(seconds),
      start: rangeMatch ? match.index - rangeMatch[0].length : match.index,
      end: match.index + match[0].length,
      ...(estimated ? { estimated: true } : {}),
      ...(rangeMatch ? { range: true } : {}),
    });
  }

  const combined: DurationMatch[] = [];
  matches.forEach((match) => {
    const previous = combined[combined.length - 1];
    if (previous) {
      const separator = text.slice(previous.end, match.start);
      if (/^\s*(?:and\s+)?$/i.test(separator) && !match.estimated && !previous.estimated) {
        const combinedText = `${previous.text}${separator}${match.text}`;
        combined[combined.length - 1] = {
          text: combinedText,
          seconds: previous.seconds + match.seconds,
          start: previous.start,
          end: match.end,
        };
        return;
      }
    }
    combined.push(match);
  });

  return combined;
}

export function splitInstructionByDuration(text: string): InstructionPart[] {
  const matches = parseDurationMatches(text);
  if (matches.length === 0) return [{ text }];

  const parts: InstructionPart[] = [];
  let cursor = 0;

  matches.forEach((match) => {
    if (match.start > cursor) {
      parts.push({ text: text.slice(cursor, match.start) });
    }
    parts.push({
      text: match.text,
      seconds: match.seconds,
      ...(match.estimated ? { estimated: true } : {}),
      ...(match.range ? { range: true } : {}),
    });
    cursor = match.end;
  });

  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor) });
  }

  return parts;
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}
