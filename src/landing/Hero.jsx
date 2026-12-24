import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import logoUrl from '../../assets/images/attendo-mark.webp';
import { DEMO_HOME } from '../demo/demoMode.js';
import { ABSENTEE, roster } from './roster.js';

const CODE_SECONDS = 30;
const TEAR_DISTANCE = 110;
const present = roster.filter(student => student.name !== ABSENTEE);

function newCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), value => value.toString(36)).join('');
}

// Red-pen loop drawn around a signature.
function PenLoop() {
  return (
    <svg className="pen-loop" viewBox="0 0 220 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M30 14C74-2 176 0 205 20c22 18-24 36-96 36C44 56 2 46 8 27 13 12 66 5 118 7" />
    </svg>
  );
}

function Sheet({ torn, onTear }) {
  const sheetRef = useRef(null);
  const dragRef = useRef(null);

  function setPull(distance) {
    sheetRef.current?.style.setProperty('--pull', String(distance));
  }

  function onPointerDown(event) {
    dragRef.current = { y: event.clientY, moved: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    if (!dragRef.current) return;
    const moved = Math.max(0, event.clientY - dragRef.current.y);
    dragRef.current.moved = moved;
    setPull(Math.min(moved, TEAR_DISTANCE * 1.6));
  }

  function endDrag() {
    const moved = dragRef.current?.moved ?? 0;
    dragRef.current = null;
    if (moved > TEAR_DISTANCE) onTear();
    setPull(0);
  }

  return (
    <div className={`sheet${torn ? ' is-torn' : ''}`} ref={sheetRef} inert={torn}>
      <h1>Somebody signed for Marco again.</h1>
      <ol className="signatures" aria-label="Attendance sheet for BSIT 3-A">
        {roster.map(student => (
          <li key={student.name} className={`hand-${student.hand}`}>
            <span>{student.name}{student.caught && <PenLoop />}</span>
          </li>
        ))}
        <li className="pen-note" aria-label="Note in red pen: same handwriting?">same handwriting?</li>
      </ol>
      <div className="sheet-pitch">
        <p>Attendo replaces the attendance sheet that gets passed around class. Students scan a code on the classroom screen, and the code changes every 30 seconds.</p>
        <a className="ink-button" href={DEMO_HOME}>Try it as the instructor</a>
      </div>
      <button
        className="tear-tab"
        type="button"
        onClick={onTear}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >Tear this sheet off</button>
    </div>
  );
}

function Room({ open, onReset, headingRef }) {
  const [tick, setTick] = useState(0);
  const [code, setCode] = useState(newCode);

  useEffect(() => {
    if (!open) return undefined;
    setTick(0);
    setCode(newCode());
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setTick(value => value + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  const cycle = Math.floor(tick / CODE_SECONDS);
  useEffect(() => {
    if (cycle > 0) setCode(newCode());
  }, [cycle]);

  const arrived = Math.min(present.length, Math.max(0, tick - 1));
  return (
    <div className="room" inert={!open}>
      <div className="room-screen">
        <QRCodeSVG key={code} value={`${window.location.origin}${DEMO_HOME}?from=${code}`} size={480} marginSize={2} title="QR code that opens the Attendo demo" />
        <p>New code in <b>{CODE_SECONDS - (tick % CODE_SECONDS)}</b> seconds</p>
      </div>
      <div className="room-side">
        <h2 ref={headingRef} tabIndex="-1">Now Marco has to show up.</h2>
        <ul className="arrivals" aria-label="Check-ins">
          {roster.map(student => {
            const order = present.indexOf(student);
            const here = order >= 0 && order < arrived;
            return (
              <li key={student.name} className={here ? 'is-here' : undefined}>
                <span>{student.name}</span>
                <span>{here ? `8:0${1 + Math.floor(order / 3)} AM` : order < 0 && arrived === present.length ? 'absent' : ''}</span>
              </li>
            );
          })}
        </ul>
        <p className="room-actions">
          <a className="ink-button" href={DEMO_HOME}>Try it as the instructor</a>
          <button type="button" className="plain-button" onClick={onReset}>Bring back the paper</button>
        </p>
      </div>
    </div>
  );
}

export function Hero() {
  const [torn, setTorn] = useState(false);
  const headingRef = useRef(null);

  function tear() {
    setTorn(true);
    window.scrollTo({ top: 0, behavior: 'instant' });
    // The torn sheet becomes inert, so keyboard focus moves to what it revealed.
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }

  function reset() {
    setTorn(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return (
    <section className={`hero${torn ? ' is-open' : ''}`}>
      <header className="masthead">
        <a className="masthead-brand" href="/"><img src={logoUrl} alt="" width="40" height="40" />Attendo</a>
        <nav aria-label="Main">
          <a href="/student.html">Students</a>
          <a href="/dashboard.html">Sign in</a>
        </nav>
      </header>
      <Room open={torn} onReset={reset} headingRef={headingRef} />
      <Sheet torn={torn} onTear={tear} />
    </section>
  );
}
