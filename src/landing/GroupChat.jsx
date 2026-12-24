import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { moves } from './roster.js';

const opening = [
  { from: 'Marco', text: 'still in bed. can someone sign for me' },
  { from: 'Bianca', text: 'there’s no sheet anymore' }
];

function messagesFor(move) {
  const phone = move.accepted || move.id === 'photo' ? 'Marco' : move.id === 'twice' ? 'Carlo' : 'the friend';
  return [
    ...move.chat.map(([from, text, photo]) => ({ from, text, photo: Boolean(photo) })),
    { result: move.result, accepted: Boolean(move.accepted), phone },
    { from: move.after[0], text: move.after[1] }
  ];
}

export function GroupChat() {
  const [messages, setMessages] = useState(opening);
  const [queue, setQueue] = useState([]);
  const [used, setUsed] = useState([]);
  const logRef = useRef(null);

  useEffect(() => {
    if (!queue.length) return undefined;
    const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      setMessages(current => [...current, queue[0]]);
      setQueue(current => current.slice(1));
    }, quick ? 0 : 750);
    return () => window.clearTimeout(timer);
  }, [queue]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages]);

  function play(move) {
    setUsed(current => [...current, move.id]);
    setQueue(messagesFor(move));
  }

  function restart() {
    setQueue([]);
    setUsed([]);
    setMessages(opening);
  }

  const attended = used.includes('attend');
  const remaining = moves.filter(move => !used.includes(move.id));
  return (
    <section className="chat-section" aria-labelledby="chat-title">
      <div className="chat-brief">
        <h2 id="chat-title">You’re Marco. Class started ten minutes ago.</h2>
        <p>The replies in the boxes are the real messages Attendo shows students.</p>
        <div className="chat-moves">
          {!attended && remaining.map(move => (
            <button key={move.id} type="button" disabled={queue.length > 0} onClick={() => play(move)}>{move.label}</button>
          ))}
          {attended && !queue.length && <button type="button" onClick={restart}>Oversleep again</button>}
        </div>
      </div>
      <div className="chat">
        <p className="chat-name">BSIT 3-A (no sir)</p>
        <div className="chat-log" ref={logRef} role="log" aria-label="Group chat" tabIndex="0">
          {messages.map((message, index) => message.result ? (
            <div key={index} className={`chat-result${message.accepted ? ' is-accepted' : ''}`}>
              <small>Attendo, on {message.phone === 'the friend' ? 'the friend’s' : `${message.phone}’s`} phone</small>
              {message.result}
            </div>
          ) : (
            <div key={index} className={`chat-line${message.from === 'Marco' ? ' is-me' : ''}`}>
              {messages[index - 1]?.from !== message.from && <small>{message.from}</small>}
              {message.photo && <span className="chat-photo"><QRCodeSVG value="attendo-expired-sample" size={120} bgColor="transparent" title="Photo of an old attendance code" /></span>}
              <span>{message.text}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
