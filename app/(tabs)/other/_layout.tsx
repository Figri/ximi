import { Stack } from 'expo-router';
import { useAppearance } from '../../../components/shell/Appearance';

// 直接跳到某个子页面时，底下也垫着列表页：返回回列表，不会一下子跳出「其他」
export const unstable_settings = { initialRouteName: 'index' };

export default function OtherLayout() {
  const colors = useAppearance();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: "我的", headerShown: false }} />
      <Stack.Screen name="today" options={{ title: '今日' }} />
      <Stack.Screen name="habits" options={{ title: '习惯' }} />
      <Stack.Screen name="time" options={{ title: '时间' }} />
      <Stack.Screen name="chat" options={{ headerShown: false }} />
      <Stack.Screen name="transcribe" options={{ headerShown: false }} />
      <Stack.Screen name="schedule" options={{ title: '日程' }} />
      {/* 这三页自己带标题和返回（components/common/PageTitle），不用系统标题栏 */}
      <Stack.Screen name="review" options={{ headerShown: false }} />
      <Stack.Screen name="cats" options={{ headerShown: false }} />
      <Stack.Screen name="body" options={{ headerShown: false }} />
    </Stack>
  );
}
