import React from 'react';
import './demo.css';

export function DemoBar() {
  return (
    <aside className="demo-bar" aria-label="Demo notice">
      <p><strong>Live demo.</strong> <span>Sample class and student data. Changes stay in this tab.</span></p>
      <nav aria-label="Demo links">
        <a href="/">Exit demo</a>
        <a className="demo-bar-primary" href="/index.html">Sign in</a>
      </nav>
    </aside>
  );
}
