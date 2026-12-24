import React, { useEffect, useState } from 'react';
import { formatTime, meetingsForDay, nextMeetingDay } from '../data/classes.js';
import { Icon } from './Icon.jsx';

function timeNow(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function meetingState(meeting, time) {
  if (meeting.end <= time) return 'done';
  return meeting.start <= time ? 'now' : 'next';
}

const stateLabels = { done: 'Finished', now: 'In class now', next: 'Upcoming' };

export function TodayPanel({ classes }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const today = meetingsForDay(classes, now);
  const upcoming = today.length ? null : nextMeetingDay(classes, now);
  if (!today.length && !upcoming) return null;
  const meetings = today.length ? today : upcoming.meetings;
  const time = timeNow(now);

  return (
    <section className="panel today-panel" aria-labelledby="today-title">
      <div className="panel-heading">
        <div>
          <h2 id="today-title">{today.length ? 'Today’s classes' : 'No classes today'}</h2>
          <p className="muted">
            {today.length
              ? now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
              : `Next up on ${upcoming.date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`}
          </p>
        </div>
      </div>
      <ul className="today-list">
        {meetings.map(meeting => {
          const state = today.length ? meetingState(meeting, time) : 'next';
          return (
            <li className={`today-item is-${state}`} key={`${meeting.classItem.id}-${meeting.start}`}>
              <span className="today-time">{formatTime(meeting.start)}<small>{formatTime(meeting.end)}</small></span>
              <span className="today-class">
                <strong>{meeting.classItem.name}</strong>
                <small>{[meeting.classItem.section, meeting.classItem.room].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="today-state">{stateLabels[state]}</span>
              <a className={`btn ${state === 'now' ? 'btn-primary' : 'btn-outline'}`} href={`class-detail.html?id=${encodeURIComponent(meeting.classItem.id)}`}>
                {state === 'now' ? 'Take attendance' : 'Open class'}<Icon name="arrow" size={14} />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
