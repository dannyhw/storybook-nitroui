import { useMemo, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, TapGestureRecognizer, Text, useColorScheme, View } from 'nitro-ui-renderer'
import {
  ColorWell,
  DatePicker,
  MultiSelect,
  RadioGroup,
  CheckboxGroup,
  pickFile,
  SegmentedControl,
  SelectMenu,
  Slider,
  Stepper,
  Switch,
  type Option,
  type PickedFile,
} from '../src'

const sizes: Option[] = [
  { label: 'Small', value: 's' },
  { label: 'Medium', value: 'm' },
  { label: 'Large', value: 'l' },
]
const variants: Option[] = [
  { label: 'Primary', value: 'primary' },
  { label: 'Secondary', value: 'secondary' },
  { label: 'Tertiary', value: 'tertiary' },
  { label: 'Danger', value: 'danger' },
  { label: 'Ghost', value: 'ghost' },
]
const toppings: Option[] = [
  { label: 'Cheese', value: 'cheese' },
  { label: 'Tomato', value: 'tomato' },
  { label: 'Basil', value: 'basil' },
  { label: 'Olives', value: 'olives' },
  { label: 'Mushrooms', value: 'mushrooms' },
  { label: 'Peppers', value: 'peppers' },
]
const presets = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#5856d6', '#af52de', '#00000080']

function Row(props: { title: string; value: string; children: ReactNode; stacked?: boolean }) {
  const dark = useColorScheme() === 'dark'
  return (
    <View layout={{ gap: 8, paddingVertical: 10 }}>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <Text color={dark ? 'white' : 'black'} fontWeight="semibold">{props.title}</Text>
        {props.stacked ? null : props.children}
      </View>
      {props.stacked ? props.children : null}
      <Text color={0x8e8e93ff} fontSize={13}>{props.value}</Text>
    </View>
  )
}

