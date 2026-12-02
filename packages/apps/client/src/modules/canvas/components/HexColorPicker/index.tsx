import {
    ColorArea,
    ColorField,
    ColorPicker,
    ColorSlider,
    ColorSwatch
} from '@heroui/react';

interface HexColorPickerProps {
    value: string;
    onChange: (hex: string) => void;
    triggerLabel: string;
}

// Scene and stage colours are persisted as hex strings, so the picker hands back hex rather than a Color.
const HexColorPicker = ({ value, onChange, triggerLabel }: HexColorPickerProps) => (
    <ColorPicker
        value={value}
        onChange={(color) => onChange(color.toString('hex'))}
    >
        <ColorPicker.Trigger aria-label={triggerLabel}>
            <ColorSwatch size='sm' />
        </ColorPicker.Trigger>
        <ColorPicker.Popover>
            <ColorArea colorSpace='hsb' xChannel='saturation' yChannel='brightness'>
                <ColorArea.Thumb />
            </ColorArea>
            <ColorSlider colorSpace='hsb' channel='hue' aria-label='Hue'>
                <ColorSlider.Track>
                    <ColorSlider.Thumb />
                </ColorSlider.Track>
            </ColorSlider>
            <ColorField aria-label='Hex color'>
                <ColorField.Group>
                    <ColorField.Input />
                </ColorField.Group>
            </ColorField>
        </ColorPicker.Popover>
    </ColorPicker>
);

export default HexColorPicker;
