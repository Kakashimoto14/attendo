import React, { useEffect, useRef, useState } from 'react';
import { formatTime } from '../data/classes.js';
import { Icon } from './Icon.jsx';

const HOURS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));

function timeToDraft(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return { hour: '', minute: '', period: '' };
  }
  const [hourText, minute] = value.split(':');
  const hour24 = Number(hourText);
  return {
    hour: String(hour24 % 12 || 12).padStart(2, '0'),
    minute,
    period: hour24 >= 12 ? 'PM' : 'AM',
  };
}

function draftToTime(draft) {
  let hour = Number(draft.hour) % 12;
  if (draft.period === 'PM') hour += 12;
  return `${String(hour).padStart(2, '0')}:${draft.minute}`;
}

export function SegmentedTimePicker({ label, value, onChange, className = '', error = false, errorId }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ hour: '', minute: '', period: '' });
  const pickerRef = useRef(null);
  const triggerRef = useRef(null);
  const hourRef = useRef(null);
  const canConfirm = Boolean(draft.hour && draft.minute && draft.period);

  useEffect(() => {
    if (!open) return undefined;
    hourRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handlePointerDown(event) {
      if (!pickerRef.current?.contains(event.target)) setOpen(false);
    }

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  function openPicker() {
    setDraft(timeToDraft(value));
    setOpen(true);
  }

  function updateDraft(field, fieldValue) {
    setDraft(current => ({ ...current, [field]: fieldValue }));
  }

  function confirm() {
    if (!canConfirm) return;
    onChange(draftToTime(draft));
    setOpen(false);
    triggerRef.current?.focus();
  }

  const shownTime = value ? formatTime(value) : 'Select time';

  return (
    <div className={`schedule-time-picker ${className}`.trim()} ref={pickerRef}>
      <span className="schedule-time-label">{label}</span>
      <button
        ref={triggerRef}
        className={`schedule-time-trigger${error ? ' has-error' : ''}`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${shownTime}`}
        aria-invalid={error || undefined}
        aria-required="true"
        aria-describedby={error ? errorId : undefined}
        onClick={() => open ? setOpen(false) : openPicker()}
      >
        <Icon name="clock" size={16} />
        <span>{shownTime}</span>
        <Icon name="chevronDown" size={15} />
      </button>
      {open && <div className="schedule-time-popover" role="dialog" aria-label={`Set ${label.toLowerCase()}`}>
        <div className="schedule-time-popover-heading">
          <strong>Set {label.toLowerCase()}</strong>
          <span>{value ? `Current: ${formatTime(value)}` : 'Select hour, minute, and AM/PM.'}</span>
        </div>
        <div className="schedule-time-segments">
          <label className="schedule-time-segment">
            <span>Hour</span>
            <select ref={hourRef} value={draft.hour} onChange={event => updateDraft('hour', event.target.value)} aria-label={`${label} hour`}>
              <option value="">HH</option>
              {HOURS.map(hour => <option value={hour} key={hour}>{hour}</option>)}
            </select>
          </label>
          <label className="schedule-time-segment">
            <span>Minute</span>
            <select value={draft.minute} onChange={event => updateDraft('minute', event.target.value)} aria-label={`${label} minute`}>
              <option value="">MM</option>
              {MINUTES.map(minute => <option value={minute} key={minute}>{minute}</option>)}
            </select>
          </label>
          <label className="schedule-time-segment schedule-time-period">
            <span>Period</span>
            <select value={draft.period} onChange={event => updateDraft('period', event.target.value)} aria-label={`${label} AM or PM`}>
              <option value="">--</option>
              <option value="AM">AM</option>
              <option value="PM">PM</option>
            </select>
          </label>
        </div>
        <div className="schedule-time-actions">
          <button className="btn btn-outline" type="button" onClick={() => { setOpen(false); triggerRef.current?.focus(); }}>Cancel</button>
          <button className="btn btn-primary" type="button" onClick={confirm} disabled={!canConfirm}>Set time</button>
        </div>
      </div>}
    </div>
  );
}
