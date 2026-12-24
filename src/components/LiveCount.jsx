import React from 'react';

function checkInTime(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function LiveCount({ records, enrolled, stale = false, showLatest = false }) {
  const count = records.filter(record => record.status === 'Present').length;
  const latest = showLatest
    ? [...records].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)).slice(0, 4)
    : [];
  return (
    <div className="live-count">
      <p className="live-count-figure" role="status">
        <strong>{count}</strong>
        <span>{enrolled === null ? 'checked in' : `of ${enrolled} checked in`}</span>
      </p>
      {enrolled > 0 && (
        <progress className="live-count-bar" value={Math.min(count, enrolled)} max={enrolled} aria-label="Students checked in" />
      )}
      {stale && <p className="small muted">Reconnecting. The count may be behind.</p>}
      {latest.length > 0 && (
        <ul className="live-latest" aria-label="Latest check-ins">
          {latest.map(record => (
            <li key={record.id}><span>{record.studentName || 'Student'}</span><time dateTime={record.recordedAt}>{checkInTime(record.recordedAt)}</time></li>
          ))}
        </ul>
      )}
    </div>
  );
}
