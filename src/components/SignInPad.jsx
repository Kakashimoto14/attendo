import React from 'react';

// The paper sheet Attendo replaces, used beside the sign-in forms.
export function SignInPad({ note, action }) {
  return (
    <div className="sign-in-pad">
      <h2>{note}</h2>
      <ol aria-hidden="true">
        <li>Andrei Cruz</li>
        <li>Bianca Ramos</li>
        <li>Carlo Abad</li>
        <li>Marco Dizon</li>
      </ol>
      {action}
    </div>
  );
}
