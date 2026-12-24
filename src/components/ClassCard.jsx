import React from 'react';
import { createPortal } from 'react-dom';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CLASS_COLORS, classColorName, formatSchedule } from '../data/classes.js';
import { createClassInvitationUrl } from '../data/invitation.js';
import { Icon } from './Icon.jsx';
import { ModalDialog } from './ModalDialog.jsx';

async function copyText(value, successMessage, onNotice) {
  try {
    await navigator.clipboard.writeText(value);
    onNotice(successMessage);
  } catch (error) {
    console.error('Unable to copy class information.', error);
    onNotice('Copy failed. Check clipboard permissions and try again.');
  }
}

export function ClassCard({ item, archived = false, isDeleting = false, onColor, onArchive, onEdit, onRestore, onDelete, onNotice }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const menuRef = useRef(null);
  const deleteDialogId = useId().replace(/:/g, '');

  useLayoutEffect(() => {
    if (!menuOpen) {
      setMenuPosition(null);
      return undefined;
    }

    function positionMenu() {
      const button = menuButtonRef.current;
      const menu = menuRef.current;
      if (!button || !menu) return;

      const buttonRect = button.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const margin = 8;
      const roomAbove = buttonRect.top - margin;
      const roomBelow = window.innerHeight - buttonRect.bottom - margin;
      const availableHeight = Math.max(roomAbove, roomBelow);
      const maxHeight = Math.min(window.innerHeight - margin * 2, availableHeight);
      const renderedHeight = Math.min(menu.scrollHeight, maxHeight);
      const openAbove = roomBelow < menu.scrollHeight && roomAbove > roomBelow;
      const top = openAbove
        ? Math.max(margin, buttonRect.top - renderedHeight - 6)
        : Math.min(
          buttonRect.bottom + 6,
          window.innerHeight - renderedHeight - margin
        );
      const left = Math.max(
        margin,
        Math.min(
          buttonRect.right - menuRect.width,
          window.innerWidth - menuRect.width - margin
        )
      );

      setMenuPosition(current => (
        current?.top === top
        && current?.left === left
        && current?.maxHeight === maxHeight
          ? current
          : { top, left, maxHeight }
      ));
    }

    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [menuOpen]);

  async function copyInvite() {
    let inviteUrl;
    try {
      inviteUrl = createClassInvitationUrl(
        item.code,
        import.meta.env.VITE_PUBLIC_WEBSITE_URL || window.location.origin
      );
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Unable to create the class invite link.');
      setMenuOpen(false);
      return;
    }
    await copyText(`Join ${item.name} (${item.section})\nClass code: ${item.code}\n${inviteUrl}`, 'Class invite copied.', onNotice);
    setMenuOpen(false);
  }

  async function copyCode() {
    await copyText(item.code, 'Class code copied.', onNotice);
    setMenuOpen(false);
  }

  function removeClass() {
    if (isDeleting) return;
    setDeleteConfirmOpen(true);
  }

  async function confirmDeleteClass() {
    if (isDeleting) return;
    if (await onDelete(item.id)) setDeleteConfirmOpen(false);
  }

  return (
    <article className={`class-card managed-class-card class-color-${classColorName(item.color)}`}>
      <div className="class-banner managed-class-banner">
        <span className="class-section" title={item.section}>{item.section}</span>
        {!archived && (
          <div className="class-menu-wrap">
            <button ref={menuButtonRef} className="class-menu-button" type="button" aria-label={`Options for ${item.name}`} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><Icon name="more" size={19} /></button>
            {menuOpen && createPortal(
              <div
                ref={menuRef}
                className="class-menu"
                style={{
                  top: menuPosition?.top ?? 8,
                  left: menuPosition?.left ?? 8,
                  maxHeight: menuPosition?.maxHeight ?? 'calc(100dvh - 16px)'
                }}
              >
                <button type="button" onClick={() => { onEdit(item); setMenuOpen(false); }}><Icon name="edit" />Edit class</button>
                <button type="button" onClick={copyInvite}><Icon name="copy" />Copy class invite</button>
                <button type="button" onClick={copyCode}><Icon name="tag" />Copy class code</button>
                <span className="color-menu-title">Card color</span>
                <div className="class-color-swatches">
                  {CLASS_COLORS.map(color => (
                    <button
                      key={color.value}
                      className={`class-color-swatch class-color-${color.value}`}
                      type="button"
                      aria-label={`${color.name} card color`}
                      aria-pressed={item.color === color.rgba}
                      title={color.name}
                      onClick={() => {
                        onColor(item.id, color.rgba);
                        setMenuOpen(false);
                      }}
                    />
                  ))}
                </div>
                <button className="menu-danger" type="button" onClick={() => { onArchive(item.id); setMenuOpen(false); }}><Icon name="archive" />Archive</button>
              </div>,
              document.body
            )}
          </div>
        )}
      </div>
      <div className="card-body">
        <h2>{item.name}</h2>
        <p className="muted class-room"><Icon name="room" />{item.room || 'Room not specified'}</p>
        <div className="class-schedule">
          <Icon name="calendar" className="schedule-icon" />
          <p className="muted">
            {formatSchedule(item.schedule).split('  /  ').map(meeting => <span key={meeting}>{meeting}</span>)}
          </p>
        </div>
        <div className="card-footer">
          {archived ? (
            <>
              <button className="text-link class-text-button" type="button" onClick={() => onRestore(item.id)}>Restore class</button>
              <button className="text-link class-text-button menu-danger" type="button" onClick={removeClass} disabled={isDeleting} aria-busy={isDeleting}>
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </>
          ) : (
            <>
              <span className="muted card-meta"><Icon name="tag" />{`Class code · ${item.code}`}</span>
              <a className="text-link class-open-link" href={`class-detail.html?id=${encodeURIComponent(item.id)}`}>Open class <Icon name="arrow" size={14} /></a>
            </>
          )}
        </div>
      </div>
      {archived && <ModalDialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        className="dialog delete-class-dialog"
        labelledBy={`${deleteDialogId}-title`}
        describedBy={`${deleteDialogId}-description`}
      >
        <div className="dialog-head">
          <div>
            <h2 id={`${deleteDialogId}-title`}>Delete archived class?</h2>
            <p className="muted" id={`${deleteDialogId}-description`}>
              Are you sure you want to permanently delete "{item.name}"? This will also delete its enrollments and attendance records. This action cannot be undone.
            </p>
          </div>
        </div>
        <div className="dialog-actions">
          <button className="btn btn-outline" type="button" onClick={() => setDeleteConfirmOpen(false)} disabled={isDeleting}>Cancel</button>
          <button className="btn btn-danger" type="button" onClick={confirmDeleteClass} disabled={isDeleting} aria-busy={isDeleting}>
            {isDeleting ? 'Deleting...' : 'Delete permanently'}
          </button>
        </div>
      </ModalDialog>}
    </article>
  );
}