/** Every control from storybook-nitroui-controls with its live value. Mount it as a screen. */
export function ControlsDemo() {
  const dark = useColorScheme() === 'dark'
  const [disabled, setDisabled] = useState(false)
  const [locked, setLocked] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const [volume, setVolume] = useState(40)
  const [released, setReleased] = useState<number | undefined>(undefined)
  const [opacity, setOpacity] = useState(0.5)
  const [count, setCount] = useState(3)
  const [size, setSize] = useState<string | undefined>('m')
  const [variant, setVariant] = useState<string | undefined>(undefined)
  const [menuToppings, setMenuToppings] = useState<string[]>(['cheese'])
  const [chipToppings, setChipToppings] = useState<string[]>(['tomato', 'basil'])
  const [radioVariant, setRadioVariant] = useState<string | undefined>('primary')
  const [checkedToppings, setCheckedToppings] = useState<string[]>(['cheese'])
  const [date, setDate] = useState(() => Date.UTC(2026, 11, 2, 9, 30))
  const [color, setColor] = useState('#007aff')
  const [alphaColor, setAlphaColor] = useState('#34c75980')
  const [files, setFiles] = useState<PickedFile[]>([])
  const [fileError, setFileError] = useState<string | undefined>(undefined)

  const pickers = useMemo(() => {
    const make = (types: string[], multiple: boolean) => {
      const gesture = new TapGestureRecognizer()
      gesture.onTap = () => {
        setFileError(undefined)
        pickFile({ types, multiple }).then(setFiles, (error: unknown) => setFileError(String(error)))
      }
      return [gesture]
    }
    return { any: make([], true), images: make(['image/*'], false) }
  }, [])

  const accent = dark ? 0x0a84ffff : 0x007affff
  return (
    <ScrollView style={{ background: dark ? 0x000000ff : 0xf2f2f7ff }}>
      <ScrollViewContent layout={{ padding: 20, paddingTop: 64, paddingBottom: 48 }}>
        <Text fontSize={28} fontWeight="bold" color={dark ? 'white' : 'black'}>Controls</Text>
        <Row title="Disable all" value={String(disabled)}>
          <Switch value={disabled} onValueChange={setDisabled} accessibilityLabel="Disable all" />
        </Row>
        <Row title="Locked switch (rejects changes)" value={`value stays ${locked}`}>
          <Switch value={locked} onValueChange={() => {}} disabled={disabled} accessibilityLabel="Locked switch" />
        </Row>
        <Row title="Switch" value={String(enabled)}>
          <Switch value={enabled} onValueChange={setEnabled} disabled={disabled} accessibilityLabel="Switch" />
        </Row>
        <Row title="Slider (step 5)" value={`value ${volume}, released at ${released ?? '-'}`} stacked>
          <Slider value={volume} min={0} max={100} step={5} onValueChange={setVolume} onSlidingComplete={setReleased} disabled={disabled} accessibilityLabel="Slider (step 5)" />
        </Row>
        <Row title="Slider (continuous)" value={opacity.toFixed(3)} stacked>
          <Slider value={opacity} min={0} max={1} onValueChange={setOpacity} disabled={disabled} accessibilityLabel="Slider (continuous)" />
        </Row>
        <Row title="Stepper" value={`${count} (min 0, max 10, step 0.5)`}>
          <Stepper value={count} min={0} max={10} step={0.5} onValueChange={setCount} disabled={disabled} />
        </Row>
        <Row title="Segmented" value={size ?? 'undefined'} stacked>
          <SegmentedControl options={sizes} value={size} onValueChange={setSize} disabled={disabled} />
        </Row>
        <Row title="Select" value={variant ?? 'undefined'}>
          <SelectMenu options={variants} value={variant} placeholder="Choose variant" onValueChange={setVariant} disabled={disabled} />
        </Row>
        <Row title="Multi-select (menu)" value={JSON.stringify(menuToppings)} stacked>
          <MultiSelect options={toppings} value={menuToppings} onValueChange={setMenuToppings} placeholder="No toppings" disabled={disabled} />
        </Row>
        <Row title="Multi-select (chips)" value={JSON.stringify(chipToppings)} stacked>
          <MultiSelect options={toppings} value={chipToppings} onValueChange={setChipToppings} presentation="chips" disabled={disabled} />
        </Row>
        <Row title="Radio group" value={radioVariant ?? 'undefined'} stacked>
          <RadioGroup options={variants} value={radioVariant} onValueChange={setRadioVariant} disabled={disabled} />
        </Row>
        <Row title="Checkbox group" value={JSON.stringify(checkedToppings)} stacked>
          <CheckboxGroup options={toppings} value={checkedToppings} onValueChange={setCheckedToppings} disabled={disabled} />
        </Row>
        <Row title="Date" value={new Date(date).toISOString()}>
          <DatePicker value={date} mode="date" onValueChange={setDate} disabled={disabled} />
        </Row>
        <Row title="Time" value={String(date)}>
          <DatePicker value={date} mode="time" onValueChange={setDate} disabled={disabled} />
        </Row>
        <Row title="Date and time" value={new Date(date).toString()} stacked>
          <DatePicker value={date} mode="datetime" onValueChange={setDate} disabled={disabled} />
        </Row>
        <Row title="Color" value={color} stacked>
          <ColorWell value={color} presets={presets.slice(0, 7)} onValueChange={setColor} disabled={disabled} />
        </Row>
        <Row title="Color with alpha" value={alphaColor} stacked>
          <ColorWell value={alphaColor} supportsAlpha presets={presets} onValueChange={setAlphaColor} disabled={disabled} />
        </Row>
        <Row title="Files" value={fileError ?? (files.length === 0 ? 'none' : files.map((file) => `${file.name} (${file.mimeType ?? '?'}, ${file.size ?? '?'} B)`).join('\n'))} stacked>
          <View layout={{ flexDirection: 'row', gap: 20 }}>
            <Text color={accent} gestureRecognizers={pickers.any}>Pick files</Text>
            <Text color={accent} gestureRecognizers={pickers.images}>Pick an image</Text>
          </View>
        </Row>
      </ScrollViewContent>
    </ScrollView>
  )
}
