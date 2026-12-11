// Typed PNG imports for React Native image sources (Metro resolves these to asset ids).
declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';

  const source: ImageSourcePropType;
  export default source;
}
