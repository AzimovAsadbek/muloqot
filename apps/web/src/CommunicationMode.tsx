import { useLocale } from './locale';
import type { CommunicationMode } from '@muloqot/contracts';

export const modeOptions = {
  text: { label: 'Matn', target: 'message', action: 'Xabar yozishga o‘tish' },
  sign: { label: 'Imo-ishora', target: 'camera-panel', action: 'Imo-ishora uchun kameraga o‘tish' },
  speech: { label: 'Nutq', target: 'speech-panel', action: 'Nutqni matnga aylantirishga o‘tish' },
  audio: { label: 'Ovoz', target: 'camera-panel', action: 'Ovozli aloqaga o‘tish' },
  captions: { label: 'Subtitr', target: 'conversation-panel', action: 'Suhbat matniga o‘tish' },
} as const;

export function ModeSelect({
  value,
  change,
}: {
  value: CommunicationMode;
  change: (mode: CommunicationMode) => void;
}) {
  const { t } = useLocale();
  return (
    <label>
      {t('Suhbatda qulay usulingiz')}
      <select value={value} onChange={(e) => change(e.target.value as CommunicationMode)}>
        {Object.entries(modeOptions).map(([id, option]) => (
          <option key={id} value={id}>
            {t(option.label)}
          </option>
        ))}
      </select>
    </label>
  );
}
