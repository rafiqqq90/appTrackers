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
  CheckSquare,
  Menu,
  Wallet,
} from 'lucide-react-native';
import { DiaryScreen } from '../screens/DiaryScreen';
import { SubscriptionsScreen } from '../screens/SubscriptionsScreen';
import { TasksScreen } from '../screens/TasksScreen';
import { TodayScreen } from '../screens/TodayScreen';
import { useThemeColors } from '../theme/useTheme';

export type RootTabParamList = {
  'Hari Ini': undefined;
  Tugasan: undefined;
  Kewangan:
    | {
        section?: 'pendapatan' | 'perbelanjaan' | 'hutang' | 'analitik';
        tab?: 'komitmen' | 'perbelanjaan';
        debtTab?: 'memberi' | 'berhutang';
      }
    | undefined;
  Diari: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const BAR_PADDING = 6;
const WIDE_BREAKPOINT = 768;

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
  const insets = useSafeAreaInsets();

  return (
    <View
      style={{
        width: collapsed ? 68 : 224,
        paddingTop: Math.max(insets.top, 14),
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
              className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-[#F4F4F5]"
            >
              appTracker
            </Text>
          ) : null}

          <Pressable
            onPress={onToggleCollapse}
            accessibilityRole="button"
            accessibilityLabel={collapsed ? 'Buka sidebar' : 'Kecilkan sidebar'}
            hitSlop={8}
            className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-[#18181C] border border-zinc-200/80 dark:border-[#242428] items-center justify-center"
          >
            <Menu size={17} color={colors.iconStrong} strokeWidth={1.9} />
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
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name);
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
                    ? 'h-11 justify-center px-0'
                    : 'py-2.5 px-3 gap-3'
                } ${
                  isFocused
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                    : 'bg-transparent hover:bg-zinc-100 dark:hover:bg-[#18181C]'
                }`}
              >
                {options.tabBarIcon?.({
                  focused: isFocused,
                  color: isFocused
                    ? isDark
                      ? '#0A0A0B'
                      : '#FFFFFF'
                    : colors.icon,
                  size: 18,
                })}

                {!collapsed ? (
                  <Text
                    numberOfLines={1}
                    className={`text-[13px] ${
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
    </View>
  );
}

/**
 * Floating iPhone Liquid Glass bottom navbar for Mobile (width < 768px)
 * with hold-and-drag follow pill animation.
 */
function GlassTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { isDark, colors } = useThemeColors();
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12);

  const tabCount = state.routes.length;
  const [innerWidth, setInnerWidth] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [dragHoverIndex, setDragHoverIndex] = useState<number | null>(null);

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
          if (targetRoute && targetIdx !== activeIndexRef.current) {
            const event = navigation.emit({
              type: 'tabPress',
              target: targetRoute.key,
              canPreventDefault: true,
            });
            if (!event.defaultPrevented) {
              navigation.navigate(targetRoute.name);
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
                {options.tabBarIcon?.({
                  focused: isHighlighted,
                  color: isHighlighted ? colors.tabActiveIcon : colors.icon,
                  size: 19,
                })}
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
        name="Hari Ini"
        component={TodayScreen}
        options={{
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
        name="Tugasan"
        component={TasksScreen}
        options={{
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
        name="Kewangan"
        component={SubscriptionsScreen}
        options={{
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
        name="Diari"
        component={DiaryScreen}
        options={{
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
