import { Box, Typography } from '@mui/material'
import type { PayoutAsset } from '../model/trustline'

export function TrustlineNote(props: { asset: PayoutAsset }) {
  return (
    <Box
      component="aside"
      role="note"
      data-testid="missing-trustline"
      data-asset-id={props.asset.assetId}
      data-issuer={props.asset.issuer}
      sx={{ mt: 2, p: 1.5, borderRadius: 1, bgcolor: '#fff4e5', color: '#6d4c00' }}
    >
      <Typography variant="body2">
        This account has no trustline. Create a trustline before confirming the plan.
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        Asset id
      </Typography>
      <Typography variant="body2" data-testid="trustline-asset-id" sx={{ wordBreak: 'break-all' }}>
        {props.asset.assetId}
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        Issuer
      </Typography>
      <Typography variant="body2" data-testid="trustline-issuer" sx={{ wordBreak: 'break-all' }}>
        {props.asset.issuer}
      </Typography>
    </Box>
  )
}
