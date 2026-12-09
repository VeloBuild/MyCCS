// Typings for react-native-animated-splash-screen@2.0.5, which ships without types.
// Only the props this app uses are declared. `disableBackgroundImage` is declared by the
// library but never read in its render, so it is intentionally left out.
declare module 'react-native-animated-splash-screen' {
  import type { ComponentType, ReactNode } from 'react';
  import type { ImageSourcePropType } from 'react-native';

  export interface AnimatedSplashProps {
    isLoaded: boolean;
    logoImage: ImageSourcePropType;
    backgroundColor?: string;
    logoWidth?: number;
    logoHeight?: number;
    preload?: boolean;
    imageBackgroundSource?: ImageSourcePropType;
    imageBackgroundResizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
    translucent?: boolean;
    children?: ReactNode;
  }

  const AnimatedSplash: ComponentType<AnimatedSplashProps>;
  export default AnimatedSplash;
}
