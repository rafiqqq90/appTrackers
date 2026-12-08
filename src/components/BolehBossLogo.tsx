import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Text as SvgText, TSpan } from 'react-native-svg';
import { useResponsive } from '../theme/useResponsive';

interface BolehBossLogoProps {
  title?: string;
  isRefreshing?: boolean;
  /** Unclamped 0..∞ finger-driven pull progress before release */
  pullProgress?: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * "@BolehBoss" fancy wordmark:
 * - Solid filled Pacifico letters only (pure white & gray, no outline)
 * - Idle: solid white (#FFFFFF)
 * - Pulling (pullProgress > 0): solid white snake wave sweeps letter-by-letter
 *   directly following finger pull (Left -> Right up to overscroll, then
 *   continuous ping-pong Left <-> Right as user keeps pulling until release)
 * - Refreshing: autonomous smooth ping-pong Left -> Right -> Left wave
 */
export function BolehBossLogo({
  title = '@BolehBoss',
  isRefreshing = false,
  pullProgress = 0,
}: BolehBossLogoProps) {
  const { width, isDesktop, isTablet } = useResponsive();

  const chars = useMemo(() => Array.from(title), [title]);
  const fontSize = isDesktop
    ? 33
    : isTablet
    ? 32
    : width < 360
    ? 27
    : 31;
  const svgHeight = Math.round(fontSize * 1.55);
  const svgWidth = Math.round(fontSize * 6.2);
  const baselineY = Math.round(fontSize * 1.16);
  const snakeLen = 3.0;

  // Autonomous phase in [0, 1): 0..0.5 = Left -> Right, 0.5..1 = Right -> Left
  const [autoPhase, setAutoPhase] = useState(0);

  useEffect(() => {
    if (!isRefreshing) {
      setAutoPhase(0);
      return;
    }

    let rafId = 0;
    const cycleMs = 1500; // 750ms Left->Right, 750ms Right->Left
    const startTime = Date.now();

    const tick = () => {
      const elapsed = (Date.now() - startTime) % cycleMs;
      setAutoPhase(elapsed / cycleMs);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isRefreshing]);

  const isPulling = !isRefreshing && pullProgress > 0.02;

  if (!isRefreshing && !isPulling) {
    return (
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.82}
        style={{
          fontFamily: 'Pacifico_400Regular',
          fontWeight: '400',
          fontSize,
          lineHeight: svgHeight,
          color: '#FFFFFF',
        }}
      >
        {title}
      </Text>
    );
  }

  const n = chars.length;

  // Map either finger pullProgress (0..1 = Left->Right, 1..2 = Right->Left, 2..3 = Left->Right...)
  // or autonomous refresh timer phase into unified ping-pong phase [0, 1)
  const activePhase = isRefreshing
    ? autoPhase
    : ((pullProgress * 0.5) % 1 + 1) % 1;

  const isForward = activePhase < 0.5;
  const localT = isForward ? activePhase * 2 : (activePhase - 0.5) * 2;
  const eased = isRefreshing
    ? -(Math.cos(Math.PI * localT) - 1) / 2
    : localT;

  const headPos = isForward
    ? eased * (n + snakeLen)
    : n - eased * (n + snakeLen);
  const tailPos = isForward ? headPos - snakeLen : headPos + snakeLen;

  return (
    <View style={{ height: svgHeight, justifyContent: 'center' }}>
      <Svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      >
        {/* Solid gray base lettering (no outline) */}
        <SvgText
          x={0}
          y={baselineY}
          fontFamily="Pacifico_400Regular"
          fontSize={fontSize}
          fontWeight="400"
          fill="#52525B"
        >
          {title}
        </SvgText>

        {/* Solid white snake wave flowing letter-by-letter Left -> Right -> Left */}
        <SvgText
          x={0}
          y={baselineY}
          fontFamily="Pacifico_400Regular"
          fontSize={fontSize}
          fontWeight="400"
          fill="#FFFFFF"
        >
          {chars.map((ch, i) => {
            const intensity = isForward
              ? Math.max(0, clamp01(headPos - i) - clamp01(tailPos - i))
              : Math.max(0, clamp01(i + 1 - headPos) - clamp01(i + 1 - tailPos));

            return (
              <TSpan key={`${i}-${ch}`} fill="#FFFFFF" fillOpacity={intensity}>
                {ch}
              </TSpan>
            );
          })}
        </SvgText>
      </Svg>
    </View>
  );
}
