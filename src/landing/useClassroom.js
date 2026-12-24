import { useCallback, useEffect, useState } from 'react';

export const SEAT_COUNT = 28;
export const CODE_SECONDS = 30;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function newCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), value => value.toString(36)).join('');
}

// Fixed order in which seats fill, spread around the room instead of row by row.
const arrivalOrder = Array.from({ length: SEAT_COUNT }, (_, index) => (index * 11 + 4) % SEAT_COUNT);

function startSession() {
  return { seconds: CODE_SECONDS, code: newCode(), ticks: 0, seats: new Set(arrivalOrder.slice(0, 5)) };
}

// One simulated class session: a code that changes every 30 seconds and seats that fill.
export function useClassroom() {
  const [session, setSession] = useState(startSession);
  const [running, setRunning] = useState(() => !reducedMotion());

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setSession(current => {
        const ticks = current.ticks + 1;
        if (ticks > CODE_SECONDS * 2) return startSession();
        const expired = current.seconds <= 1;
        const next = ticks % 2 === 0 ? arrivalOrder.find(seat => !current.seats.has(seat)) : undefined;
        return {
          ticks,
          seconds: expired ? CODE_SECONDS : current.seconds - 1,
          code: expired ? newCode() : current.code,
          seats: next === undefined ? current.seats : new Set(current.seats).add(next)
        };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const toggleSeat = useCallback(seat => setSession(current => {
    const seats = new Set(current.seats);
    if (!seats.delete(seat)) seats.add(seat);
    return { ...current, seats };
  }), []);

  return { ...session, running, setRunning, toggleSeat };
}
