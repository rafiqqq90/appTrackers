import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BookOpen,
  CalendarCheck2,
  Check,
  CheckSquare,
  Cloud,
  Globe,
  Menu,
  Wallet,
} from 'lucide-react-native';
import { FormModal } from '../components/FormModal';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n/useLanguage';
import { DiaryScreen } from '../screens/DiaryScreen';
import { SubscriptionsScreen } from '../screens/SubscriptionsScreen';
import { TasksScreen } from '../screens/TasksScreen';
import { TodayScreen } from '../screens/TodayScreen';
import { useAppStore } from '../store/useAppStore';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

export type RootTabParamList = {
  Today: undefined;
  Tasks: undefined;
  Finance:
    | {
        section?: 'pendapatan' | 'perbelanjaan' | 'hutang' | 'analitik';
        tab?: 'komitmen' | 'perbelanjaan' | 'loan';
        debtTab?: 'memberi' | 'berhutang';
      }
    | undefined;
  Notes: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const BAR_PADDING = 6;
const WIDE_BREAKPOINT = 768;

/**
 * Playful spring bounce + micro-wiggle animation whenever a navbar item is pressed/focused.
 */
function AnimatedNavIcon({
  focused,
  triggerCount,
  children,
}: {
  focused: boolean;
  triggerCount: number;
  children: React.ReactNode;
}) {
  const scale = useRef(new Animated.Value(focused ? 1.04 : 1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const prevFocusedRef = useRef(focused);
  const prevTriggerRef = useRef(triggerCount);

  useEffect(() => {
    const justFocused = focused && !prevFocusedRef.current;
    const retapped = triggerCount !== prevTriggerRef.current;
    prevFocusedRef.current = focused;
    prevTriggerRef.current = triggerCount;

    if (justFocused || retapped) {
      scale.setValue(0.86);
      translateY.setValue(1);
      rotate.setValue(0);

      Animated.parallel([
        Animated.sequence([
          Animated.spring(scale, {
            toValue: 1.24,
            friction: 5,
            tension: 260,
            useNativeDriver: true,
          }),
          Animated.spring(scale, {
            toValue: focused ? 1.05 : 1,
            friction: 6,
            tension: 180,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(translateY, {
            toValue: -3,
            duration: 95,
            useNativeDriver: true,
          }),
          Animated.spring(translateY, {
            toValue: 0,
            friction: 5,
            tension: 180,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(rotate, {
            toValue: -1,
            duration: 65,
            useNativeDriver: true,
          }),
          Animated.timing(rotate, {
            toValue: 1,
            duration: 85,
            useNativeDriver: true,
          }),
          Animated.spring(rotate, {
            toValue: 0,
            friction: 6,
            tension: 200,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    } else if (!focused) {
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 160,
        useNativeDriver: true,
      }).start();
    }
  }, [focused, triggerCount, scale, translateY, rotate]);

  return (
    <Animated.View
      style={{
        transform: [
          { translateY },
          { scale },
          {
            rotate: rotate.interpolate({
              inputRange: [-1, 0, 1],
              outputRange: ['-9deg', '0deg', '7deg'],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Standard clean left sidebar for Tablet & Desktop (width >= 768px)
 * with 3-line Menu icon to collapse/expand. Non-glass solid design.
 */
function SidebarTabBar({
  state,
  descriptors,
  navigation,
  collapsed,
  onToggleCollapse,
}: BottomTabBarProps & {
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const { isDark, colors } = useThemeColors();
  const { language, currentOption, setLanguage, pick } = useLanguage();
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const { isDesktop, iconMd, navIcon } = useResponsive();
  const insets = useSafeAreaInsets();
  const isCloudConnected = useAppStore((s) => s.isCloudConnected);
  const requestOpenBackupModal = useModalBackdropStore(
    (s) => s.requestOpenBackupModal
  );
  const [tapTicks, setTapTicks] = useState<Record<string, number>>({});
  const sidebarWidth = collapsed
    ? isDesktop
      ? 74
      : 68
    : isDesktop
    ? 248
    : 220;

  return (
    <View
      style={{
        width: sidebarWidth,
        paddingTop: Math.max(insets.top, 16),
        paddingBottom: Math.max(insets.bottom, 16),
      }}
      className="h-full bg-white dark:bg-[#101012] border-r border-zinc-200/90 dark:border-[#242428] px-3 justify-between"
    >
      <View>
        {/* Top Row: Brand Title + 3-Line Collapse Button */}
        <View
          className={`flex-row items-center mb-5 ${
            collapsed ? 'justify-center' : 'justify-between px-1.5'
          }`}
        >
          {!collapsed ? (
            <Text
              numberOfLines={1}
              className="text-[16px] lg:text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-[#F4F4F5]"
            >
              appTracker
            </Text>
          ) : null}

          <Pressable
            onPress={onToggleCollapse}
            accessibilityRole="button"
            accessibilityLabel={collapsed ? 'Buka sidebar' : 'Kecilkan sidebar'}
            hitSlop={8}
            className="w-9 h-9 lg:w-10 lg:h-10 rounded-lg bg-zinc-100 dark:bg-[#18181C] border border-zinc-200/80 dark:border-[#242428] items-center justify-center"
          >
            <Menu size={iconMd} color={colors.iconStrong} strokeWidth={1.9} />
          </Pressable>
        </View>

        {/* Vertical Navigation Items */}
        <View className="gap-1.5">
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : options.title ?? route.name;
            const isFocused = state.index === index;

            const onPress = () => {
              setTapTicks((prev) => ({
                ...prev,
                [route.key]: (prev[route.key] ?? 0) + 1,
              }));
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              } else if (isFocused && !event.defaultPrevented) {
                useAppStore.getState().requestTabRefresh(route.name);
              }
            };

            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel={label}
                onPress={onPress}
                className={`rounded-xl flex-row items-center ${
                  collapsed
                    ? 'h-11 lg:h-12 justify-center px-0'
                    : 'py-2.5 lg:py-3 px-3 lg:px-3.5 gap-3'
                } ${
                  isFocused
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                    : 'bg-transparent hover:bg-zinc-100 dark:hover:bg-[#18181C]'
                }`}
              >
                <AnimatedNavIcon
                  focused={isFocused}
                  triggerCount={tapTicks[route.key] ?? 0}
                >
                  {options.tabBarIcon?.({
                    focused: isFocused,
                    color: isFocused
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.icon,
                    size: navIcon,
                  })}
                </AnimatedNavIcon>

                {!collapsed ? (
                  <Text
                    numberOfLines={1}
                    className={`text-[13.5px] lg:text-[14px] ${
                      isFocused
                        ? 'font-semibold text-white dark:text-[#0A0A0B]'
                        : 'font-medium text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {label}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Bottom Left Desktop Language & Backup Buttons */}
      {isDesktop ? (
        <View className="pt-3 border-t border-black/5 dark:border-white/5 gap-2">
          <Pressable
            onPress={() => setLanguageModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={pick('Switch language', 'Tukar bahasa')}
            className={`rounded-xl flex-row items-center bg-zinc-100 dark:bg-[#18181C] border border-zinc-200/80 dark:border-[#242428] hover:bg-zinc-200/70 dark:hover:bg-[#222228] ${
              collapsed
                ? 'h-11 lg:h-12 justify-center px-0'
                : 'py-2.5 lg:py-3 px-3 lg:px-3.5 gap-3'
            }`}
          >
            <Globe
              size={navIcon}
              color={colors.iconStrong}
              strokeWidth={1.9}
            />
            {!collapsed ? (
              <View className="flex-row items-center justify-between flex-1 min-w-0">
                <Text
                  numberOfLines={1}
                  className="text-[13.5px] lg:text-[14px] font-medium text-zinc-700 dark:text-zinc-200"
                >
                  {pick('Language', 'Bahasa')}
                </Text>
                <Text className="text-[12px] font-semibold text-zinc-500 dark:text-zinc-400">
                  {currentOption.shortCode}
                </Text>
              </View>
            ) : null}
          </Pressable>

          <FormModal
            visible={languageModalVisible}
            title={pick('Language', 'Bahasa')}
            onClose={() => setLanguageModalVisible(false)}
            fullHeight={false}
          >
            <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl overflow-hidden">
              {LANGUAGE_OPTIONS.map((opt, idx) => {
                const active = language === opt.code;
                return (
                  <Pressable
                    key={opt.code}
                    onPress={() => {
                      setLanguage(opt.code);
                      setLanguageModalVisible(false);
                    }}
                    className={`px-3.5 py-3 flex-row items-center justify-between gap-3 ${
                      idx > 0 ? 'border-t border-black/5 dark:border-white/5' : ''
                    } ${active ? 'bg-zinc-900 dark:bg-[#F4F4F5]' : ''}`}
                  >
                    <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                      <Text
                        className={`text-[15px] ${
                          active
                            ? 'font-semibold text-white dark:text-[#0A0A0B]'
                            : 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                        }`}
                      >
                        {opt.nativeName}
                      </Text>
                      {opt.name !== opt.nativeName ? (
                        <Text
                          className={`text-[12.5px] ${
                            active
                              ? 'text-zinc-300 dark:text-zinc-600'
                              : 'text-zinc-400 dark:text-zinc-500'
                          }`}
                        >
                          {opt.name}
                        </Text>
                      ) : null}
                    </View>
                    {active ? (
                      <Check size={16} color="#10B981" strokeWidth={2.5} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </FormModal>

          <Pressable
            onPress={requestOpenBackupModal}
            accessibilityRole="button"
            accessibilityLabel={pick('Backup and Restore Data', 'Backup dan Pulih Data')}
            className={`rounded-xl flex-row items-center bg-zinc-100 dark:bg-[#18181C] border border-zinc-200/80 dark:border-[#242428] hover:bg-zinc-200/70 dark:hover:bg-[#222228] ${
              collapsed
                ? 'h-11 lg:h-12 justify-center px-0'
                : 'py-2.5 lg:py-3 px-3 lg:px-3.5 gap-3'
            }`}
          >
            <Cloud
              size={navIcon}
              color={isCloudConnected ? colors.success : colors.iconStrong}
              strokeWidth={1.9}
            />
            {!collapsed ? (
              <Text
                numberOfLines={1}
                className="text-[13.5px] lg:text-[14px] font-medium text-zinc-800 dark:text-zinc-200"
              >
                {isCloudConnected ? 'Synced' : 'Backup'}
              </Text>
            ) : null}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Floating iPhone Liquid Glass bottom navbar for Mobile (width < 768px)
 * with hold-and-drag follow pill animation.
 */
function GlassTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { isDark, colors } = useThemeColors();
  const { language, currentOption, setLanguage, pick } = useLanguage();
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12);

  const tabCount = state.routes.length;
  const [innerWidth, setInnerWidth] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [dragHoverIndex, setDragHoverIndex] = useState<number | null>(null);
  const [tapTicks, setTapTicks] = useState<Record<string, number>>({});

  const barInnerRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const barLeftRef = useRef(0);
  const innerWidthRef = useRef(0);
  const dragStartXRef = useRef(0);
  const isHoldingRef = useRef(false);
  const routesRef = useRef(state.routes);
  const activeIndexRef = useRef(state.index);

  routesRef.current = state.routes;
  activeIndexRef.current = state.index;

  const pillX = useRef(new Animated.Value(0)).current;
  const pillScale = useRef(new Animated.Value(1)).current;

  const tabWidth = innerWidth > 0 ? innerWidth / tabCount : 0;

  useEffect(() => {
    if (tabWidth <= 0 || isHoldingRef.current) return;
    Animated.spring(pillX, {
      toValue: state.index * tabWidth,
      friction: 8,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [state.index, tabWidth, pillX]);

  const measureBarLeft = () => {
    barInnerRef.current?.measureInWindow((x) => {
      if (typeof x === 'number' && !Number.isNaN(x)) {
        barLeftRef.current = x;
      }
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,

        onPanResponderGrant: (evt) => {
          const width = innerWidthRef.current;
          if (width <= 0) return;

          const count = routesRef.current.length;
          const slotW = width / count;
          const maxLeft = Math.max(0, width - slotW);

          const pageX = evt.nativeEvent.pageX;
          let localX =
            typeof pageX === 'number' && barLeftRef.current > 0
              ? pageX - barLeftRef.current
              : evt.nativeEvent.locationX;

          barInnerRef.current?.measureInWindow((x) => {
            if (typeof x === 'number' && !Number.isNaN(x)) {
              barLeftRef.current = x;
              if (typeof pageX === 'number') {
                dragStartXRef.current = Math.max(0, Math.min(width, pageX - x));
              }
            }
          });

          localX = Math.max(0, Math.min(width, localX));
          dragStartXRef.current = localX;
          isHoldingRef.current = true;
          setIsHolding(true);

          const hoverIdx = Math.max(
            0,
            Math.min(count - 1, Math.floor(localX / slotW))
          );
          setDragHoverIndex(hoverIdx);

          const targetLeft = Math.max(0, Math.min(maxLeft, localX - slotW / 2));

          Animated.parallel([
            Animated.spring(pillScale, {
              toValue: 1.09,
              friction: 6,
              tension: 160,
              useNativeDriver: true,
            }),
            Animated.spring(pillX, {
              toValue: targetLeft,
              friction: 8,
              tension: 180,
              useNativeDriver: true,
            }),
          ]).start();
        },

        onPanResponderMove: (_evt, gestureState) => {
          const width = innerWidthRef.current;
          if (width <= 0) return;

          const count = routesRef.current.length;
          const slotW = width / count;
          const maxLeft = Math.max(0, width - slotW);

          const currentX = Math.max(
            0,
            Math.min(width, dragStartXRef.current + gestureState.dx)
          );
          const nextLeft = Math.max(0, Math.min(maxLeft, currentX - slotW / 2));
          pillX.setValue(nextLeft);

          const hoverIdx = Math.max(
            0,
            Math.min(count - 1, Math.floor(currentX / slotW))
          );
          setDragHoverIndex((prev) => (prev === hoverIdx ? prev : hoverIdx));
        },

        onPanResponderRelease: (_evt, gestureState) => {
          const width = innerWidthRef.current;
          const count = routesRef.current.length;
          const slotW = width > 0 ? width / count : 0;

          const finalX = Math.max(
            0,
            Math.min(width, dragStartXRef.current + gestureState.dx)
          );
          const targetIdx =
            slotW > 0
              ? Math.max(0, Math.min(count - 1, Math.floor(finalX / slotW)))
              : activeIndexRef.current;

          isHoldingRef.current = false;
          setIsHolding(false);
          setDragHoverIndex(null);

          Animated.parallel([
            Animated.spring(pillScale, {
              toValue: 1,
              friction: 7,
              tension: 140,
              useNativeDriver: true,
            }),
            Animated.spring(pillX, {
              toValue: targetIdx * slotW,
              friction: 8,
              tension: 130,
              useNativeDriver: true,
            }),
          ]).start();

          const targetRoute = routesRef.current[targetIdx];
          if (targetRoute) {
            setTapTicks((prev) => ({
              ...prev,
              [targetRoute.key]: (prev[targetRoute.key] ?? 0) + 1,
            }));
            const event = navigation.emit({
              type: 'tabPress',
              target: targetRoute.key,
              canPreventDefault: true,
            });
            if (!event.defaultPrevented) {
              if (targetIdx !== activeIndexRef.current) {
                navigation.navigate(targetRoute.name);
              } else {
                useAppStore.getState().requestTabRefresh(targetRoute.name);
              }
            }
          }
        },

        onPanResponderTerminate: () => {
          const width = innerWidthRef.current;
          const slotW = width > 0 ? width / routesRef.current.length : 0;

          isHoldingRef.current = false;
          setIsHolding(false);
          setDragHoverIndex(null);

          Animated.parallel([
            Animated.spring(pillScale, {
              toValue: 1,
              friction: 7,
              tension: 140,
              useNativeDriver: true,
            }),
            Animated.spring(pillX, {
              toValue: activeIndexRef.current * slotW,
              friction: 8,
              tension: 130,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    [navigation, pillScale, pillX]
  );

  const glassContainerStyle: any = {
    backgroundColor: isDark
      ? 'rgba(24, 24, 30, 0.42)'
      : 'rgba(255, 255, 255, 0.42)',
    borderColor: isDark
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1.25,
    borderRadius: 34,
    padding: BAR_PADDING,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? {
          userSelect: 'none',
          cursor: isHolding ? 'grabbing' : 'pointer',
          backgroundImage: isDark
            ? 'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 48%, rgba(255,255,255,0.10) 100%)'
            : 'linear-gradient(135deg, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0.45) 100%)',
          backdropFilter: 'blur(28px) saturate(200%)',
          WebkitBackdropFilter: 'blur(28px) saturate(200%)',
          boxShadow: isDark
            ? '0 14px 36px rgba(0, 0, 0, 0.50), 0 2px 8px rgba(0, 0, 0, 0.28), inset 0 1px 1px rgba(255, 255, 255, 0.28), inset 0 -1px 1px rgba(255, 255, 255, 0.06)'
            : '0 12px 34px rgba(15, 23, 42, 0.14), 0 2px 8px rgba(15, 23, 42, 0.06), inset 0 1.5px 1px rgba(255, 255, 255, 0.95), inset 0 -1px 1px rgba(15, 23, 42, 0.06)',
        }
      : {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: isDark ? 0.45 : 0.16,
          shadowRadius: 20,
          elevation: 12,
        }),
  };

  const floatingPillStyle: any = {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: tabWidth,
    borderRadius: 28,
    backgroundColor: isDark
      ? isHolding
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(255, 255, 255, 0.15)'
      : isHolding
      ? 'rgba(255, 255, 255, 0.80)'
      : 'rgba(255, 255, 255, 0.65)',
    borderColor: isDark
      ? isHolding
        ? 'rgba(255, 255, 255, 0.38)'
        : 'rgba(255, 255, 255, 0.24)'
      : 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    transform: [{ translateX: pillX }, { scale: pillScale }],
    ...(Platform.OS === 'web'
      ? {
          boxShadow: isDark
            ? isHolding
              ? '0 6px 18px rgba(0, 0, 0, 0.35), inset 0 1px 1.5px rgba(255, 255, 255, 0.45)'
              : '0 4px 12px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.30)'
            : isHolding
            ? '0 6px 20px rgba(15, 23, 42, 0.14), inset 0 1.5px 1.5px rgba(255, 255, 255, 1)'
            : '0 4px 14px rgba(15, 23, 42, 0.08), inset 0 1px 1px rgba(255, 255, 255, 1)',
        }
      : {}),
  };

  const highlightedIndex = dragHoverIndex ?? state.index;

  return (
    <View
      pointerEvents="box-none"
      style={{ bottom: bottomOffset }}
      className="absolute left-0 right-0 px-4 items-center"
    >
      <View style={glassContainerStyle} className="w-full max-w-md relative">
        <View
          pointerEvents="none"
          style={{
            backgroundColor: isDark
              ? 'rgba(255, 255, 255, 0.20)'
              : 'rgba(255, 255, 255, 0.88)',
          }}
          className="absolute top-0 left-6 right-6 h-[1px] rounded-full"
        />

        <View
          ref={barInnerRef}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            innerWidthRef.current = w;
            setInnerWidth(w);
            measureBarLeft();
          }}
          {...panResponder.panHandlers}
          className="w-full flex-row items-center relative"
        >
          {tabWidth > 0 ? (
            <Animated.View pointerEvents="none" style={floatingPillStyle} />
          ) : null}

          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : options.title ?? route.name;
            const isHighlighted = highlightedIndex === index;

            return (
              <View
                key={route.key}
                pointerEvents="none"
                className="flex-1 py-2 px-1 items-center justify-center gap-0.5"
              >
                <AnimatedNavIcon
                  focused={isHighlighted}
                  triggerCount={tapTicks[route.key] ?? 0}
                >
                  {options.tabBarIcon?.({
                    focused: isHighlighted,
                    color: isHighlighted ? colors.tabActiveIcon : colors.icon,
                    size: 19,
                  })}
                </AnimatedNavIcon>
                <Text
                  numberOfLines={1}
                  style={{
                    color: isHighlighted ? colors.tabActive : colors.icon,
                  }}
                  className={`text-[10px] ${
                    isHighlighted ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export function RootTabs() {
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { pick } = useLanguage();

  return (
    <Tab.Navigator
      tabBar={(props) =>
        isWide ? (
          <SidebarTabBar
            {...props}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          />
        ) : (
          <GlassTabBar {...props} />
        )
      }
      screenOptions={{
        headerShown: false,
        tabBarPosition: isWide ? 'left' : 'bottom',
      }}
    >
      <Tab.Screen
        name="Today"
        component={TodayScreen}
        options={{
          tabBarLabel: pick('Today', 'Hari Ini'),
          tabBarIcon: ({ focused, color, size }) => (
            <CalendarCheck2
              color={color}
              size={size}
              strokeWidth={focused ? 2.1 : 1.75}
            />
          ),
        }}
      />
      <Tab.Screen
        name="Tasks"
        component={TasksScreen}
        options={{
          tabBarLabel: pick('Tasks', 'Tugasan'),
          tabBarIcon: ({ focused, color, size }) => (
            <CheckSquare
              color={color}
              size={size}
              strokeWidth={focused ? 2.1 : 1.75}
            />
          ),
        }}
      />
      <Tab.Screen
        name="Finance"
        component={SubscriptionsScreen}
        options={{
          tabBarLabel: pick('Finance', 'Kewangan'),
          tabBarIcon: ({ focused, color, size }) => (
            <Wallet
              color={color}
              size={size}
              strokeWidth={focused ? 2.1 : 1.75}
            />
          ),
        }}
      />
      <Tab.Screen
        name="Notes"
        component={DiaryScreen}
        options={{
          tabBarLabel: pick('Notes', 'Nota'),
          tabBarIcon: ({ focused, color, size }) => (
            <BookOpen
              color={color}
              size={size}
              strokeWidth={focused ? 2.1 : 1.75}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
