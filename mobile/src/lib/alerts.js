// New-episode alerts on the phone, as the website's phone app plans them (src/lib/native.js), with expo-notifications.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export const alertsAvailable = async () => Platform.OS !== 'web';

/** Replaces the planned episode notifications. Returns 'ok', 'denied' or 'unavailable'. */
export async function scheduleEpisodeAlerts(plan, { ask = false } = {}) {
  if (!(await alertsAvailable())) return 'unavailable';
  let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (!granted && ask && canAskAgain) ({ granted } = await Notifications.requestPermissionsAsync());
  if (!granted) return 'denied';
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('episodes', { name: 'New episodes', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const p of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: String(p.id),
      content: { title: p.title, body: p.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at), channelId: 'episodes' },
    });
  }
  return 'ok';
}
