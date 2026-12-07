import React from 'react';

function Bone({ className = '', style }) {
  return <span className={`skeleton-block ${className}`.trim()} style={style} />;
}

function SkeletonHeading({ action = false }) {
  return (
    <div className="page-heading skeleton-heading" aria-hidden="true">
      <div>
        <Bone className="skeleton-eyebrow" />
        <Bone className="skeleton-title" />
        <Bone className="skeleton-description" />
      </div>
      {action && <Bone className="skeleton-button" />}
    </div>
  );
}

function ClassCardsContent({ count = 3 }) {
  return (
    <div className="class-grid skeleton-class-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <article className="class-card managed-class-card skeleton-class-card" key={index}>
          <div className="managed-class-banner skeleton-card-banner">
            <Bone style={{ width: '54%', height: 14 }} />
            <Bone style={{ width: 52, height: 24 }} />
          </div>
          <div className="card-body">
            <Bone style={{ width: '42%', height: 12 }} />
            <Bone style={{ width: '76%', height: 20, marginTop: 11 }} />
            <Bone style={{ width: '63%', height: 12, marginTop: 12 }} />
            <div className="skeleton-card-footer">
              <Bone style={{ width: '35%', height: 11 }} />
              <Bone style={{ width: '25%', height: 11 }} />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function ClassCardsSkeleton({ count = 3, label = 'Loading classes' }) {
  return (
    <div className="skeleton-status" role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <ClassCardsContent count={count} />
    </div>
  );
}

export function TableSkeleton({ columns = 4, rows = 5, label = 'Loading records' }) {
  return (
    <div className="skeleton-status" role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="table-wrap" aria-hidden="true">
        <table className="skeleton-table">
          <thead><tr>{Array.from({ length: columns }, (_, index) => <th key={index}><Bone style={{ width: `${index === 0 ? 48 : 62}%`, height: 9 }} /></th>)}</tr></thead>
          <tbody>{Array.from({ length: rows }, (_, row) => (
            <tr key={row}>{Array.from({ length: columns }, (_, column) => (
              <td key={column}><Bone style={{ width: `${column === 0 ? 52 : 72 - ((row + column) % 3) * 12}%`, height: 12 }} /></td>
            ))}</tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 3, label = 'Loading items' }) {
  return (
    <div className="skeleton-status skeleton-list" role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => <Bone key={index} style={{ width: `${78 - (index % 3) * 12}%`, height: 14 }} />)}
    </div>
  );
}

function PanelSkeleton({ rows = 3, heading = true }) {
  return (
    <section className="panel skeleton-panel" aria-hidden="true">
      {heading && <div className="panel-heading"><Bone style={{ width: 145, height: 16 }} /><Bone style={{ width: 90, height: 12 }} /></div>}
      <div className="skeleton-panel-content">
        {Array.from({ length: rows }, (_, index) => <Bone key={index} style={{ width: `${88 - (index % 3) * 14}%`, height: index === 0 ? 14 : 12 }} />)}
      </div>
    </section>
  );
}

function DashboardSkeleton() {
  return <><SkeletonHeading action /><ClassCardsContent /><Bone className="skeleton-storage-note" /></>;
}

function ArchivedSkeleton() {
  return <><SkeletonHeading /><ClassCardsContent /></>;
}

function ClassDetailSkeleton() {
  return (
    <>
      <Bone className="skeleton-back-link" />
      <section className="detail-banner skeleton-detail-banner" aria-hidden="true">
        <Bone style={{ width: 100, height: 10 }} />
        <Bone style={{ width: '48%', height: 27, marginTop: 14 }} />
        <Bone style={{ width: '34%', height: 12, marginTop: 14 }} />
        <Bone style={{ width: '54%', height: 11, marginTop: 9 }} />
      </section>
      <div className="skeleton-tabs" aria-hidden="true"><Bone /><Bone /></div>
      <div className="two-column"><PanelSkeleton rows={3} /><PanelSkeleton rows={4} /></div>
      <PanelSkeleton rows={2} />
    </>
  );
}

function AttendanceSheetSkeleton() {
  return (
    <>
      <SkeletonHeading />
      <section className="panel" aria-hidden="true">
        <div className="skeleton-toolbar"><Bone /><Bone /><Bone className="skeleton-button" /></div>
        <TableSkeletonContent columns={4} rows={6} />
      </section>
    </>
  );
}

function TableSkeletonContent({ columns, rows }) {
  return (
    <div className="table-wrap">
      <table className="skeleton-table">
        <thead><tr>{Array.from({ length: columns }, (_, index) => <th key={index}><Bone style={{ width: `${50 + (index % 2) * 18}%`, height: 9 }} /></th>)}</tr></thead>
        <tbody>{Array.from({ length: rows }, (_, row) => <tr key={row}>{Array.from({ length: columns }, (_, column) => <td key={column}><Bone style={{ width: `${52 + ((row + column) % 3) * 12}%`, height: 12 }} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function AttendanceLogSkeleton() {
  return (
    <>
      <SkeletonHeading action />
      <div className="stats-grid skeleton-stats" aria-hidden="true"><PanelSkeleton rows={1} heading={false} /><PanelSkeleton rows={1} heading={false} /></div>
      <section className="panel" aria-hidden="true">
        <div className="panel-heading"><Bone style={{ width: 135, height: 16 }} /><Bone style={{ width: 200, height: 11 }} /></div>
        <div className="skeleton-filter-grid"><Bone /><Bone /><Bone /></div>
      </section>
      <section className="panel" aria-hidden="true">
        <div className="panel-heading"><Bone style={{ width: 175, height: 16 }} /><Bone style={{ width: 75, height: 11 }} /></div>
        <TableSkeletonContent columns={5} rows={6} />
      </section>
    </>
  );
}

function SettingsSkeleton() {
  return <><SkeletonHeading /><PanelSkeleton rows={3} /><PanelSkeleton rows={2} /><PanelSkeleton rows={4} /></>;
}

const skeletonByPage = {
  'dashboard.html': DashboardSkeleton,
  'archived.html': ArchivedSkeleton,
  'class-detail.html': ClassDetailSkeleton,
  'attendance-sheet.html': AttendanceSheetSkeleton,
  'attendance-log.html': AttendanceLogSkeleton,
  'settings.html': SettingsSkeleton
};

export function PageSkeleton({ page }) {
  const Skeleton = skeletonByPage[page] || DashboardSkeleton;
  const label = `Loading ${page.replace('.html', '').replaceAll('-', ' ')}`;
  return (
    <div className="page-skeleton skeleton-status" role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <Skeleton />
    </div>
  );
}
