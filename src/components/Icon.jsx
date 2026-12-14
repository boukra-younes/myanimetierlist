// Small solid icons for the navigation bar. Decorative: the text next to them names the button.
const PATHS = {
  editor: 'M3 4h4v4H3zM9 4h12v4H9zM3 10h4v4H3zM9 10h9v4H9zM3 16h4v4H3zM9 16h6v4H9z',
  library: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
  stats: 'M4 11h4v10H4zM10 3h4v18h-4zM16 14h4v7h-4z',
  foryou: 'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',
  seasonal: 'M5 4h2V2h2v2h6V2h2v2h2a2 2 0 012 2v13a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zm0 6v9h14v-9z',
  play: 'M7 4l13 8-13 8z',
  lists: 'M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z',
  discover: 'M10 3a7 7 0 015.6 11.2l5.1 5.1-1.8 1.8-5.1-5.1A7 7 0 1110 3zm0 2.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9z',
  keys: 'M3 6h18a1 1 0 011 1v10a1 1 0 01-1 1H3a1 1 0 01-1-1V7a1 1 0 011-1zm2 3v2h2V9zm4 0v2h2V9zm4 0v2h2V9zm4 0v2h2V9zM7 13.5v2h10v-2z',
};

export default function Icon({ name }) {
  return <b aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path fillRule="evenodd" d={PATHS[name]} /></svg></b>;
}
