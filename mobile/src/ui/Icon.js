import Svg, { Path } from 'react-native-svg';
import { PATHS } from '../../../src/lib/icons.js';

/** The website's icons. Decorative: the control around it carries the label. */
export default function Icon({ name, size = 18, color = '#fff' }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}><Path d={PATHS[name]} fill={color} fillRule="evenodd" /></Svg>;
}
