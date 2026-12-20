// Small solid icons. Decorative: visible text or an aria-label names the control.
import { PATHS } from '../lib/icons.js';

export default function Icon({ name }) {
  return <b className="ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path fillRule="evenodd" d={PATHS[name]} /></svg></b>;
}
