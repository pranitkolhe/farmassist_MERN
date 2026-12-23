import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../src/theme/colors';

/** Bottom tabs — same five as the website's Footer.tsx. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.greenMid,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { paddingBottom: 6, paddingTop: 6, height: 62 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={size} color={focused ? colors.greenMid : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="add-crop"
        options={{
          title: 'My Crops',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? 'leaf' : 'leaf-outline'} size={size} color={focused ? colors.greenMid : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="market-price"
        options={{
          title: 'Market',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? 'trending-up' : 'trending-up-outline'} size={size} color={focused ? colors.greenMid : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? 'people' : 'people-outline'} size={size} color={focused ? colors.greenMid : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={size} color={focused ? colors.greenMid : colors.muted} />
          ),
        }}
      />
    </Tabs>
  );
}
