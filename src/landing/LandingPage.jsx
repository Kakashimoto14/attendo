import React, { useEffect } from 'react';
import dashboardShot from '../../assets/images/tour-dashboard.webp';
import sessionShot from '../../assets/images/tour-session.webp';
import { DEMO_HOME } from '../demo/demoMode.js';
import { GroupChat } from './GroupChat.jsx';
import { Hero } from './Hero.jsx';
import { report, reportDates } from './roster.js';
import './landing.css';

const repositoryUrl = 'https://github.com/Kakashimoto14/attendo';

function count(marks, mark) {
  return [...marks].filter(value => value === mark).length;
}

function Report() {
  return (
    <div className="report-scroll" role="region" aria-label="Sample Excel report" tabIndex="0">
      <table className="report">
        <thead>
          <tr>
            <th scope="col">Student Number</th>
            <th scope="col">Full Name</th>
            {reportDates.map(date => <th scope="col" key={date}>{date}</th>)}
            <th scope="col">Present</th>
            <th scope="col">Absent</th>
          </tr>
        </thead>
        <tbody>
          {report.map(([number, name, marks]) => (
            <tr key={number}>
              <td>{number}</td>
              <th scope="row">{name}</th>
              {[...marks].map((mark, index) => <td key={reportDates[index]} className={`mark-${mark}`}>{mark}</td>)}
              <td>{count(marks, 'P')}</td>
              <td>{count(marks, 'A')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LandingPage() {
  useEffect(() => {
    document.documentElement.classList.add('landing-root');
    return () => document.documentElement.classList.remove('landing-root');
  }, []);

  return (
    <div className="landing">
      <a className="landing-skip" href="#main">Skip to content</a>
      <main id="main" tabIndex="-1">
        <Hero />
        <GroupChat />
        <section className="teacher" aria-labelledby="teacher-title">
          <h2 id="teacher-title">Meanwhile, at the teacher’s table</h2>
          <figure className="shot shot-session">
            <img src={sessionShot} alt="A live attendance session: the QR code, how many students have checked in, and the latest names" width="1600" height="1000" loading="lazy" />
            <figcaption>Names appear as students scan. End the session and everyone else is marked absent.</figcaption>
          </figure>
          <figure className="shot shot-dashboard">
            <img src={dashboardShot} alt="The instructor dashboard with today’s classes at the top" width="1600" height="1000" loading="lazy" />
            <figcaption>The day’s classes are at the top, with the room and the time.</figcaption>
          </figure>
        </section>
        <section className="record" aria-labelledby="record-title">
          <h2 id="record-title">By midterms, Marco has a problem.</h2>
          <Report />
          <p>Export any classes and dates to Excel. If a phone died or someone was marked absent by mistake, the instructor can correct it, and the entry is labeled as corrected.</p>
        </section>
        <section className="pad-back" aria-labelledby="end-title">
          <h2 id="end-title">Go take attendance.</h2>
          <p>The demo is the real instructor app with a made-up class. You don’t need an account.</p>
          <a className="ink-button" href={DEMO_HOME}>Try it as the instructor</a>
          <footer>
            <p>Attendo is a capstone project for Colegio de Montalban. The websites are built in React, the Android app in Flutter, and the server in Python with FastAPI and Firestore. No real Marcos were marked absent.</p>
            <nav aria-label="Footer">
              <a href="/dashboard.html">Instructor sign in</a>
              <a href="/student.html">Student portal</a>
              <a href={repositoryUrl}>Source code</a>
            </nav>
          </footer>
        </section>
      </main>
    </div>
  );
}
