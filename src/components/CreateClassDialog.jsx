import React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  CLASS_COLORS,
  WEEKDAYS,
  classColorName,
  createClassCode,
  addScheduleMeeting,
  removeScheduleMeeting,
  scheduleForEditing,
  updateScheduleMeeting
} from '../data/classes.js';
import { DialogCloseButton } from './AppShell.jsx';
import { SegmentedTimePicker } from './SegmentedTimePicker.jsx';

function emptyMeeting() {
  return { day: '', start: '', end: '' };
}

export function CreateClassDialog({ open, onClose, onSave, classItem = null }) {
  const dialogRef = useRef(null);
  const [schedule, setSchedule] = useState([emptyMeeting()]);
  const [color, setColor] = useState('indigo');
  const [name, setName] = useState('');
  const [section, setSection] = useState('');
  const [room, setRoom] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setName(classItem?.name || '');
    setSection(classItem?.section || '');
    setRoom(classItem?.room || '');
    const existingSchedule = classItem ? scheduleForEditing(classItem.schedule) : [];
    setSchedule(existingSchedule.length ? existingSchedule : [emptyMeeting()]);
    setColor(classColorName(classItem?.color));
    setError('');
  }, [open, classItem]);

  function reset() {
    setName('');
    setSection('');
    setRoom('');
    setSchedule([emptyMeeting()]);
    setColor('indigo');
    setError('');
  }

  function updateMeeting(index, field, value) {
    setSchedule(current => updateScheduleMeeting(current, index, field, value));
  }

  async function submit(event) {
    event.preventDefault();
    if (isSaving) return;
    const className = name.trim();
    const classSection = section.trim();
    const classRoom = room.trim();
    if (!className || !classSection || !classRoom) {
      setError('Complete the class name, section, and room.');
      return;
    }
    if (schedule.some(meeting => !meeting.day || !meeting.start || !meeting.end)) {
      setError('Choose a day, start time, and end time for every meeting.');
      return;
    }
    if (schedule.some(meeting => meeting.end <= meeting.start)) {
      setError('Each end time must be later than its start time.');
      return;
    }
    const classData = {
      name: className,
      section: classSection,
      room: classRoom,
      schedule,
      color: CLASS_COLORS.find(item => item.value === color).rgba
    };
    if (!classItem) {
      classData.code = createClassCode();
      classData.archived = false;
    }
    setIsSaving(true);
    try {
      if (await onSave(classData)) {
        reset();
        onClose();
      } else {
        setError(`Unable to ${classItem ? 'update' : 'create'} the class. Please try again.`);
      }
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : `Unable to ${classItem ? 'update' : 'create'} the class. Please try again.`
      );
    } finally {
      setIsSaving(false);
    }
  }

  function close() {
    if (dialogRef.current?.open) dialogRef.current.close();
    else onClose();
  }

  return (
    <dialog className="dialog dialog-wide class-dialog" ref={dialogRef} aria-labelledby="create-class-title" aria-describedby="create-class-description" onClose={() => { reset(); onClose(); }}>
      <form onSubmit={submit}>
        <div className="dialog-head">
          <div><h2 id="create-class-title">{classItem ? 'Edit class' : 'Create a class'}</h2><p className="muted" id="create-class-description">Add class details and one or more weekly meeting times.</p></div>
          <DialogCloseButton onClick={close} />
        </div>
        <div className="dialog-body class-form-body">
          <div className="class-form-fields">
            <label>Class name<input name="name" type="text" maxLength="80" placeholder="e.g. Information Management" value={name} onChange={event => setName(event.target.value)} required /></label>
            <label>Section<input name="section" type="text" maxLength="40" placeholder="e.g. BSIT 3-A" value={section} onChange={event => setSection(event.target.value)} required /></label>
            <label>Room<input name="room" type="text" maxLength="50" placeholder="e.g. Room 204" value={room} onChange={event => setRoom(event.target.value)} required /></label>
          </div>
          <fieldset className="schedule-fieldset">
            <legend>Class schedule</legend>
            <div className="schedule-heading"><p className="muted">Choose any weekday or weekend day and add more meeting times as needed.</p><button className="btn btn-outline btn-small" type="button" onClick={() => setSchedule(addScheduleMeeting)}>＋ Add time</button></div>
            <div>
              {schedule.map((meeting, index) => {
                const invalidTimeRange = Boolean(meeting.start && meeting.end && meeting.end <= meeting.start);
                return <div className="schedule-entry" key={index}>
                  <div className="schedule-row">
                    <label>Day<select value={meeting.day} required onChange={event => updateMeeting(index, 'day', event.target.value)}><option value="">Select day</option>{WEEKDAYS.map(day => <option key={day}>{day}</option>)}</select></label>
                    <SegmentedTimePicker
                      label="Start Time"
                      value={meeting.start}
                      onChange={value => updateMeeting(index, 'start', value)}
                      className="schedule-time-picker--start"
                    />
                    <SegmentedTimePicker
                      label="End Time"
                      value={meeting.end}
                      onChange={value => updateMeeting(index, 'end', value)}
                      className="schedule-time-picker--end"
                      error={invalidTimeRange}
                      errorId={`schedule-time-error-${index}`}
                    />
                    <button className="schedule-remove" type="button" aria-label={`Remove ${meeting.day || 'weekly'} meeting time`} title="Remove meeting time" onClick={() => setSchedule(current => removeScheduleMeeting(current, index))}>{String.fromCharCode(215)}</button>
                  </div>
                  {invalidTimeRange && <p className="schedule-time-error" id={`schedule-time-error-${index}`} role="alert">End time must be later than start time.</p>}
                </div>;
              })}
            </div>
          </fieldset>
          <fieldset className="color-fieldset">
            <legend>Card color</legend>
            <p className="muted">Choose a color for your class card.</p>
            <div className="color-options" role="radiogroup" aria-label="Class card color">
              {CLASS_COLORS.map(item => (
                <label key={item.value} className={`color-option class-color-${item.value}`}>
                  <input type="radio" name="class-color" value={item.value} checked={color === item.value} onChange={() => setColor(item.value)} aria-label={item.name} />
                  <span />
                </label>
              ))}
            </div>
          </fieldset>
          {classItem && typeof classItem.schedule === 'string' && schedule.length === 1 && !schedule[0].day && (
            <p className="muted" role="status">This older schedule could not be opened automatically. Enter the weekly meeting times to save the class.</p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="dialog-actions"><button className="btn btn-outline" type="button" onClick={close} disabled={isSaving}>Cancel</button><button className="btn btn-primary" type="submit" disabled={isSaving}>{isSaving ? (classItem ? 'Saving...' : 'Creating...') : (classItem ? 'Save changes' : 'Create class')}</button></div>
      </form>
    </dialog>
  );
}
