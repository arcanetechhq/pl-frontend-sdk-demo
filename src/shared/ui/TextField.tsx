import MuiTextField from '@mui/material/TextField'
import type { InputHTMLAttributes } from 'react'

export function TextField(props: {
  label?: string
  name?: string
  defaultValue?: InputHTMLAttributes<HTMLInputElement>['defaultValue']
  'data-testid'?: string
}) {
  const testId = props['data-testid']
  return (
    <MuiTextField
      variant="filled"
      fullWidth
      label={props.label}
      {...(props.defaultValue === undefined ? {} : { defaultValue: props.defaultValue })}
      slotProps={{
        htmlInput: {
          name: props.name,
          autoComplete: 'off',
          ...(testId === undefined ? {} : { 'data-testid': testId }),
        },
      }}
    />
  )
}
