import { useState, useEffect } from 'react';
import useNodeForm from '@/modules/plugin/components/plugin/NodeEditor/hooks/use-node-form';
import { Exporter, WorkflowExportType as ExportType } from '@volt/contracts/modules/plugin/enums';
import { EXPORTER_OPTIONS, EXPORT_TYPE_OPTIONS } from '@/modules/plugin/utils/plugin/node-registry';
import FormSection from '@/shared/ui/components/FormSection';
import FormField from '@/shared/ui/components/FormField';
import CodeEditor from '@/shared/ui/components/CodeEditor';
import type { EditorProps } from '@/modules/plugin/contracts/node-editors';

interface ExportEditorFormValues {
    exporter: string;
    type: string;
    options?: Record<string, unknown>;
}

const EXPORT_EDITOR_DEFAULT_VALUES = {
    exporter: Exporter.ATOMISTIC,
    type: ExportType.GLB,
    options: {}
} satisfies ExportEditorFormValues;

const EXPORTER_SELECT_OPTIONS = EXPORTER_OPTIONS.map(opt => ({
    value: opt.value,
    title: opt.label
}));

const EXPORT_TYPE_SELECT_OPTIONS = EXPORT_TYPE_OPTIONS.map(opt => ({
    value: opt.value,
    title: opt.label
}));

const CHART_TYPE_OPTIONS = [
    {
        value: 'line',
        title: 'Line Chart'
    },
    {
        value: 'bar',
        title: 'Bar Chart'
    },
    {
        value: 'scatter',
        title: 'Scatter Plot'
    },
    {
        value: 'area',
        title: 'Area Chart'
    }
];

const ExportEditor = ({ node }: EditorProps) => {
    const form = useNodeForm<ExportEditorFormValues>(node, 'export', EXPORT_EDITOR_DEFAULT_VALUES);

    const isChartExporter = form.watch('exporter') === Exporter.CHART;
    const options = form.watch('options') ?? {};

    const chartOptions = {
        xAxisKey: String(options.xAxisKey ?? ''),
        yAxisKey: String(options.yAxisKey ?? ''),
        chartType: String(options.chartType ?? 'line'),
        title: String(options.title ?? ''),
        xAxisLabel: String(options.xAxisLabel ?? ''),
        yAxisLabel: String(options.yAxisLabel ?? '')
    };

    const optionsJson = JSON.stringify(options, null, 2);
    const [jsonValue, setJsonValue] = useState(optionsJson);

    const createChartOptionChangeHandler = (key: string) => (value: string) => {
        form.setValues({ options: { ...form.values.options, [key]: value } });
    };

    // Half-typed JSON is kept in the editor and reaches the node only once it parses.
    const handleJsonChange = (value: string) => {
        setJsonValue(value);
        try {
            form.setValues({ options: JSON.parse(value) });
        } catch {
        }
    };

    useEffect(() => {
        setJsonValue(optionsJson);
    }, [optionsJson]);

    return (
        <>
            <FormSection title='Export Configuration'>
                <FormField
                    variant='inline'
                    label='Exporter'
                    fieldType='select'
                    {...form.field('exporter')}
                    options={EXPORTER_SELECT_OPTIONS}
                />
                <FormField
                    variant='inline'
                    label='Export Type'
                    fieldType='select'
                    {...form.field('type')}
                    options={EXPORT_TYPE_SELECT_OPTIONS}
                />
            </FormSection>

            {isChartExporter && (
                <>
                    <FormSection title='Chart Data Mapping'>
                        <FormField
                            variant='inline'
                            label='X-Axis Key'
                            name='xAxisKey'
                            fieldType='input'
                            value={chartOptions.xAxisKey}
                            onChange={createChartOptionChangeHandler('xAxisKey')}
                            placeholder='e.g., timestep'
                        />
                        <FormField
                            variant='inline'
                            label='Y-Axis Key'
                            name='yAxisKey'
                            fieldType='input'
                            value={chartOptions.yAxisKey}
                            onChange={createChartOptionChangeHandler('yAxisKey')}
                            placeholder='e.g., strain'
                        />
                        <FormField
                            variant='inline'
                            label='Chart Type'
                            name='chartType'
                            fieldType='select'
                            value={chartOptions.chartType}
                            onChange={createChartOptionChangeHandler('chartType')}
                            options={CHART_TYPE_OPTIONS}
                        />
                    </FormSection>
                    <FormSection title='Chart Labels'>
                        <FormField
                            variant='inline'
                            label='Chart Title'
                            name='title'
                            fieldType='input'
                            value={chartOptions.title}
                            onChange={createChartOptionChangeHandler('title')}
                            placeholder='My Chart Title'
                        />
                        <FormField
                            variant='inline'
                            label='X-Axis Label'
                            name='xAxisLabel'
                            fieldType='input'
                            value={chartOptions.xAxisLabel}
                            onChange={createChartOptionChangeHandler('xAxisLabel')}
                            placeholder='X Axis'
                        />
                        <FormField
                            variant='inline'
                            label='Y-Axis Label'
                            name='yAxisLabel'
                            fieldType='input'
                            value={chartOptions.yAxisLabel}
                            onChange={createChartOptionChangeHandler('yAxisLabel')}
                            placeholder='Y Axis'
                        />
                    </FormSection>
                </>
            )}

            {!isChartExporter && (
                <FormSection title='Export Options'>
                    <CodeEditor
                        value={jsonValue}
                        onChange={handleJsonChange}
                        rows={6}
                    />
                </FormSection>
            )}
        </>
    );
};

export default ExportEditor;
