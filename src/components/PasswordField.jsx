import React from 'react';

function EyeIcon({ visible }) {
  return <svg className="eye-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.7" />{visible && <path d="m3 3 18 18" />}</svg>;
}

export function PasswordField({ id, label, value, onChange, visible, onToggle, autoComplete, description, error }) {
  const describedBy = [description, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="floating-field-group">
      <div className="floating-field password-input-wrap">
        <input id={id} type={visible ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={onChange} placeholder=" " aria-describedby={describedBy} aria-invalid={error ? 'true' : undefined} required />
        <label htmlFor={id}>{label}</label>
        <button className="password-visibility" type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} onClick={onToggle}><EyeIcon visible={visible} /></button>
      </div>
      {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}
