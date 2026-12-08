import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type DeviceTier = 'phone' | 'tablet' | 'desktop';

export function useResponsive() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = width >= 1024;
  const isTablet = width >= 768 && width < 1024;
  const isPhone = width < 768;
  const isWide = width >= 768;
  const tier: DeviceTier = isDesktop ? 'desktop' : isTablet ? 'tablet' : 'phone';

  const mobileNavBottom = Math.max(insets.bottom, 12);
  // Glass bottom navbar is ~66px tall; add 82px above mobileNavBottom for ~16px clear gap
  const fabBottom = isWide
    ? Math.max(insets.bottom, isDesktop ? 32 : 28)
    : mobileNavBottom + 82;

  return {
    width,
    tier,
    isPhone,
    isTablet,
    isDesktop,
    isWide,
    fabBottom,
    /** Small inline/badge icons (14 / 15 / 16) */
    iconSm: isDesktop ? 16 : isTablet ? 15 : 14,
    /** Standard button/row icons (17 / 18 / 20) */
    iconMd: isDesktop ? 20 : isTablet ? 18 : 17,
    /** Navigation bar / sidebar icons (19 / 20 / 21) */
    navIcon: isDesktop ? 21 : isTablet ? 20 : 19,
    /** Floating Action Button icon (20 / 22 / 24) */
    fabIcon: isDesktop ? 24 : isTablet ? 22 : 20,
    /** Progress ring diameter on TodayScreen (36 / 40 / 44) */
    progressRingSize: isDesktop ? 44 : isTablet ? 40 : 36,
  };
}
