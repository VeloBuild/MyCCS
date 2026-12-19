import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  type ComponentType,
  type Ref,
} from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import QRCode from 'qrcode';
import type { WebViewMessageEvent, WebViewProps } from 'react-native-webview';
import { QrMatrixSvg } from './AppIcons';

function getLanyardBundleJs(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('./lanyard3dBundle') as { LANYARD_3D_BUNDLE_JS: string };
  return mod.LANYARD_3D_BUNDLE_JS;
}

interface WebViewInstance {
  injectJavaScript: (script: string) => void;
}

type NativeWebViewComponent = ComponentType<
  WebViewProps & { ref?: Ref<WebViewInstance> }
>;

let cachedNativeWebView: NativeWebViewComponent | null | undefined;

function getNativeWebView(): NativeWebViewComponent | null {
  if (cachedNativeWebView !== undefined) {
    return cachedNativeWebView;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-webview') as {
      WebView?: NativeWebViewComponent;
    };
    cachedNativeWebView = mod.WebView ?? null;
  } catch {
    cachedNativeWebView = null;
  }
  return cachedNativeWebView;
}

export type LanyardFinish = 'glossy' | 'matte' | 'holographic' | 'metallic';
export type LanyardMetal = 'graphite' | 'silver' | 'gold';
export type LanyardAnchor = 'left' | 'center' | 'right';
export type LanyardOrientation = 'portrait' | 'landscape';

export interface LanyardHandle {
  flip: () => void;
}

export interface LanyardProps {
  fullName: string;
  email: string;
  role: string;
  qrToken: string;
  orientation?: LanyardOrientation;
  finish?: LanyardFinish;
  cornerRadius?: number;
  size?: number;
  anchor?: LanyardAnchor;
  strapLength?: number;
  strapWidth?: number;
  metal?: LanyardMetal;
  gravity?: number;
  damping?: number;
  elasticity?: number;
  breeze?: number;
  intro?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  onDragChange?: (dragging: boolean) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const LANYARD_ORIGIN_WHITELIST: string[] = ['about:blank', 'data:'];

export function shouldAllowLanyardRequest(request: { url: string }): boolean {
  return request.url === 'about:blank' || request.url.startsWith('data:');
}

export function escapeInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function buildQrPayload(qrToken: string): { qrSize: number; qrBits: string } {
  const safeValue = qrToken.trim().length > 0 ? qrToken : 'v1.invalid';
  const qr = QRCode.create(safeValue, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  let bits = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      bits += qr.modules.get(r, c) ? '1' : '0';
    }
  }
  return { qrSize: size, qrBits: bits };
}

export function buildLanyardHtml(configJson: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none';" />
<style>
  html, body, #root, canvas {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    overscroll-behavior: none;
    background: transparent;
    -webkit-user-select: none;
    user-select: none;
    touch-action: none;
  }
</style>
</head>
<body>
<div id="root"></div>
<script>${getLanyardBundleJs()}</script>
<script>
  (function () {
    var cfg = ${configJson};
    function notifyDrag(dragging) {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'drag', dragging: dragging }));
      }
    }
    var onStart = function () { notifyDrag(true); };
    var onEnd = function () { notifyDrag(false); };
    window.addEventListener('pointerdown', onStart, { capture: true, passive: true });
    window.addEventListener('touchstart', onStart, { capture: true, passive: true });
    window.addEventListener('touchmove', function (e) { e.preventDefault(); }, { capture: true, passive: false });
    window.addEventListener('pointerup', onEnd, { capture: true, passive: true });
    window.addEventListener('pointercancel', onEnd, { capture: true, passive: true });
    window.addEventListener('touchend', onEnd, { capture: true, passive: true });
    window.addEventListener('touchcancel', onEnd, { capture: true, passive: true });
    if (typeof window.__mountLanyard === 'function') {
      window.__mountLanyard(document.getElementById('root'), cfg);
    }
  })();
</script>
</body>
</html>`;
}

export const Lanyard = forwardRef<LanyardHandle, LanyardProps>(function Lanyard(
  {
    fullName,
    email,
    role,
    qrToken,
    orientation = 'portrait',
    finish = 'glossy',
    cornerRadius = 0.3,
    size = 0.68,
    anchor = 'center',
    strapLength = 0.36,
    strapWidth = 0.68,
    metal = 'gold',
    gravity = 1,
    damping = 0.5,
    elasticity = 0.5,
    breeze = 0.45,
    intro = true,
    onFlipChange,
    onDragChange,
    style,
    testID,
  },
  ref
) {
  const webViewRef = useRef<WebViewInstance | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      flip: () => {
        webViewRef.current?.injectJavaScript(
          'window.__lanyardFlip && window.__lanyardFlip(); true;'
        );
      },
    }),
    []
  );

  const NativeWebView = Platform.OS === 'web' ? null : getNativeWebView();
  const canRender3D = Platform.OS === 'web' || NativeWebView !== null;

  const html = useMemo(() => {
    if (!canRender3D) {
      return '';
    }
    const { qrSize, qrBits } = buildQrPayload(qrToken);
    const configJson = escapeInlineJson({
      fullName,
      email,
      role,
      qrSize,
      qrBits,
      orientation,
      finish,
      cornerRadius,
      size,
      anchor,
      strapLength,
      strapWidth,
      metal,
      gravity,
      damping,
      elasticity,
      breeze,
      intro,
    });
    return buildLanyardHtml(configJson);
  }, [
    anchor,
    breeze,
    cornerRadius,
    damping,
    elasticity,
    email,
    finish,
    fullName,
    gravity,
    intro,
    metal,
    orientation,
    qrToken,
    role,
    size,
    strapLength,
    strapWidth,
    canRender3D,
  ]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        flipped?: boolean;
        dragging?: boolean;
      };
      if (payload.type === 'flip' && typeof payload.flipped === 'boolean') {
        onFlipChange?.(payload.flipped);
      } else if (
        payload.type === 'drag' &&
        typeof payload.dragging === 'boolean'
      ) {
        onDragChange?.(payload.dragging);
      }
    } catch {
      // Ignore malformed bridge messages.
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, style]} testID={testID}>
        <iframe
          srcDoc={html}
          title="MyCCS 3D Identity Lanyard"
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
            background: 'transparent',
          }}
        />
      </View>
    );
  }

  if (!NativeWebView) {
    return (
      <View style={[styles.container, styles.fallbackCenter, style]} testID={testID}>
        <QrMatrixSvg token={qrToken} size={196} />
      </View>
    );
  }

  return (
    <View style={[styles.container, style]} testID={testID}>
      <NativeWebView
        ref={webViewRef}
        originWhitelist={LANYARD_ORIGIN_WHITELIST}
        onShouldStartLoadWithRequest={shouldAllowLanyardRequest}
        source={{ html }}
        style={styles.webView}
        containerStyle={styles.webViewContainer}
        javaScriptEnabled
        domStorageEnabled={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        mixedContentMode="never"
        setSupportMultipleWindows={false}
        incognito={true}
        cacheEnabled={false}
        scrollEnabled={false}
        nestedScrollEnabled
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        androidLayerType="hardware"
        onMessage={handleMessage}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 460,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  fallbackCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

export default Lanyard;
