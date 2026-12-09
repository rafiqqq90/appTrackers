import './global.css';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, View } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type Theme,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Pacifico_400Regular, useFonts } from '@expo-google-fonts/pacifico';
import { RootTabs } from './src/navigation/RootTabs';
import { useAppStore } from './src/store/useAppStore';
import { useModalBackdropStore } from './src/theme/useModalBackdrop';
import { initializeTheme, useThemeColors } from './src/theme/useTheme';

initializeTheme();

export default function App() {
  useFonts({ Pacifico_400Regular });
  const isReady = useAppStore((s) => s.isReady);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const startNetworkListener = useAppStore((s) => s.startNetworkListener);
  const initCloudAuth = useAppStore((s) => s.initCloudAuth);
  const modalOpenCount = useModalBackdropStore((s) => s.openCount);
  const { isDark, colors } = useThemeColors();

  // Threads / iOS style Background Scale-Down animation when any Bottom Sheet is open
  const bgScale = useRef(new Animated.Value(1)).current;
  const bgTranslateY = useRef(new Animated.Value(0)).current;
  const bgOpacity = useRef(new Animated.Value(1)).current;
  const hasOpenSheet = modalOpenCount > 0;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(bgScale, {
        toValue: hasOpenSheet ? 0.935 : 1,
        damping: 22,
        stiffness: 200,
        mass: 0.85,
        useNativeDriver: true,
      }),
      Animated.spring(bgTranslateY, {
        toValue: hasOpenSheet ? 10 : 0,
        damping: 22,
        stiffness: 200,
        mass: 0.85,
        useNativeDriver: true,
      }),
      Animated.timing(bgOpacity, {
        toValue: hasOpenSheet ? 0.86 : 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [hasOpenSheet, bgScale, bgTranslateY, bgOpacity]);

  useEffect(() => {
    bootstrap();
    const unsubscribeNet = startNetworkListener();
    const unsubscribeCloud = initCloudAuth();
    return () => {
      unsubscribeNet();
      unsubscribeCloud();
    };
  }, [bootstrap, startNetworkListener, initCloudAuth]);

  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme: Theme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.card,
      border: colors.border,
      text: colors.text,
    },
  };

  if (!isReady) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F7F7F8] dark:bg-[#0A0A0B]">
        <ActivityIndicator size="small" color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <View className="flex-1 bg-black">
        <Animated.View
          style={{
            flex: 1,
            overflow: 'hidden',
            borderRadius: hasOpenSheet ? 20 : 0,
            opacity: bgOpacity,
            transform: [{ scale: bgScale }, { translateY: bgTranslateY }],
          }}
        >
          <NavigationContainer theme={navigationTheme}>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            <RootTabs />
          </NavigationContainer>
        </Animated.View>
      </View>
    </SafeAreaProvider>
  );
}
