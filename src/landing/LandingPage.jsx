import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import logoUrl from '../../assets/images/attendo-mark.webp';
import dashboardShot from '../../assets/images/tour-dashboard.webp';
import sessionShot from '../../assets/images/tour-session.webp';
import recordsShot from '../../assets/images/tour-records.webp';
import { DEMO_HOME } from '../demo/demoMode.js';
import { CODE_SECONDS, SEAT_COUNT, useClassroom } from './useClassroom.js';
import './landing.css';

const repositoryUrl = 'https://github.com/Kakashimoto14/attendo';

// The messages are the ones the student portal shows for each server response.
const attempts = [
  {
    id: 'live',
    action: 'Scan the code on the screen',
    accepted: true,
    message: 'Attendance recorded: Present.',
    reason: 'The code is current, the session is open, and the student is enrolled. The server saves one record with its own timestamp.'
  },
  {
    id: 'screenshot',
    action: 'Use a screenshot from a minute ago',
    message: 'This QR code is invalid or has expired. Scan the code currently shown by your instructor.',
    reason: 'Each code lasts 30 seconds. Issuing the next one also deletes the last one from the server.'
  },
  {
    id: 'twice',
    action: 'Scan a second time',
    message: 'Your attendance for this session is already recorded.',
    reason: 'There can be only one record per student per session, so a repeat scan changes nothing.'
  },
  {
    id: 'outsider',
    action: 'Scan for a class you never joined',
    message: 'You are not enrolled in this class.',
    reason: 'The server checks the class list on every scan. A valid code alone is not enough.'
  }
];

const tour = [
  {
    id: 'plan',
    label: 'Before class',
    title: 'See today’s classes first',
    text: 'The dashboard opens on what is scheduled today, with the room, the time, and a button to take attendance. Students join each class with a code or a link.',
    image: dashboardShot,
    alt: 'Attendo dashboard with today’s classes and a card for each section'
  },
  {
    id: 'run',
    label: 'During class',
    title: 'Watch the count climb',
    text: 'Start a session and put the code on the projector. The count and the latest names update as students scan.',
    image: sessionShot,
    alt: 'A live attendance session with the QR code, a count of students checked in, and the latest names'
  },
  {
    id: 'keep',
    label: 'After class',
    title: 'Close the session, keep the record',
    text: 'Ending a session marks everyone else absent. Correct a mistake with a visible label, or export selected classes and dates to Excel.',
    image: recordsShot,
    alt: 'The attendance log listing past sessions with present and absent totals'
  }
];

const stack = [
  ['Instructor and student sites', 'React 19 and Vite, installable on phone and desktop'],
  ['Android student app', 'Flutter, with push alerts when a session starts'],
  ['Server', 'Python and FastAPI, checking identity, role, and ownership on instructor requests'],
  ['Accounts and data', 'Firebase Authentication and Cloud Firestore']
];

function Classroom() {
  const { seats, seconds, code, running, setRunning, toggleSeat } = useClassroom();
  const demoUrl = `${window.location.origin}${DEMO_HOME}?from=${code}`;
  return (
    <div className="lp-room">
      <div className="lp-screen">
        <div className="lp-code" key={code}>
          <QRCodeSVG value={demoUrl} size={320} marginSize={2} title="QR code that opens the Attendo demo" />
        </div>
        <div className="lp-screen-side">
          <p className="lp-count"><strong>{seats.size}</strong><span>of {SEAT_COUNT} checked in</span></p>
          <div className="lp-timer">
            <span>New code in {seconds}s</span>
            <span className="lp-timer-track" aria-hidden="true"><i style={{ transform: `scaleX(${seconds / CODE_SECONDS})` }} /></span>
          </div>
          <p className="lp-scan-hint">Scan it with your phone. It opens the demo.</p>
          <button className="lp-pause" type="button" onClick={() => setRunning(value => !value)}>{running ? 'Pause' : 'Play'}</button>
        </div>
      </div>
      <div className="lp-seats" role="group" aria-label="Sample classroom. Select a seat to check a student in or out.">
        {Array.from({ length: SEAT_COUNT }, (_, seat) => (
          <button
            key={seat}
            type="button"
            className="lp-seat"
            aria-label={`Seat ${seat + 1}`}
            aria-pressed={seats.has(seat)}
            onClick={() => toggleSeat(seat)}
          />
        ))}
      </div>
    </div>
  );
}

