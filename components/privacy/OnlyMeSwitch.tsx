import { SwitchRow } from './SwitchRow';

/** Keeps one visit to myself. Starts as `privacy.onlyMe` from the store for a new visit. */
export function OnlyMeSwitch({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  return (
    <SwitchRow
      icon={value ? 'lock-closed' : 'lock-open-outline'}
      title="Only me"
      detail={value ? "Nobody else sees this visit. It doesn't count toward the place's score." : 'Turn on to keep this visit to yourself.'}
      value={value}
      onChange={onChange}
    />
  );
}
