import React from 'react';
import { tr } from '../lib/i18n';

/** "Você é": masculino ou feminino, em dois botões grandes (um toque). */
const GenderChoice: React.FC<{ value: string; onChange: (value: string) => void; idPrefix: string; label?: string }> = ({ value, onChange, idPrefix, label = tr('Você é') }) => (
  <fieldset className="gender-choice">
    <legend className="gender-choice-label">{label}</legend>
    <div className="gender-choice-options">
      {[['masculino', tr('Masculino')], ['feminino', tr('Feminino')]].map(([key, text]) => (
        <label key={key} htmlFor={`${idPrefix}-${key}`} className={value === key ? 'is-on' : ''}>
          <input id={`${idPrefix}-${key}`} type="radio" name={`${idPrefix}-gender`} value={key} checked={value === key} onChange={() => onChange(key)} required />
          {text}
        </label>
      ))}
    </div>
  </fieldset>
);

export default GenderChoice;
