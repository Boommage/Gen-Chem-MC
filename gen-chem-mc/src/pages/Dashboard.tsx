import { useAuth } from '../features/auth/useAuth'
import PageHeader from '../components/PageHeader'

export default function Dashboard() {
  const { state } = useAuth()
  const firstName = state.status === 'authenticated' ? state.user.firstName : undefined
  return <PageHeader title={firstName ? `Good afternoon, ${firstName}` : 'Good afternoon'} subtitle="Here’s what matters most today. Small, focused steps count." />
}
