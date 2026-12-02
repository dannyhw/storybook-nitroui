import { useMemo, useState, type ReactNode } from 'react'
import { LiquidGlassView } from 'nitro-ui-glass'
import {
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  TextInput,
  useColorScheme,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'
import {
  BottomSheet,
  PreviewContainer,
  usePreviewEnvironment,
  type SheetDetent,
} from 'storybook-nitroui-containers'

/** Demo for storybook-nitroui-containers: a live screen behind a non-modal sheet, and a PreviewContainer. */
export function ContainersDemo() {
  const insets = useSafeAreaInsets()
  const appScheme = useColorScheme()
  const [count, setCount] = useState(0)
  const [open, setOpen] = useState(true)
  const [detent, setDetent] = useState<SheetDetent>('medium')
  const [covered, setCovered] = useState(0)
  const [dark, setDark] = useState(false)
  const [rtl, setRtl] = useState(false)
  const [largeText, setLargeText] = useState(false)
  const [viewport, setViewport] = useState(false)

  const ink = appScheme === 'dark' ? 'white' : 'black'
  return (
    <View layout={{ flex: 1 }} style={{ backgroundColor: appScheme === 'dark' ? '#000000' : '#f2f2f7' }}>
      <View layout={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: covered + 8 }}>
        <Text fontSize={22} fontWeight="bold" color={ink}>Containers demo</Text>
        <View layout={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 8 }}>
          <Button label={`Tapped ${count}`} onPress={() => setCount((value) => value + 1)} />
          <Button label={open ? 'Close sheet' : 'Open sheet'} onPress={() => setOpen((value) => !value)} />
          <Text color={0x8e8e93ff} fontSize={13}>{`covered ${Math.round(covered)}`}</Text>
        </View>
        <PreviewContainer
          colorScheme={dark ? 'dark' : 'light'}
          layoutDirection={rtl ? 'rtl' : 'ltr'}
          contentSizeCategory={largeText ? 'ax2' : 'l'}
          locale={rtl ? 'ar-EG' : 'en-US'}
          width={viewport ? 260 : undefined}
          height={viewport ? 220 : undefined}
          style={{ backgroundColor: 0x8e8e9333, cornerRadius: 12 }}
          viewportStyle={{ borderWidth: 1, borderColor: '#ff9500' }}
        >
          <SampleStory />
        </PreviewContainer>
      </View>
      <BottomSheet
        open={open}
        detent={detent}
        onDetentChange={setDetent}
        onDismiss={() => setOpen(false)}
        title="Controls"
        onCoveredHeightChange={setCovered}
      >
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent layout={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <Text color={0x8e8e93ff} fontSize={13}>{`Detent: ${detent}`}</Text>
            <Toggle label="Dark mode" value={dark} onChange={setDark} />
            <Toggle label="Right to left" value={rtl} onChange={setRtl} />
            <Toggle label="Large text (AX2)" value={largeText} onChange={setLargeText} />
            <Toggle label="Fixed viewport 260 x 220" value={viewport} onChange={setViewport} />
            <TextInput
              placeholder="Type to test the keyboard"
              layout={{ marginTop: 12, height: 40, paddingHorizontal: 12 }}
              style={{ backgroundColor: 0x8e8e9322, cornerRadius: 8 }}
            />
            {filler.map((row) => (
              <Text key={row} color={ink} layout={{ marginTop: 12 }}>{`Row ${row}`}</Text>
            ))}
          </ScrollViewContent>
        </ScrollView>
      </BottomSheet>
    </View>
  )
}

const filler = Array.from({ length: 12 }, (_, index) => index + 1)

/** Sample story content: NitroUI views styled from the preview environment, plus UIKit-backed views. */
function SampleStory() {
  const environment = usePreviewEnvironment()
  const dark = environment.colorScheme === 'dark'
  const ink = dark ? 'white' : 'black'
  const scale = environment.fontScale
  const date = useMemo(
    () => new Intl.DateTimeFormat(environment.locale, { dateStyle: 'full' }).format(new Date(2026, 11, 2)),
    [environment.locale],
  )
  return (
    <View layout={{ flex: 1, padding: 12 }} style={{ backgroundColor: dark ? '#1c1c1e' : '#ffffff' }}>
      <Text fontSize={13} color={0x8e8e93ff}>From usePreviewEnvironment (JS context)</Text>
      <Text fontSize={17 * scale} color={ink}>{`Hello, ${environment.colorScheme} ${environment.layoutDirection}`}</Text>
      <Text fontSize={15 * scale} color={ink}>{date}</Text>
      <Text fontSize={13} color={0x8e8e93ff} layout={{ marginTop: 8 }}>Unstyled NitroUI Text (fixed defaults)</Text>
      <Text>Default Text color and size</Text>
      <View layout={{ flexDirection: 'row', marginTop: 8 }}>
        <View layout={{ width: 40, height: 24 }} style={{ backgroundColor: '#ff3b30' }} />
        <View layout={{ width: 40, height: 24 }} style={{ backgroundColor: '#34c759' }} />
        <View layout={{ width: 40, height: 24 }} style={{ backgroundColor: '#007aff' }} />
      </View>
      <Text fontSize={13} color={0x8e8e93ff} layout={{ marginTop: 8 }}>Native views that read traits</Text>
      <TextInput placeholder="TextInput placeholder" layout={{ height: 36, marginTop: 4 }} />
      <LiquidGlassView style={{ cornerRadius: 16 }} layout={{ marginTop: 8, padding: 12, alignSelf: 'flex-start' }}>
        <Text color={ink}>Glass (colorScheme: system)</Text>
      </LiquidGlassView>
    </View>
  )
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  const gestures = useTap(onPress)
  return (
    <View
      gestureRecognizers={gestures}
      layout={{ paddingVertical: 8, paddingHorizontal: 12, marginRight: 8 }}
      style={{ backgroundColor: '#007aff', cornerRadius: 8 }}
    >
      <Text color="white" fontWeight="semibold">{label}</Text>
    </View>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const gestures = useTap(() => onChange(!value))
  const appScheme = useColorScheme()
  return (
    <Row gestures={gestures}>
      <Text color={appScheme === 'dark' ? 'white' : 'black'} layout={{ flex: 1 }}>{label}</Text>
      <View
        layout={{ width: 44, height: 26, padding: 2, alignItems: value ? 'flex-end' : 'flex-start' }}
        style={{ backgroundColor: value ? '#34c759' : 0x78788052, cornerRadius: 13 }}
      >
        <View layout={{ width: 22, height: 22 }} style={{ backgroundColor: 'white', cornerRadius: 11 }} />
      </View>
    </Row>
  )
}

function Row({ gestures, children }: { gestures: TapGestureRecognizer[]; children: ReactNode }) {
  return (
    <View gestureRecognizers={gestures} layout={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
      {children}
    </View>
  )
}

// One recognizer per component; the latest handler is read at tap time.
function useTap(handler: () => void): TapGestureRecognizer[] {
  const ref = useMemo(() => ({ current: handler }), [])
  ref.current = handler
  return useMemo(() => {
    const gesture = new TapGestureRecognizer()
    gesture.onTap = () => ref.current()
    return [gesture]
  }, [ref])
}

