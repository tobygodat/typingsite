const icons = {
  trophy: <path d="M7 3h10v5c0 4-2 7-5 7s-5-3-5-7V3Zm0 2H3c0 5 2 7 5 7m9-7h4c0 5-2 7-5 7m-4 3v5m-4 1h8"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-9 7h2m3 0h2m-7 3h2"/></>,
  friends: <><circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-8 14-8 14 0m0-15a3.5 3.5 0 0 1 0 7m2 3q4 1 4 5"/></>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
  link: <path d="m9 14 6-6m-4 9-2 2a4.25 4.25 0 0 1-6-6l4-4a4 4 0 0 1 4-1m2-1 2-2a4.25 4.25 0 0 1 6 6l-4 4a4 4 0 0 1-4 1"/>,
  keyboard: <><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15.5h8"/></>,
  training: <path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>,
  progress: <path d="M4 20v-6m5 6V8m6 12V4m5 16V10"/>,
  flag: <path d="M5 21V4c4-5 10 5 15 0v10c-6 5-10-5-15 0"/>,
  command: <path d="M9 9H6a3 3 0 1 1 3-3v12a3 3 0 1 1-3-3h12a3 3 0 1 1-3 3V6a3 3 0 1 1 3 3Z"/>,
  tune: <><path d="M3 6h10m4 0h4M3 12h4m4 0h10M3 18h9m4 0h5"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="14" cy="18" r="2"/></>,
  sound: <path d="M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 6q6 6 0 12"/>,
  clock: <><circle cx="12" cy="13.5" r="8.4"/><path d="M10 2h4m-2 3V3m6.5 4 1.8-1.8M12 13.5l3-3.2"/></>,
  restart: <path d="M3 4v6h6M3.7 10A8.5 8.5 0 1 1 6 18"/>,
  globe: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
  gear: <><path d="M9.6 2h4.8l.5 2.6 2 1.1 2.5-.8 2.4 4-2 1.8v2.6l2 1.8-2.4 4-2.5-.8-2 1.1-.5 2.6H9.6l-.5-2.6-2-1.1-2.5.8-2.4-4 2-1.8v-2.6L2.2 9l2.4-4 2.5.8 2-1.2z"/><circle cx="12" cy="12" r="3.3"/></>,
  words: <path d="M3 19 9 5l6 14M5 14h8m3-5c7-3 5 5 5 10m0-6c-8-1-8 8 0 5"/>,
  quote: <path d="M4 6h6v6l-4 6H3l3-6H4zM15 6h6v6l-4 6h-3l3-6h-2z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>,
};

export function Icon({ name, size = 19 }: { name: keyof typeof icons; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}
