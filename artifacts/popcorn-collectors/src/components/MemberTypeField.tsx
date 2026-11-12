import type { ProfileInput } from '@workspace/api-client-react';

export type MemberType = NonNullable<ProfileInput['memberType']>;
export function memberTypeChoice(value: unknown): MemberType | '' {
  return value === 'Collector' || value === 'Admirer' || value === 'Disney Shopper' ? value : '';
}

export function MemberTypeField({ value, onChange, required = false }: {
  value: MemberType | ''; onChange: (value: MemberType | '') => void; required?: boolean;
}) {
  return <label>Member type
    <select className="input-night" value={value} required={required} onChange={event => onChange(memberTypeChoice(event.target.value))}>
      <option value="" disabled>Choose your member type</option>
      <option value="Collector">Collector</option>
      {value === 'Admirer' && <option value="Admirer" disabled>Admirer (previous selection)</option>}
      <option value="Disney Shopper">Shopper/Reseller</option>
    </select>
  </label>;
}
