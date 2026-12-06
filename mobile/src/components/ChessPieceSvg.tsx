import React from 'react';
import { View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { PieceStyleId } from '../types/chess';

interface ChessPieceSvgProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  size: number;
  styleId: PieceStyleId;
  is3D?: boolean;
}

export const ChessPieceSvg = React.memo(function ChessPieceSvg({
  type,
  color,
  size,
  styleId,
  is3D = false,
}: ChessPieceSvgProps) {
  const uid = `${type}_${color}_${styleId}_${is3D ? '3d' : '2d'}`;
  const isWhite = color === 'w';
  const isGlass = styleId === 'wooden_glass';
  const isWood = styleId === 'pure_wood';
  const isNeo = styleId === 'classic';

  // Championship Boxwood / Rosewood, Crystal Glass, and Neo Staunton palettes
  const bodyStart = isGlass
    ? isWhite
      ? 'rgba(255, 255, 255, 0.96)'
      : 'rgba(71, 102, 138, 0.88)'
    : isWood
    ? isWhite
      ? '#F7C978'
      : '#7B4625'
    : isWhite
    ? '#FCF9F2'
    : '#44423F';

  const bodyMid = isGlass
    ? isWhite
      ? 'rgba(202, 238, 252, 0.80)'
      : 'rgba(26, 44, 68, 0.86)'
    : isWood
    ? isWhite
      ? '#E5A140'
      : '#502A13'
    : isWhite
    ? '#EFE9D6'
    : '#2B2926';

  const bodyEnd = isGlass
    ? isWhite
      ? 'rgba(130, 198, 224, 0.86)'
      : 'rgba(9, 17, 29, 0.95)'
    : isWood
    ? isWhite
      ? '#BD7922'
      : '#2B1408'
    : isWhite
    ? '#D7CEB6'
    : '#181715';

  const strokeColor = isGlass
    ? isWhite
      ? '#4A7C96'
      : '#7DD3FC'
    : isWood
    ? isWhite
      ? '#734412'
      : '#1B0B04'
    : isWhite
    ? '#2D2B28'
    : '#0D0C0B';

  const trimAccent = isGlass
    ? isWhite
      ? '#BAE6FD'
      : '#38BDF8'
    : isWood
    ? isWhite
      ? '#FCD38D'
      : '#C59B27'
    : isWhite
    ? '#91897A'
    : '#6B6760';

  const detailStroke = isGlass
    ? isWhite
      ? 'rgba(255,255,255,0.88)'
      : 'rgba(186,230,253,0.68)'
    : isWood
    ? isWhite
      ? 'rgba(115, 68, 18, 0.55)'
      : 'rgba(255, 255, 255, 0.36)'
    : isWhite
    ? 'rgba(45,43,40,0.45)'
    : 'rgba(255,255,255,0.34)';

  const fillBody = `url(#body_${uid})`;
  const fillWood = `url(#wood_${uid})`;
  const fillGlow = `url(#glow_${uid})`;

  // Never pass `undefined` to `transform` in RN 0.88 Fabric
  const pieceTransform = is3D
    ? [{ translateY: -size * 0.13 }, { scale: 1.09 }]
    : [{ scale: 1 }];

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        transform: pieceTransform,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 108">
        <Defs>
          <LinearGradient id={`body_${uid}`} x1="0.15" y1="0.05" x2="0.88" y2="0.95">
            <Stop offset="0%" stopColor={bodyStart} />
            <Stop offset="52%" stopColor={bodyMid} />
            <Stop offset="100%" stopColor={bodyEnd} />
          </LinearGradient>

          <LinearGradient id={`wood_${uid}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={isWhite ? '#B8721E' : '#261207'} />
            <Stop offset="35%" stopColor={isWhite ? '#EBA84A' : '#5E341A'} />
            <Stop offset="65%" stopColor={isWhite ? '#F7C677' : '#734222'} />
            <Stop offset="100%" stopColor={isWhite ? '#A86619' : '#1E0D05'} />
          </LinearGradient>

          <RadialGradient id={`glow_${uid}`} cx="35%" cy="28%" r="62%">
            <Stop offset="0%" stopColor={isWhite ? 'rgba(255,255,255,0.88)' : 'rgba(125,211,252,0.48)'} />
            <Stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </RadialGradient>
        </Defs>

        {/* Ground Shadow */}
        <Ellipse
          cx={is3D ? '55' : '50'}
          cy={is3D ? '98' : '96'}
          rx={is3D ? '35' : '30'}
          ry={is3D ? '8' : '5.5'}
          fill={is3D ? 'rgba(0,0,0,0.44)' : 'rgba(0,0,0,0.24)'}
        />

        {/* Tournament Green Felt Rim (matches classic Championship wooden set) */}
        {isWood && (
          <Ellipse cx="50" cy="94" rx="31" ry="4" fill="#1C5E31" />
        )}

        {/* Double-Stepped Championship Staunton Pedestal */}
        <Rect
          x="19"
          y="85"
          width="62"
          height="8.5"
          rx="4.2"
          fill={isNeo ? fillBody : fillWood}
          stroke={strokeColor}
          strokeWidth="2.3"
        />
        <Path
          d="M23 85 C25 78, 75 78, 77 85 Z"
          fill={isNeo ? fillBody : fillWood}
          stroke={strokeColor}
          strokeWidth="2.3"
        />
        <Rect
          x="29"
          y="75.5"
          width="42"
          height="4"
          rx="2"
          fill={trimAccent}
          opacity={isNeo ? 0.5 : 0.88}
        />

        {type === 'p' && (
          <>
            <Path
              d="M39 46 C40 57, 34 67, 29 76 L71 76 C66 67, 60 57, 61 46 Z"
              fill={fillBody}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <Ellipse cx="50" cy="45" rx="14.5" ry="3.4" fill={fillBody} stroke={strokeColor} strokeWidth="2.2" />
            <Circle cx="50" cy="30" r="12.5" fill={fillBody} stroke={strokeColor} strokeWidth="2.5" />
            {isGlass && <Circle cx="45.5" cy="25.5" r="6" fill={fillGlow} />}
          </>
        )}

        {type === 'r' && (
          <>
            <Path
              d="M27 20 L35 20 L35 26 L44 26 L44 20 L56 20 L56 26 L65 26 L65 20 L73 20 L73 35 L66 40 L69 76 L31 76 L34 40 L27 35 Z"
              fill={fillBody}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <Path d="M34 40 L66 40" stroke={detailStroke} strokeWidth="2" />
            <Path d="M33 68 L67 68" stroke={detailStroke} strokeWidth="1.9" />
            {isGlass && <Rect x="37" y="45" width="11" height="24" rx="4" fill={fillGlow} />}
          </>
        )}

        {type === 'n' && (
          <>
            {/* Sculpted Staunton Knight with serrated mane notches */}
            <Path
              d="M29 76 C30 62, 37 55, 45 50 C39 51, 32 52, 26 48 C23 44, 24 38, 30 33 L39 22 L43 14 L51 19 L59 17 L61 23 L68 27 L64 31 L71 36 L66 40 L72 46 L67 50 L72 56 L66 61 L69 76 Z"
              fill={fillBody}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <Circle cx="39" cy="30" r="2.5" fill={strokeColor} />
            <Path d="M30 43 C32 45, 34 45, 36 44" stroke={strokeColor} strokeWidth="1.8" fill="none" strokeLinecap="round" />
            {isGlass && (
              <Path d="M36 40 Q47 30 58 41" stroke={fillGlow} strokeWidth="7" fill="none" strokeLinecap="round" />
            )}
          </>
        )}

        {type === 'b' && (
          <>
            {/* Classic Championship Bishop with notched mitre & finial ball */}
            <Circle cx="50" cy="14" r="4.6" fill={fillBody} stroke={strokeColor} strokeWidth="2.2" />
            <Path
              d="M50 19 C61 25, 65 38, 59 49 L68 76 L32 76 L41 49 C35 38, 39 25, 50 19 Z"
              fill={fillBody}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Mitre Cut */}
            <Path d="M49 27 L58 37" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" />
            {/* Wide Staunton Neck Collar */}
            <Ellipse cx="50" cy="49" rx="15" ry="3.6" fill={fillBody} stroke={strokeColor} strokeWidth="2.2" />
            {isGlass && <Ellipse cx="45" cy="36" rx="5.5" ry="10" fill={fillGlow} />}
          </>
        )}

        {type === 'q' && (
          <>
            {/* Flared 5-point Queen Coronet + Top Finial */}
            <Circle cx="50" cy="11.5" r="3.8" fill={isWood ? fillBody : trimAccent} stroke={strokeColor} strokeWidth="2" />
            <Path
              d="M22 25 L34 38 L37 22 L47 36 L50 18 L53 36 L63 22 L66 38 L78 25 L66 47 L69 76 L31 76 L34 47 Z"
              fill={fillBody}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <Ellipse cx="50" cy="47" rx="16.5" ry="3.6" fill={fillBody} stroke={strokeColor} strokeWidth="2.2" />
            {isGlass && <Ellipse cx="46" cy="54" rx="8" ry="14" fill={fillGlow} />}
          </>
        )}

        {type === 'k' && (
          <>
            {/* Maltese Cross Finial + Flared Crown + Prominent Staunton Collar */}
            <Path
              d="M46 6 L54 6 L52 12 L58 10 L58 17 L52 15 L54 20 L46 20 L48 15 L42 17 L42 10 L48 12 Z"
              fill={isWood ? fillBody : trimAccent}
              stroke={strokeColor}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <Path
              d="M31 24 C40 20, 60 20, 69 24 L63 45 L69 76 L31 76 L37 45 Z"
              fill={fillBody}
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <Ellipse cx="50" cy="45" rx="17" ry="3.8" fill={fillBody} stroke={strokeColor} strokeWidth="2.3" />
            <Path d="M35 34 Q50 30 65 34" stroke={detailStroke} strokeWidth="1.8" fill="none" />
            {isGlass && <Ellipse cx="44" cy="54" rx="8" ry="14" fill={fillGlow} />}
          </>
        )}

        {/* Faceted Crystal Glass Highlight */}
        {isGlass && (
          <Path
            d="M38 30 C39 45, 38 58, 35 73"
            stroke={isWhite ? 'rgba(255,255,255,0.92)' : 'rgba(186,230,253,0.72)'}
            strokeWidth="2.8"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Warm Wood Specular Reflection */}
        {isWood && (
          <Path
            d="M42 52 C41 60, 40 67, 38 73"
            stroke={isWhite ? 'rgba(255,244,214,0.65)' : 'rgba(255,220,175,0.28)'}
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
        )}
      </Svg>
    </View>
  );
});
