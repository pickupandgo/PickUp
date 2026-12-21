import React from 'react';
import Svg, { Circle, Path, Rect, G } from 'react-native-svg';

export const green = '#007E4B';
export const ink = '#080F29';
export const muted = '#58647A';
export const mint = '#EAF9F1';
export function PayoutArt({
  kind = 'bank',
  tint = green,
  wash = '#CDEFE0',
  width = 122,
}: {
  kind?: 'bank' | 'phone' | 'pending' | 'approved' | 'receipt';
  width?: number;
  tint?: string;
  wash?: string;
}) {
  const pending = kind === 'pending',
    phone = kind === 'phone',
    receipt = kind === 'receipt';
  return (
    <Svg
      accessible={false}
      width={width}
      height={width * 0.65}
      viewBox="0 0 140 90"
    >
      <G
        fill="none"
        stroke={tint}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.25}
      >
        <Path d="M36 78 Q77 71 130 78 Q85 86 36 78" fill={wash} stroke="none" />
        {receipt ? (
          <G stroke="#7D899B" transform="translate(-13 0)">
            <Path
              d="M55 68V17Q55 12 60 12H95Q100 12 100 17V68L94 63L88 68L82 63L76 68L70 63L64 68L59 63Z"
              fill="white"
            />
            <Path
              d="M65 25H89M65 35H89M65 45H77"
              stroke="#C9D0D8"
              strokeWidth={3}
            />
          </G>
        ) : (
          <>
            <Path
              fill={wash}
              stroke="none"
              d="M2 76Q1 68 10 69Q17 52 25 69Q34 67 34 76Z"
            />
            <Path
              d="M21 59Q23 66 35 62T51 52T68 52"
              strokeDasharray="1 5"
              strokeWidth={1.6}
            />
            <Path
              d="M20 55C19 51 12 46 12 41A8 8 0 1 1 28 41C28 46 21 51 20 55Z"
              stroke="none"
              fill={tint}
            />
            <Circle cx={20} cy={41} r={3} fill="white" stroke="none" />
            {phone ? (
              <>
                <Rect x={61} y={8} width={46} height={68} rx={8} fill="white" />
                <Path d="M79 14H89M80 70H88" />
                <Path fill={wash} stroke="none" d="M65 20H103V64H65Z" />
                <Path
                  fill="white"
                  d="M111 32L132 39V50Q132 65 111 76Q90 65 90 50V39Z"
                />
                <Path d="M101 53L108 60L121 46" strokeWidth={3} />
              </>
            ) : (
              <>
                <Path
                  d="M51 32L87 10L123 32Q125 35 121 35H53Q49 35 51 32Z"
                  fill="white"
                />
                <Path d="M63 30L87 16L111 30Z" stroke="none" fill={wash} />
                {[58, 82, 106].map(x => (
                  <G key={x}>
                    <Rect
                      x={x}
                      y={36}
                      width={10}
                      height={32}
                      fill={tint}
                      stroke="none"
                    />
                    <Rect
                      x={x - 2}
                      y={35}
                      width={14}
                      height={6}
                      rx={2}
                      fill="white"
                    />
                  </G>
                ))}
                <Path
                  d="M52 74V70Q52 66 56 66H118Q122 66 122 70V74ZM48 75H126"
                  fill="white"
                />
              </>
            )}
          </>
        )}
        <Path
          d={
            receipt
              ? 'M94 10L97 3M103 16L110 12M105 25H112'
              : 'M113 12L115 5M121 17L127 11M126 24L134 22'
          }
        />
        {!phone && (
          <G transform={receipt ? 'translate(-31 0)' : 'translate(0 0)'}>
            <Circle
              cx={116}
              cy={62}
              r={17}
              fill={kind === 'approved' ? green : 'white'}
              stroke={
                pending ? '#B46C08' : kind === 'approved' ? 'white' : tint
              }
            />
            {pending || receipt ? (
              <Path d="M116 51V62L124 67" stroke={pending ? '#B46C08' : tint} />
            ) : kind === 'approved' ? (
              <Path d="M107 62L113 68L125 56" stroke="white" strokeWidth={3} />
            ) : (
              <Path d="M110 53H122M110 58H122M113 53C122 53 122 63 111 63L120 72" />
            )}
          </G>
        )}
      </G>
    </Svg>
  );
}
