import React, { useRef, useState } from 'react';
import { AppShell, ErrorPanel, Notice, PageHeading } from '../components/AppShell.jsx';
import { ClassCard } from '../components/ClassCard.jsx';
import { Icon } from '../components/Icon.jsx';
import { ClassCardsSkeleton } from '../components/PageSkeleton.jsx';
import { useClasses } from '../hooks/useClasses.jsx';
import { useNotice } from '../hooks/useNotice.jsx';

export function ArchivedPage() {
  const {
    classes,
    updateClass,
    deleteClass,
    isLoading,
    error,
    refreshClasses
  } = useClasses();
  const [notice, setNotice] = useNotice();
  const [deletingClassIdsState, setDeletingClassIdsState] = useState(() => new Set());
  const deletingClassIds = useRef(new Set());
  const archived = classes.filter(item => item.archived);
  const isInitialLoading = isLoading && classes.length === 0;

  async function changeClass(id, changes, successMessage) {
    try {
      await updateClass(id, changes);
      setNotice(successMessage);
      return true;
    } catch {
      return false;
    }
  }

  async function removeClass(id) {
    if (deletingClassIds.current.has(id)) return false;
    deletingClassIds.current.add(id);
    setDeletingClassIdsState(current => new Set(current).add(id));
    try {
      await deleteClass(id);
      setNotice('Class permanently deleted.');
      return true;
    } catch (deleteError) {
      setNotice(deleteError instanceof Error
        ? deleteError.message
        : 'Unable to delete the class. Please try again.');
      return false;
    } finally {
      deletingClassIds.current.delete(id);
      setDeletingClassIdsState(current => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  return (
    <AppShell activePage="archived">
      <PageHeading
        eyebrow="CLASS MANAGEMENT"
        title="Archived Classes"
        description={archived.length ? `${archived.length} archived ${archived.length === 1 ? 'class' : 'classes'} · Restore a class or permanently remove it.` : 'Review and manage classes you have archived.'}
      />
      <ErrorPanel onRetry={() => refreshClasses(true)}>{error}</ErrorPanel>
      {isInitialLoading ? (
        <ClassCardsSkeleton label="Loading archived classes" />
      ) : archived.length === 0 && error ? null : archived.length === 0 ? (
        <section className="empty-state archived-empty-state" aria-labelledby="archived-empty-title">
          <div className="empty-icon"><Icon name="archiveBox" size={21} /></div>
          <h2 id="archived-empty-title">No archived classes yet</h2>
          <p className="muted">When you archive a class, it will be available here to restore or remove.</p>
          <a className="btn btn-outline" href="dashboard.html">Return to My Classes</a>
        </section>
      ) : (
        <section className="class-grid archived-class-grid" aria-live="polite">
          {archived.map(item => <ClassCard key={item.id} item={item} archived isDeleting={deletingClassIdsState.has(item.id)} onNotice={setNotice} onRestore={id => changeClass(id, { archived: false }, 'Class restored.')} onDelete={removeClass} />)}
        </section>
      )}
      <Notice>{notice}</Notice>
    </AppShell>
  );
}
