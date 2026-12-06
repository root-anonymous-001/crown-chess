import 'react-native-gesture-handler';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';

import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { LoginScreen } from './src/screens/LoginScreen';
import { OnboardingSkillScreen } from './src/screens/OnboardingSkillScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { TrainingScreen } from './src/screens/TrainingScreen';
import { RecentMatchesScreen } from './src/screens/RecentMatchesScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { AccountScreen } from './src/screens/AccountScreen';
import { MatchScreen } from './src/screens/MatchScreen';
import { AnalysisScreen } from './src/screens/AnalysisScreen';
import { PuzzlesScreen } from './src/screens/PuzzlesScreen';
import { AbhayToast } from './src/components/AbhayToast';
import { LaunchClashSplash } from './src/components/LaunchClashSplash';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function MainTabs() {
  const { palette } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: palette.tabBar,
          borderTopColor: palette.cardBorder,
          height: 62,
          paddingBottom: 7,
          paddingTop: 6,
        },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarLabelStyle: { fontSize: 9.5, fontWeight: '800' },
        tabBarItemStyle: { paddingHorizontal: 2 },
        tabBarIcon: ({ color, size, focused }) => {
          let iconName: any = 'home';
          if (route.name === 'HomeTab') iconName = focused ? 'home' : 'home-outline';
          if (route.name === 'TrainingTab') iconName = focused ? 'school' : 'school-outline';
          if (route.name === 'MatchesTab') iconName = focused ? 'analytics' : 'analytics-outline';
          if (route.name === 'RequestsTab') iconName = focused ? 'notifications' : 'notifications-outline';
          if (route.name === 'ChatTab') iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
          if (route.name === 'AccountTab') iconName = focused ? 'person-circle' : 'person-circle-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: 'Home' }} />
      <Tab.Screen name="TrainingTab" component={TrainingScreen} options={{ title: 'Training' }} />
      <Tab.Screen name="MatchesTab" component={RecentMatchesScreen} options={{ title: 'Matches' }} />
      <Tab.Screen name="RequestsTab" component={NotificationsScreen} options={{ title: 'Requests' }} />
      <Tab.Screen name="ChatTab" component={ChatScreen} options={{ title: 'Chat' }} />
      <Tab.Screen name="AccountTab" component={AccountScreen} options={{ title: 'Account' }} />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { userProfile, loading } = useAuth();
  const { palette, themeMode } = useTheme();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.bg }}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  if (!userProfile) {
    return <LoginScreen />;
  }

  if (!userProfile.onboarded) {
    return <OnboardingSkillScreen />;
  }

  const navTheme = themeMode === 'dark' ? DarkTheme : DefaultTheme;
  const needsPlacement = Boolean(userProfile.pendingPlacementTest);

  return (
    <NavigationContainer
      theme={{
        ...navTheme,
        colors: {
          ...navTheme.colors,
          background: palette.bg,
          card: palette.tabBar,
          text: palette.text,
          border: palette.cardBorder,
          primary: palette.primary,
        },
      }}
    >
      <Stack.Navigator
        initialRouteName={needsPlacement ? 'PlacementTest' : 'MainTabs'}
        screenOptions={{ headerShown: false }}
      >
        {needsPlacement && (
          <Stack.Screen
            name="PlacementTest"
            component={MatchScreen}
            options={{ gestureEnabled: false }}
            initialParams={{
              mode: 'bot',
              timeControl: '5+0',
              category: 'bot',
              botElo: userProfile.pendingPlacementTest?.claimedElo || 700,
              isPlacementTest: true,
            }}
          />
        )}
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen name="Match" component={MatchScreen} />
        <Stack.Screen name="Analysis" component={AnalysisScreen} />
        <Stack.Screen name="Puzzles" component={PuzzlesScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <StatusBar style="auto" />
            <RootNavigator />
            <AbhayToast />
            <LaunchClashSplash />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
