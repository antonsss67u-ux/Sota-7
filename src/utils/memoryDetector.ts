import type {
  MemoryCategory,
  MemoryConfig,
  MemoryEntry,
  OperatingMode,
} from '../types/sota';

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  profile: 'О пользователе',
  project: 'Проекты и задачи',
  preference: 'Предпочтения',
  fact: 'Важные факты',
};

interface CandidateMatch {
  suggestedContent: string;
  category: MemoryCategory;
  reason: string;
}

const PATTERNS: Array<{
  regex: RegExp;
  category: MemoryCategory;
  reason: string;
}> = [
  {
    regex: /(?:^|\s)(?:запомни|сохрани в память|не забудь)(?:\s*[:,—-]?\s*)(.{6,220})/i,
    category: 'fact',
    reason: 'Вы попросили запомнить это сведение',
  },
  {
    regex: /(?:^|\s)(?:меня зовут|мо[её] имя)\s+([А-ЯЁA-Z][а-яёa-zA-Z-]{1,40}(?:\s+[А-ЯЁA-Z][а-яёa-zA-Z-]{1,40})?)/i,
    category: 'profile',
    reason: 'Упомянуто ваше имя',
  },
  {
    regex: /(?:^|\s)(?:я живу в|мой город|я из города)\s+([А-ЯЁA-Z][а-яёa-zA-Z-\s]{2,45})/i,
    category: 'profile',
    reason: 'Упомянут город или место проживания',
  },
  {
    regex: /(?:^|\s)(?:я работаю|моя профессия|я занимаюсь)\s+(.{4,120})/i,
    category: 'profile',
    reason: 'Упомянута сфера деятельности',
  },
  {
    regex: /(?:^|\s)(?:мой проект|я разрабатываю|я создаю|мы делаем)\s+(.{5,150})/i,
    category: 'project',
    reason: 'Упомянут ваш проект или задача',
  },
  {
    regex: /(?:^|\s)(?:я предпочитаю|мне нравится|отвечай мне|всегда используй)\s+(.{5,140})/i,
    category: 'preference',
    reason: 'Упомянуто личное предпочтение',
  },
];

export function detectMemoryCandidate(
  rawText: string,
  existingEntries: MemoryEntry[]
): CandidateMatch | null {
  const clean = rawText.trim().replace(/\s+/g, ' ');
  if (clean.length < 8) return null;

  for (const rule of PATTERNS) {
    const match = clean.match(rule.regex);
    if (!match) continue;

    const extracted =
      rule.category === 'fact' && match[1]
        ? match[1].trim().replace(/[.?!]+$/, '')
        : clean.slice(0, 220);

    if (extracted.length < 4) continue;

    const normalized = extracted.toLowerCase();
    const alreadyExists = existingEntries.some(
      (e) =>
        e.content.toLowerCase() === normalized ||
        e.content.toLowerCase().includes(normalized)
    );
    if (alreadyExists) return null;

    return {
      suggestedContent: extracted,
      category: rule.category,
      reason: rule.reason,
    };
  }

  return null;
}

export function getActiveMemoriesForMode(
  entries: MemoryEntry[],
  memoryConfig: MemoryConfig,
  operatingMode: OperatingMode
): MemoryEntry[] {
  if (!memoryConfig.useLongTermMemory) return [];
  if (operatingMode === 'offline' && !memoryConfig.allowInOfflineMode) return [];
  if (operatingMode === 'online' && !memoryConfig.allowInOnlineMode) return [];

  return entries.filter((entry) => {
    if (!entry.enabled) return false;
    if (operatingMode === 'offline') {
      return entry.allowedModes === 'both' || entry.allowedModes === 'offline-only';
    }
    return entry.allowedModes === 'both' || entry.allowedModes === 'online-only';
  });
}

export function formatMemoriesForPrompt(
  entries: MemoryEntry[],
  memoryConfig: MemoryConfig,
  operatingMode: OperatingMode
): string {
  const active = getActiveMemoriesForMode(entries, memoryConfig, operatingMode);
  if (active.length === 0) return '';

  const lines = active.map(
    (item) => `- [${MEMORY_CATEGORY_LABELS[item.category]}] ${item.content}`
  );
  return `Сохранённые с разрешения пользователя сведения (используй только при уместности):\n${lines.join('\n')}`;
}
