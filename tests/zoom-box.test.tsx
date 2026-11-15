import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

import { ZoomBox } from '@/components/zoom-box';

// ZoomBox: off = no wrapper at all (every other window is untouched); on, native = children laid out in a box `factor` times smaller, drawn
// `factor` times larger; on, web = the CSS zoom property.

const ReactNative = require('react-native') as typeof import('react-native');

test('disabled: renders the children and nothing around them', async () => {
  await render(
    <ZoomBox enabled={false} factor={1.5}>
      <Text>hello</Text>
    </ZoomBox>
  );
  expect(screen.toJSON()).toMatchObject({ type: 'Text', children: ['hello'] });
});

test('native, fill: lays the children out in a smaller box and scales it up after the space is known', async () => {
  await render(
    <ZoomBox enabled factor={2}>
      <Text>hello</Text>
    </ZoomBox>
  );
  expect(screen.queryByText('hello')).toBeNull(); // nothing is drawn until the space is measured
  const outer = screen.toJSON() as any;
  await act(async () => {
    outer.props.onLayout({ nativeEvent: { layout: { width: 800, height: 400 } } });
  });
  const inner = (screen.toJSON() as any).children[0];
  const style = ReactNative.StyleSheet.flatten(inner.props.style as never) as Record<string, unknown>;
  expect(style).toMatchObject({ width: 400, height: 200, position: 'absolute', transform: [{ scale: 2 }] }); // laid out at half size, drawn twice as big
  expect(screen.getByText('hello')).toBeTruthy();
});

test('native, auto: the wrapper takes the scaled height of its children', async () => {
  await render(
    <ZoomBox enabled factor={2} mode="auto">
      <Text>hello</Text>
    </ZoomBox>
  );
  const outer = screen.toJSON() as any;
  await act(async () => {
    outer.props.onLayout({ nativeEvent: { layout: { width: 600, height: 0 } } });
  });
  const inner = (screen.toJSON() as any).children[0];
  await act(async () => {
    inner.props.onLayout({ nativeEvent: { layout: { width: 300, height: 50 } } });
  });
  const outerStyle = ReactNative.StyleSheet.flatten((screen.toJSON() as any).props.style as never) as Record<string, unknown>;
  expect(outerStyle.height).toBe(100); // 50 x 2
});

test('web: uses the CSS zoom property on one wrapper', async () => {
  const web = jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
  await render(
    <ZoomBox enabled factor={1.5} mode="auto">
      <Text>hello</Text>
    </ZoomBox>
  );
  const root = screen.toJSON() as any;
  const style = ReactNative.StyleSheet.flatten(root.props.style as never) as Record<string, unknown>;
  expect(style.zoom).toBe(1.5);
  expect(screen.getByText('hello')).toBeTruthy();
  web.restore();
});
