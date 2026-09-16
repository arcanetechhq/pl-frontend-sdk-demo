import { Provider } from 'react-redux'
import { DashboardPage } from '@pages/dashboard'
import { store } from '@shared/api/privacy'

export default function App() {
  return (
    <Provider store={store}>
      <DashboardPage />
    </Provider>
  )
}