function Attempts() {
  const [selected, setSelected] = useState(attempts[0]);
  return (
    <section className="lp-section lp-attempts" id="checks" aria-labelledby="checks-title">
      <div>
        <h2 id="checks-title">Go on, try to cheat it.</h2>
        <p className="lp-lead">Pick a move and see what the student’s phone says.</p>
        <div className="lp-moves" role="group" aria-label="Check-in attempts">
          {attempts.map(attempt => (
            <button key={attempt.id} type="button" aria-pressed={selected === attempt} onClick={() => setSelected(attempt)}>
              {attempt.action}
            </button>
          ))}
        </div>
      </div>
      <div className={`lp-phone${selected.accepted ? ' is-accepted' : ''}`} aria-live="polite">
        <div className="lp-phone-screen" key={selected.id}>
          <p className="lp-phone-class">BSIT 3-A<strong>Systems Integration and Architecture</strong></p>
          <svg viewBox="0 0 64 64" aria-hidden="true"><path d={selected.accepted ? 'M14 34l12 12 24-28' : 'M18 18l28 28M46 18L18 46'} /></svg>
          <p className="lp-phone-message">{selected.message}</p>
          <p className="lp-phone-reason">{selected.reason}</p>
        </div>
      </div>
    </section>
  );
}

function Tour() {
  const [index, setIndex] = useState(0);
  const tabsRef = useRef([]);
  const stop = tour[index];

  function onKeyDown(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + tour.length) % tour.length;
    setIndex(next);
    tabsRef.current[next]?.focus();
  }

  return (
    <section className="lp-section" id="tour" aria-labelledby="tour-title">
      <h2 id="tour-title">One class, start to finish</h2>
      <div className="lp-tabs" role="tablist" aria-label="Product tour" onKeyDown={onKeyDown}>
        {tour.map((item, itemIndex) => (
          <button
            key={item.id}
            ref={element => { tabsRef.current[itemIndex] = element; }}
            type="button"
            role="tab"
            id={`tour-${item.id}`}
            aria-controls="tour-panel"
            aria-selected={index === itemIndex}
            tabIndex={index === itemIndex ? 0 : -1}
            onClick={() => setIndex(itemIndex)}
          >{item.label}</button>
        ))}
      </div>
      <div className="lp-tour-panel" role="tabpanel" id="tour-panel" aria-labelledby={`tour-${stop.id}`}>
        <div className="lp-tour-text" key={stop.id}>
          <h3>{stop.title}</h3>
          <p>{stop.text}</p>
        </div>
        <img key={stop.image} src={stop.image} alt={stop.alt} width="1600" height="1000" loading="lazy" />
      </div>
    </section>
  );
}

export default function LandingPage() {
  useEffect(() => {
    document.documentElement.classList.add('lp-root');
    return () => document.documentElement.classList.remove('lp-root');
  }, []);

  return (
    <div className="lp">
      <a className="lp-skip" href="#main">Skip to content</a>
      <header className="lp-header">
        <a className="lp-brand" href="/"><img src={logoUrl} alt="" width="44" height="44" />Attendo</a>
        <nav aria-label="Main">
          <a className="lp-nav-section" href="#checks">Security</a>
          <a className="lp-nav-section" href="#tour">Tour</a>
          <a className="lp-nav-section" href="/student.html">Students</a>
          <a className="lp-button lp-button-quiet" href="/dashboard.html">Sign in</a>
        </nav>
      </header>
      <main id="main" tabIndex="-1">
        <section className="lp-hero">
          <div className="lp-hero-text">
            <h1>Roll call in one scan.</h1>
            <p>Put a QR code on the classroom screen. It changes every 30 seconds, students scan it with their phones, and the attendance record writes itself.</p>
            <div className="lp-actions">
              <a className="lp-button" href={DEMO_HOME}>Try the live demo</a>
              <span>No account needed. Runs on sample data.</span>
            </div>
          </div>
          <Classroom />
        </section>
        <Attempts />
        <Tour />
        <section className="lp-section lp-stack" aria-labelledby="stack-title">
          <h2 id="stack-title">What it runs on</h2>
          <dl>
            {stack.map(([name, detail]) => <div key={name}><dt>{name}</dt><dd>{detail}</dd></div>)}
          </dl>
        </section>
        <section className="lp-close" aria-labelledby="close-title">
          <h2 id="close-title">Take attendance for a class that doesn’t exist.</h2>
          <p>The demo is the real instructor app with sample students. Start a session and watch them arrive.</p>
          <a className="lp-button" href={DEMO_HOME}>Try the live demo</a>
        </section>
      </main>
      <footer className="lp-footer">
        <p>Attendo is a capstone project for Colegio de Montalban.</p>
        <nav aria-label="Footer">
          <a href="/dashboard.html">Instructor sign in</a>
          <a href="/student.html">Student portal</a>
          <a href={repositoryUrl}>Source code</a>
        </nav>
      </footer>
    </div>
  );
}
