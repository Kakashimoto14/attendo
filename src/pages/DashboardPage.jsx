import React from 'react';
import { useState } from 'react';
import { AppShell, ErrorPanel, Notice, PageHeading } from '../components/AppShell.jsx';
import { ClassCard } from '../components/ClassCard.jsx';
import { CreateClassDialog } from '../components/CreateClassDialog.jsx';
import { Icon } from '../components/Icon.jsx';
import { TodayPanel } from '../components/TodayPanel.jsx';
import { ClassCardsSkeleton } from '../components/PageSkeleton.jsx';
import { useClasses } from '../hooks/useClasses.jsx';
import { useNotice } from '../hooks/useNotice.jsx';

export function DashboardPage() {
  const {
    classes,
    createClass: createClassRequest,
    updateClass: updateClassRequest,
    isLoading,
    error,
    refreshClasses
  } = useClasses();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingClass, setEditingClass] = useState(null);
  const [notice, setNotice] = useNotice();
  const activeClasses = classes.filter(item => !item.archived);
  const isInitialLoading = isLoading && classes.length === 0;
  const isEmpty = !isInitialLoading && !error && activeClasses.length === 0;

  async function updateClass(id, changes, successMessage) {
    try {
      await updateClassRequest(id, changes);
      setNotice(successMessage);
    } catch {
      return false;
    }
    return true;
  }

  async function createClass(item) {
    const createdClass = await createClassRequest(item);
    setNotice('Class created.');
    return createdClass;
  }

  async function saveClass(item) {
    if (editingClass) {
      return updateClass(editingClass.id, item, 'Class updated.');
    }
    return createClass(item);
  }

  function closeClassDialog() {
    setDialogOpen(false);
    setEditingClass(null);
  }

  return (
    <AppShell activePage="dashboard">
      <PageHeading eyebrow="INSTRUCTOR WORKSPACE" title="My Classes" description="Manage your class sections and attendance sessions.">
        <button className="btn btn-primary" type="button" onClick={() => setDialogOpen(true)} disabled={isInitialLoading}><Icon name="plus" size={17} />Create class</button>
      </PageHeading>
      <ErrorPanel onRetry={() => refreshClasses(true)}>{error}</ErrorPanel>
      {!isInitialLoading && <TodayPanel classes={activeClasses} />}
      {isInitialLoading
        ? <ClassCardsSkeleton label="Loading your classes" />
        : <section className={`class-grid${isEmpty ? ' is-empty' : ''}`} aria-live="polite">
          {activeClasses.length === 0 && !error
            ? <p className="empty-inline dashboard-empty-message">No classes yet. Create a class to get started.</p>
            : activeClasses.map(item => (
              <ClassCard
                key={item.id}
                item={item}
                onNotice={setNotice}
                onColor={(id, color) => updateClass(id, { color }, 'Card color applied.')}
                onArchive={id => updateClass(id, { archived: true }, 'Class moved to Archived Classes.')}
                onEdit={classToEdit => { setEditingClass(classToEdit); setDialogOpen(true); }}
                onDelete={() => {}}
              />
            ))}
          <article className="class-card add-card"><div className="add-symbol"><Icon name="plus" size={23} /></div><h2>Create another class</h2><p className="muted">Set up a class section and invite students.</p><button className="btn btn-outline" type="button" onClick={() => setDialogOpen(true)} disabled={isInitialLoading}><Icon name="plus" size={15} />Create class</button></article>
        </section>}
      <p className="class-storage-note">Your classes are saved to your instructor account.</p>
      <Notice>{notice}</Notice>
      <CreateClassDialog
        open={dialogOpen}
        onClose={closeClassDialog}
        onSave={saveClass}
        classItem={editingClass}
      />
    </AppShell>
  );
}
