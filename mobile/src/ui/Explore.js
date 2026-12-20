// Explore: Discover, Seasonal and For you, as the website's browse pages, behind one switch.
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Segmented } from './charts';
import Discover from './Discover';
import Seasonal from './Seasonal';
import ForYou from './ForYou';
import { useTheme } from '../theme';

const VIEWS = { discover: Discover, seasonal: Seasonal, foryou: ForYou };

export default function Explore() {
  const t = useTheme();
  const [view, setView] = useState('discover');
  const Screen = VIEWS[view];
  const header = (
    <View style={{ marginBottom: 4 }}>
      <Segmented label="Explore" value={view} onChange={setView} options={[['discover', 'Discover'], ['seasonal', 'Seasonal'], ['foryou', 'For you']]} />
    </View>
  );
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.bg }}><Screen header={header} /></SafeAreaView>;
}
